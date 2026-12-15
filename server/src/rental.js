const formats = new Set(["Hardcover", "Paperback", "E-Book"]);
export const unitFeeCents = 10000;
const rentalDays = 14;

// Keep each format separate. Stock is checked against the catalogue at checkout.
export function mergeItems(saved, guest) {
  const lines = new Map();
  for (const { bookId, format, quantity } of [...saved, ...guest]) {
    if (typeof bookId !== "string" || !bookId.trim() || !formats.has(format)) {
      throw new Error("Invalid book or format");
    }
    const key = JSON.stringify([bookId, format]);
    const combined = (lines.get(key)?.quantity ?? 0) + quantity;
    if (
      !Number.isSafeInteger(quantity) ||
      quantity < 1 ||
      !Number.isSafeInteger(combined)
    ) {
      throw new Error("Invalid quantity");
    }
    lines.set(key, { bookId, format, quantity: combined });
  }
  return [...lines.values()];
}

// Pass plain catalogue records with string IDs. Persistence must also check stock
// atomically when decrementing it, since this snapshot can become stale.
export function buildOrder(items, books, now = new Date()) {
  if (!items.length) throw new Error("Empty cart");
  const catalogue = new Map(books.map((book) => [String(book._id), book]));
  const lines = mergeItems([], items).map((line) => {
    const book = catalogue.get(line.bookId);
    const variant = book?.formats.find((item) => item.format === line.format);
    if (
      !variant ||
      !Number.isSafeInteger(variant.availableCopies) ||
      variant.availableCopies < line.quantity
    ) {
      throw new Error("Unavailable: " + line.bookId + " " + line.format);
    }
    return { ...line, title: book.title, unitFeeCents };
  });
  const totalFeeCents = lines.reduce(
    (sum, line) => sum + line.quantity * unitFeeCents,
    0,
  );
  if (!Number.isSafeInteger(totalFeeCents)) throw new Error("Invalid total");
  const dueDate = new Date(now);
  dueDate.setUTCDate(dueDate.getUTCDate() + rentalDays);
  return {
    items: lines,
    totalFeeCents,
    currency: "LKR",
    orderDate: new Date(now),
    dueDate,
  };
}
