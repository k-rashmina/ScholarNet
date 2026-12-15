import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  catalogueQuery,
  buildBookFilter,
} from "../src/validators/catalogue.js";
import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import sharp from "sharp";
import { createApp } from "../src/app.js";
import { Book } from "../src/models/book.js";
import { books } from "../src/seed/books.js";
import { seedBooks, uploadApp } from "../src/seed/seed.js";
import { covers } from "../src/services/covers.js";

async function listen(t, app) {
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  return "http://127.0.0.1:" + server.address().port + "/api";
}

test("demo titles are unique and cover all categories", async () => {
  assert.ok(books.length >= 20);
  assert.equal(new Set(books.map((book) => book.seedKey)).size, books.length);
  assert.equal(new Set(books.map((book) => book.title)).size, books.length);
  assert.equal(new Set(books.map((book) => book.category)).size, 4);
  for (const book of books) {
    await new Book({
      ...book,
      coverFileId: new mongoose.Types.ObjectId(),
    }).validate();
  }
});

test("stock must be whole and nonnegative and formats must be distinct", async () => {
  const item = books[0].formats[0];
  for (const formats of [
    [],
    [item, item],
    [{ ...item, availableCopies: -1 }],
    [{ ...item, availableCopies: 0.25 }],
    [{ ...item, format: "Audio" }],
  ]) {
    await assert.rejects(
      new Book({
        ...books[0],
        coverFileId: new mongoose.Types.ObjectId(),
        formats,
      }).validate(),
      /formats/,
    );
  }
});

test("public API hides upload and rejects malformed IDs", async (t) => {
  const api = await listen(t, createApp({ jwtSecret: randomUUID() }));
  assert.equal(
    (await fetch(api + "/internal/covers", { method: "POST" })).status,
    404,
  );
  for (const path of ["/books/bad", "/covers/bad"])
    assert.equal((await fetch(api + path)).status, 400);
});

test("seed upload checks authorisation, size and actual image contents", async (t) => {
  const api = await listen(t, uploadApp("demo"));
  const url = api + "/internal/covers";
  assert.equal((await fetch(url, { method: "POST" })).status, 403);
  for (const [size, status] of [
    [10, 415],
    [2100000, 413],
  ]) {
    const body = new FormData();
    body.append(
      "cover",
      new Blob([Buffer.alloc(size)], { type: "image/png" }),
      "test.png",
    );
    const res = await fetch(url, {
      method: "POST",
      headers: { Authorization: "Bearer demo" },
      body,
    });
    assert.equal(res.status, status);
  }
});

test("reject invalid filters and ambiguous pagination before querying MongoDB", async (t) => {
  const api = await listen(t, createApp({ jwtSecret: randomUUID() }));
  for (const query of [
    "page=0",
    "limit=51",
    "limit=0",
    "page=2.5",
    "page=-2",
    "page=1&page=2",
    "format=Audio",
    "availability=yes",
    "category=History",
    "unknown=1",
    "q=" + "x".repeat(101),
  ]) {
    const res = await fetch(api + "/books?" + query);
    assert.equal(res.status, 400, query);
    assert.equal((await res.json()).code, "INVALID_QUERY");
  }
});

test("default catalogue query has no filters and search characters are literal", () => {
  const defaults = catalogueQuery.parse({});
  assert.deepEqual(defaults, {
    q: "",
    availability: "all",
    page: 1,
    limit: 10,
  });
  assert.deepEqual(buildBookFilter(defaults), {});
  const filter = buildBookFilter(catalogueQuery.parse({ q: "  J.K. [a]  " }));
  assert.ok(filter.$or[0].title.test("j.k. [a]"));
  assert.ok(!filter.$or[0].title.test("Jakb a"));
});

test(
  "catalogue and GridFS round trip",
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
    // Keep integration tests independent of personal cover files.
    const directory = await mkdtemp(join(tmpdir(), "scholarnet-test-"));
    t.after(() => rm(directory, { recursive: true, force: true }));
    const png = await sharp({
      create: { width: 32, height: 48, channels: 3, background: "navy" },
    })
      .png()
      .toBuffer();
    for (const book of books)
      await writeFile(join(directory, book.seedKey + ".png"), png);
    assert.deepEqual(await seedBooks(directory), {
      inserted: books.length,
      skipped: 0,
    });
    const api = await listen(t, createApp({ jwtSecret: randomUUID() }));
    async function list(params = {}) {
      const res = await fetch(api + "/books?" + new URLSearchParams(params));
      assert.equal(res.status, 200);
      return res.json();
    }
    const first = await list();
    const { total, totalPages } = first;
    assert.equal(total, books.length);
    assert.equal(first.page, 1);
    assert.equal(first.limit, 10);
    assert.equal(totalPages, Math.ceil(total / 10));
    assert.equal(first.items.length, 10);
    const items = [...first.items];
    for (let page = 2; page <= totalPages; page++)
      items.push(...(await list({ page })).items);
    assert.equal(items.length, total);

    await t.test(
      "pagination is stable and out-of-range pages retain the filtered count",
      async () => {
        assert.deepEqual(
          items.map((item) => item.title),
          books.map((book) => book.title).sort(),
        );
        const page = await list({ category: "Academic", page: 3, limit: 2 });
        assert.deepEqual(
          [page.total, page.totalPages, page.items.length],
          [5, 3, 1],
        );
        const beyond = await list({ category: "Academic", page: 4, limit: 2 });
        assert.equal(beyond.total, 5);
        assert.deepEqual(beyond.items, []);
      },
    );

    await t.test(
      "partial searches cover titles, authors and descriptions",
      async () => {
        for (const [q, title] of [
          ["  HoBb  ", "The Hobbit"],
          ["orwell", "1984"],
          ["private diary", "1984"],
        ]) {
          assert.deepEqual(
            (await list({ q })).items.map((item) => item.title),
            [title],
          );
        }
        const empty = await list({ q: ".*" });
        assert.deepEqual(
          [empty.total, empty.totalPages, empty.items],
          [0, 0, []],
        );
      },
    );

    await t.test(
      "category, search, format and availability combine on the same edition",
      async () => {
        const params = {
          q: "tolkien",
          category: "Fiction",
          format: "Paperback",
          availability: "available",
        };
        assert.equal((await list(params)).total, 0);
        assert.equal((await list({ ...params, availability: "all" })).total, 1);
        assert.equal(
          (await list({ ...params, format: "Hardcover" })).items[0].title,
          "The Hobbit",
        );
        assert.equal(
          (await list({ ...params, format: "Hardcover", category: "Academic" }))
            .total,
          0,
        );
        assert.equal(
          (await list({ q: "Clean Code", format: "Paperback" })).total,
          0,
        );
        assert.equal(
          (await list({ q: "Clean Code", format: "E-Book" })).total,
          1,
        );
        const available = await list({ availability: "available", limit: 50 });
        assert.equal(available.total, 18);
        assert.ok(
          available.items.every((book) =>
            book.formats.some((f) => f.availableCopies > 0),
          ),
        );
      },
    );

    assert.equal(new Set(items.map((item) => item.coverFileId)).size, total);
    for (const item of items) {
      const detail = await (await fetch(api + "/books/" + item.id)).json();
      assert.deepEqual(detail.book, item);
      const res = await fetch(new URL(item.coverUrl, api));
      assert.equal(res.headers.get("content-type"), "image/png");
      const meta = await sharp(Buffer.from(await res.arrayBuffer())).metadata();
      assert.deepEqual(
        [meta.format, meta.width, meta.height],
        ["png", 480, 720],
      );
    }
    for (const path of ["/books/", "/covers/"]) {
      assert.equal(
        (await fetch(api + path + new mongoose.Types.ObjectId())).status,
        404,
      );
    }
    await Book.updateOne(
      { _id: items[0].id },
      { $set: { "formats.0.availableCopies": 42 } },
    );
    assert.deepEqual(await seedBooks(directory), {
      inserted: 0,
      skipped: books.length,
    });
    assert.equal(
      (await Book.findById(items[0].id)).formats[0].availableCopies,
      42,
    );
    assert.equal(await Book.countDocuments(), total);
    assert.equal((await covers().find().toArray()).length, total);
  },
);
