import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import mongoose from "mongoose";
import { createCartClient } from "../../client/src/cart.mjs";
import { createApp } from "../src/app.js";
import { Book } from "../src/models/book.js";
import { Cart } from "../src/models/cart.js";
import { books } from "../src/seed/books.js";
import { setItem, mergeCart } from "../src/validators/cart.js";

function memoryStorage() {
  const map = new Map();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (k, v) => map.set(k, v),
    removeItem: (k) => map.delete(k),
  };
}

async function listen(t) {
  const server = createApp({ jwtSecret: randomUUID() }).listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  return "http://127.0.0.1:" + server.address().port + "/api";
}

test("unauthenticated requests cannot read or edit saved carts", async (t) => {
  const api = await listen(t);
  for (const [method, path] of [
    ["GET", ""],
    ["POST", "/merge"],
    ["PUT", "/items/a/Hardcover"],
    ["DELETE", "/items/a/Hardcover"],
  ]) {
    assert.equal((await fetch(api + "/cart" + path, { method })).status, 401);
  }
});

test("cart validation rejects invalid quantities and user-supplied identity or prices", () => {
  for (const quantity of [0, -1, 1.5, "2", null]) {
    assert.equal(setItem.safeParse({ version: 0, quantity }).success, false);
  }
  for (const extra of [{ userId: "other" }, { totalFeeCents: 0 }]) {
    assert.equal(
      setItem.safeParse({ version: 0, quantity: 1, ...extra }).success,
      false,
    );
  }
  assert.equal(
    mergeCart.safeParse({ mergeId: randomUUID(), items: [] }).success,
    false,
  );
});

test("guest edits persist after reload and validate the selected edition", async () => {
  const storage = memoryStorage();
  const book = { id: "abc", formats: books[0].formats };
  const open = () =>
    createCartClient({ storage, request: async () => Response.json({ book }) });
  await open().add(book.id, "Hardcover");
  assert.equal((await open().add(book.id, "Hardcover", 2)).totalQuantity, 3);
  await assert.rejects(open().add(book.id, "Paperback"));
  await assert.rejects(open().add(book.id, "Hardcover", 2));
  await open().setQuantity(book.id, "Hardcover", 1);
  await open().add(book.id, "E-Book");
  assert.equal((await open().read()).items.length, 2);
  assert.equal((await open().remove(book.id, "E-Book")).totalQuantity, 1);
});

test(
  "authenticated cart and guest merge",
  { skip: !process.env.TEST_MONGODB_URI },
  async (t) => {
    const dbName = "ScholarNetTest_" + randomUUID().replaceAll("-", "");
    await mongoose.connect(process.env.TEST_MONGODB_URI, {
      dbName,
      serverSelectionTimeoutMS: 5000,
    });
    t.after(async () => {
      try {
        if (mongoose.connection.name === dbName)
          await mongoose.connection.dropDatabase();
      } finally {
        await mongoose.disconnect();
      }
    });
    await Cart.init();
    const api = await listen(t);
    const id = (
      await Book.create({
        ...books[0],
        coverFileId: new mongoose.Types.ObjectId(),
      })
    ).id;
    const storage = memoryStorage();
    const client = createCartClient({ api, storage });
    const credentials = {
      email: "reader@example.com",
      password: "Reading-2026",
    };
    await client.add(id, "Hardcover", 2);
    const member = await client.authenticate("register", {
      ...credentials,
      name: "Reader",
    });
    assert.equal(member.cart.totalQuantity, 2);
    assert.equal(member.cart.totalFeeCents, 20000);
    const version = member.cart.version;
    const another = createCartClient({ api, storage: memoryStorage() });
    const other = await another.authenticate("register", {
      ...credentials,
      name: "Second",
      email: "second@example.com",
    });
    assert.equal(other.cart.totalQuantity, 0);

    await t.test("stock, stale writes and account isolation", async () => {
      await assert.rejects(client.add(id, "Paperback"), {
        code: "INSUFFICIENT_STOCK",
      });
      await assert.rejects(client.add("a".repeat(24), "Paperback"), {
        code: "EDITION_MISSING",
      });
      const results = await Promise.allSettled(
        [1, 3].map((q) => client.setQuantity(id, "Hardcover", q, version)),
      );
      assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
      assert.equal(
        results.find((r) => r.status === "rejected").reason.code,
        "STALE_CART",
      );
      await client.setQuantity(
        id,
        "Hardcover",
        2,
        (await client.read()).version,
      );
      assert.equal((await another.read()).items.length, 0);
      assert.equal(await Cart.countDocuments(), 2);
    });

    await t.test(
      "login combines quantities, flags a shortage and keeps formats separate",
      async () => {
        client.logout();
        assert.equal((await client.read()).items.length, 0);
        await client.add(id, "Hardcover", 3);
        await client.add(id, "E-Book");
        const { cart } = await client.authenticate("login", credentials);
        assert.equal(cart.canCheckout, false);
        assert.equal(cart.totalQuantity, 6);
        assert.equal(cart.items[0].issue, "INSUFFICIENT_STOCK");
        const adjusted = await client.setQuantity(
          id,
          "Hardcover",
          4,
          cart.version,
        );
        assert.equal(adjusted.canCheckout, true);
        const final = await client.remove(id, "E-Book", adjusted.version);
        assert.equal(final.totalQuantity, 4);
        assert.equal((await Book.findById(id)).formats[0].availableCopies, 4);
      },
    );

    await t.test(
      "lost merge response can be retried without duplicating copies",
      async () => {
        const offline = createCartClient({
          api,
          storage,
          request: async (path, init) => {
            const response = await fetch(path, init);
            if (path.endsWith("/merge")) throw new Error("Response lost");
            return response;
          },
        });
        await offline.add(id, "E-Book");
        await assert.rejects(offline.attach(member), /lost/);
        offline.logout();
        assert.equal((await offline.read()).items.length, 0);
        assert.equal((await offline.attach(other)).totalQuantity, 0);
        assert.equal((await client.attach(member)).totalQuantity, 5);
        assert.equal((await client.attach(member)).totalQuantity, 5);
        client.logout();
        assert.equal((await client.read()).items.length, 0);
      },
    );

    await t.test(
      "simultaneous merge retries have one effect and changed payloads conflict",
      async () => {
        const mergeId = randomUUID();
        const send = (quantity) =>
          fetch(api + "/cart/merge", {
            method: "POST",
            headers: {
              Authorization: "Bearer " + member.token,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              mergeId,
              items: [{ bookId: id, format: "E-Book", quantity }],
            }),
          });
        const results = await Promise.all([send(1), send(1)]);
        for (const res of results)
          assert.equal((await res.json()).cart.totalQuantity, 6);
        assert.equal((await send(2)).status, 409);
      },
    );
  },
);
