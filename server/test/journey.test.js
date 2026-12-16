import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import mongoose from 'mongoose';
import { createCartClient } from '../../client/src/cart.mjs';
import { createApp } from '../src/app.js';
import { seedDemo } from '../src/seed/demo.js';
import { User } from '../src/models/user.js';
import { Cart } from '../src/models/cart.js';
import { Order } from '../src/models/order.js';
import { confirmation } from '../src/services/mail.js';

function storage() {
  const values = new Map();
  return {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key)
  };
}

test('guest to receipt through the browser cart adapter and real HTTP routes',
  { skip: !process.env.TEST_MONGODB_URI }, async t => {
    const dbName = 'ScholarNetTest_' + randomUUID().replaceAll('-', '');
    await mongoose.connect(process.env.TEST_MONGODB_URI, { dbName, serverSelectionTimeoutMS: 5000 });
    t.after(async () => {
      try {
        if (mongoose.connection.name === dbName) await mongoose.connection.dropDatabase();
      } finally { await mongoose.disconnect(); }
    });
    const hello = await mongoose.connection.db.admin().command({ hello: 1 });
    if (!hello.setName && hello.msg !== 'isdbgrid') return t.skip('Checkout requires a replica set.');
    await Promise.all([User.init(), Cart.init(), Order.init()]);
    assert.deepEqual(await seedDemo(), { inserted: 20, skipped: 0 });
    const mail = [];
    const server = createApp({
      jwtSecret: randomUUID(),
      sendConfirmation: async (user, order) => mail.push(confirmation(user, order))
    }).listen(0, '127.0.0.1');
    await once(server, 'listening');
    t.after(() => new Promise(resolve => server.close(resolve)));
    const base = 'http://127.0.0.1:' + server.address().port;
    const api = base + '/api';
    const query = '/books?q=Bilbo&category=Fiction&format=Hardcover&availability=available&page=1&limit=10';
    const { items } = await (await fetch(api + query)).json();
    assert.equal(items.length, 1);
    const book = items[0];
    assert.equal(book.title, 'The Hobbit');
    const cover = await fetch(base + book.coverUrl);
    assert.equal(cover.status, 200);
    assert.match(cover.headers.get('content-type'), /image\/png/);
    assert.ok((await cover.arrayBuffer()).byteLength > 100);

    const local = storage();
    const client = () => createCartClient({ api, storage: local });
    await client().add(book.id, 'Hardcover');
    const browser = client();
    assert.equal((await browser.read()).totalQuantity, 1);
    const credentials = { email: 'reader@example.com', password: randomUUID() };
    const account = await browser.authenticate('register', { name: 'Reader', ...credentials });
    assert.equal(account.cart.totalQuantity, 1);
    await browser.setQuantity(book.id, 'Hardcover', 2, account.cart.version);
    browser.logout();
    assert.equal((await browser.read()).totalQuantity, 0);
    const { cart } = await browser.authenticate('login', credentials);
    assert.equal(cart.totalQuantity, 2);
    const order = await browser.checkout(cart.version, storage());
    assert.equal(order.totalFeeCents, 20000);
    assert.equal(Date.parse(order.dueDate) - Date.parse(order.orderDate), 14 * 86400000);
    assert.equal((await browser.read()).totalQuantity, 0);
    assert.equal((await browser.getOrder(order.id)).emailStatus, 'sent');
    assert.equal(mail.length, 1);
    assert.equal(mail[0].to.address, credentials.email);
    assert.ok(mail[0].text.includes(order.id));
    assert.match(mail[0].text, /The Hobbit \| Hardcover \| Qty 2 \| LKR 200.00/);
    assert.deepEqual(await seedDemo(), { inserted: 0, skipped: 20 });
    const detail = await (await fetch(api + '/books/' + book.id)).json();
    assert.equal(detail.book.formats.find(f => f.format === 'Hardcover').availableCopies, 2);
  });
