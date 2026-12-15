import { createHash } from "node:crypto";
import { Book } from "../models/book.js";
import { Cart } from "../models/cart.js";
import { mergeItems, unitFeeCents } from "../rental.js";

export class CartError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function staleCart() {
  return new CartError(
    409,
    "STALE_CART",
    "Reload your cart before trying again.",
  );
}

async function load(userId) {
  let cart = await Cart.findOne({ userId }).lean();
  if (!cart) {
    try {
      cart = await Cart.findOneAndUpdate(
        { userId },
        { $setOnInsert: { userId } },
        { upsert: true, returnDocument: "after" },
      ).lean();
    } catch (error) {
      if (error.code !== 11000) throw error;
      cart = await Cart.findOne({ userId }).lean();
    }
  }
  for (const item of cart.items) item.bookId = String(item.bookId);
  return cart;
}

async function catalogueFor(items) {
  const books = await Book.find({
    _id: { $in: items.map((item) => item.bookId) },
  })
    .select("title author coverFileId formats")
    .lean();
  return new Map(books.map((book) => [String(book._id), book]));
}

function describe(item, catalogue) {
  const book = catalogue.get(String(item.bookId));
  const edition = book?.formats.find((entry) => entry.format === item.format);
  const availableCopies = edition?.availableCopies ?? 0;
  return {
    bookId: String(item.bookId),
    format: item.format,
    quantity: item.quantity,
    title: book?.title ?? "Unavailable book",
    author: book?.author ?? "",
    coverUrl: book ? "/api/covers/" + book.coverFileId : null,
    availableCopies,
    issue: !edition
      ? "EDITION_MISSING"
      : item.quantity > availableCopies
        ? "INSUFFICIENT_STOCK"
        : null,
    lineFeeCents: unitFeeCents * item.quantity,
  };
}

async function present(cart) {
  const catalogue = await catalogueFor(cart.items);
  const items = cart.items.map((item) => describe(item, catalogue));
  const totalQuantity = items.reduce((sum, item) => sum + item.quantity, 0);
  return {
    version: cart.version,
    items,
    totalQuantity,
    currency: "LKR",
    unitFeeCents,
    totalFeeCents: totalQuantity * unitFeeCents,
    canCheckout: items.length > 0 && items.every((item) => !item.issue),
  };
}

export async function getCart(userId) {
  return present(await load(userId));
}

function checkSize(items) {
  if (items.length > 100 || items.some((item) => item.quantity > 1000000)) {
    throw new CartError(
      400,
      "CART_LIMIT",
      "Reduce the number of editions or copies.",
    );
  }
}

// Match both owner and version so two tabs cannot overwrite one another.
function save(cart, items, receipt) {
  checkSize(items);
  const update = { $set: { items }, $inc: { version: 1 } };
  if (receipt) update.$push = { merges: receipt };
  return Cart.findOneAndUpdate(
    { userId: cart.userId, version: cart.version },
    update,
    { returnDocument: "after", runValidators: true },
  ).lean();
}

export async function editCart(userId, key, { version, quantity }) {
  const cart = await load(userId);
  if (version !== cart.version) throw staleCart();
  const items = cart.items.filter(
    (item) => item.bookId !== key.bookId || item.format !== key.format,
  );
  if (quantity !== undefined) {
    const line = { ...key, quantity };
    const info = describe(line, await catalogueFor([line]));
    if (info.issue === "EDITION_MISSING") {
      throw new CartError(404, info.issue, "Book or edition not found.");
    }
    if (info.issue)
      throw new CartError(
        409,
        info.issue,
        "Available copies: " + info.availableCopies,
      );
    items.push(line);
  } else if (items.length === cart.items.length) {
    return present(cart);
  }
  const saved = await save(cart, items);
  if (!saved) throw staleCart();
  return present(saved);
}

export async function mergeGuest(userId, { mergeId, items }) {
  const incoming = mergeItems([], items);
  const digest = createHash("sha256")
    .update(JSON.stringify(incoming))
    .digest("hex");
  // Re-read on a simultaneous edit or a retry of the same guest import.
  for (let attempt = 0; attempt < 3; attempt++) {
    const cart = await load(userId);
    const previous = cart.merges.find((entry) => entry.mergeId === mergeId);
    if (previous) {
      if (previous.digest !== digest) {
        throw new CartError(
          409,
          "MERGE_CONFLICT",
          "This merge ID was used with different items.",
        );
      }
      return present(cart);
    }
    const catalogue = await catalogueFor(incoming);
    if (
      incoming.some(
        (item) => describe(item, catalogue).issue === "EDITION_MISSING",
      )
    ) {
      throw new CartError(
        404,
        "EDITION_MISSING",
        "A guest edition is missing. Review your guest cart.",
      );
    }
    // Preserve requested quantities on merge. The response flags any shortage.
    const saved = await save(cart, mergeItems(cart.items, incoming), {
      mergeId,
      digest,
    });
    if (saved) return present(saved);
  }
  throw staleCart();
}
