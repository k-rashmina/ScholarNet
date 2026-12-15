import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import sharp from 'sharp';
import { createApp } from '../src/app.js';
import { Book } from '../src/models/book.js';
import { books } from '../src/seed/books.js';
import { seedBooks, uploadApp } from '../src/seed/seed.js';
import { covers } from '../src/services/covers.js';

async function listen(t, app) {
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  return 'http://127.0.0.1:' + server.address().port + '/api';
}

test('demo titles are unique and cover all categories', async () => {
  assert.ok(books.length >= 20);
  assert.equal(new Set(books.map(book => book.seedKey)).size, books.length);
  assert.equal(new Set(books.map(book => book.title)).size, books.length);
  assert.equal(new Set(books.map(book => book.category)).size, 4);
  for (const book of books) {
    await new Book({ ...book, coverFileId: new mongoose.Types.ObjectId() }).validate();
  }
});

test('stock must be whole and nonnegative and formats must be distinct', async () => {
  const item = books[0].formats[0];
  for (const formats of [[], [item, item], [{ ...item, availableCopies: -1 }],
    [{ ...item, availableCopies: 0.25 }], [{ ...item, format: 'Audio' }]]) {
    await assert.rejects(new Book({ ...books[0], coverFileId: new mongoose.Types.ObjectId(), formats }).validate(), /formats/);
  }
});

test('public API hides upload and rejects malformed IDs', async t => {
  const api = await listen(t, createApp({ jwtSecret: randomUUID() }));
  assert.equal((await fetch(api + '/internal/covers', { method: 'POST' })).status, 404);
  for (const path of ['/books/bad', '/covers/bad']) assert.equal((await fetch(api + path)).status, 400);
});

test('seed upload checks authorisation, size and actual image contents', async t => {
  const api = await listen(t, uploadApp('demo'));
  const url = api + '/internal/covers';
  assert.equal((await fetch(url, { method: 'POST' })).status, 403);
  for (const [size, status] of [[10, 415], [2100000, 413]]) {
    const body = new FormData();
    body.append('cover', new Blob([Buffer.alloc(size)], { type: 'image/png' }), 'test.png');
    const res = await fetch(url, { method: 'POST', headers: { Authorization: 'Bearer demo' }, body });
    assert.equal(res.status, status);
  }
});

test('catalogue and GridFS round trip', { skip: !process.env.TEST_MONGODB_URI }, async t => {
  const dbName = 'ScholarNetTest_' + randomUUID().replaceAll('-', '');
  await mongoose.connect(process.env.TEST_MONGODB_URI, { dbName, serverSelectionTimeoutMS: 5000 });
  t.after(async () => {
    try {
      if (mongoose.connection.name === dbName) await mongoose.connection.dropDatabase();
    } finally {
      await mongoose.disconnect();
    }
  });
  assert.deepEqual(await seedBooks(), { inserted: books.length, skipped: 0 });
  const api = await listen(t, createApp({ jwtSecret: randomUUID() }));
  const { items, total } = await (await fetch(api + '/books')).json();
  assert.equal(total, books.length);
  assert.equal(new Set(items.map(item => item.coverFileId)).size, total);
  for (const item of items) {
    const detail = await (await fetch(api + '/books/' + item.id)).json();
    assert.deepEqual(detail.book, item);
    const res = await fetch(new URL(item.coverUrl, api));
    assert.equal(res.headers.get('content-type'), 'image/png');
    const meta = await sharp(Buffer.from(await res.arrayBuffer())).metadata();
    assert.deepEqual([meta.format, meta.width, meta.height], ['png', 480, 720]);
  }
  for (const path of ['/books/', '/covers/']) {
    assert.equal((await fetch(api + path + new mongoose.Types.ObjectId())).status, 404);
  }
  await Book.updateOne({ _id: items[0].id }, { $set: { 'formats.0.availableCopies': 42 } });
  assert.deepEqual(await seedBooks(), { inserted: 0, skipped: books.length });
  assert.equal((await Book.findById(items[0].id)).formats[0].availableCopies, 42);
  assert.equal(await Book.countDocuments(), total);
  assert.equal((await covers().find().toArray()).length, total);
});
