import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import { SMTPServer } from 'smtp-server';
import { createApp } from '../src/app.js';
import { Cart } from '../src/models/cart.js';
import { User } from '../src/models/user.js';
import { Book } from '../src/models/book.js';
import { Order } from '../src/models/order.js';
import { session } from '../src/services/auth.js';
import { confirmation, createMailer } from '../src/services/mail.js';
import { books } from '../src/seed/books.js';

test('both email formats include the receipt, local dates and escaped HTML', () => {
  const message = confirmation({ name: 'A <B>', email: 'demo@example.com' }, {
    id: 'test-order', currency: 'LKR', totalFeeCents: 20000,
    orderDate: new Date('2026-12-22T20:00Z'), dueDate: new Date('2027-01-05T20:00Z'),
    items: [{ title: 'Books & More', format: 'Paperback', quantity: 2, unitFeeCents: 10000 }]
  });
  for (const body of [message.text, message.html]) {
    for (const value of ['test-order', '23 December 2026', '6 January 2027', 'Paperback', 'LKR 200.00']) {
      assert.ok(body.includes(value), value);
    }
  }
  assert.match(message.text, /Qty 2/);
  assert.match(message.html, /A &lt;B&gt;/);
  assert.match(message.html, /Books &amp; More/);
});

test('checkout requires a JWT', async t => {
  const server = createApp({ jwtSecret: randomUUID() }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const api = 'http://127.0.0.1:' + server.address().port + '/api/orders';
  assert.equal((await fetch(api, { method: 'POST' })).status, 401);
  assert.equal((await fetch(api + '/abc')).status, 401);
});

test('checkout transactions, receipts and local SMTP', { skip: !process.env.TEST_MONGODB_URI }, async t => {
  const dbName = 'ScholarNetTest_' + randomUUID().replaceAll('-', '');
  await mongoose.connect(process.env.TEST_MONGODB_URI, { dbName, serverSelectionTimeoutMS: 5000 });
  t.after(async () => {
    try {
      if (mongoose.connection.name === dbName) await mongoose.connection.dropDatabase();
    } finally { await mongoose.disconnect(); }
  });
  const hello = await mongoose.connection.db.admin().command({ hello: 1 });
  if (!hello.setName && hello.msg !== 'isdbgrid') return t.skip('Use a replica set for checkout tests.');
  await Promise.all([Book.init(), User.init(), Order.init(), Cart.init()]);
  const inbox = [];
  let rejectMail = false;
  const smtp = new SMTPServer({
    disabledCommands: ['AUTH', 'STARTTLS'],
    onData(stream, info, done) {
      let raw = '';
      stream.on('data', chunk => { raw += chunk; });
      stream.on('end', () => {
        if (rejectMail) return done(new Error('Test rejection'));
        inbox.push({ raw, recipient: info.envelope.rcptTo[0].address });
        done();
      });
    }
  });
  await new Promise(resolve => smtp.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => smtp.close(resolve)));
  const jwtSecret = randomUUID();
  const sendConfirmation = createMailer({ SMTP_PORT: smtp.server.address().port });
  const server = createApp({ jwtSecret, sendConfirmation }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const api = 'http://127.0.0.1:' + server.address().port + '/api/orders';
  async function reader(name) {
    const user = await User.create({ name, email: name + '@example.com', passwordHash: 'test-only' });
    const { token } = session(user, jwtSecret);
    return { userId: user.id, async call(body, id) {
      const res = await fetch(api + (id ? '/' + id : ''), {
        method: id ? 'GET' : 'POST', headers: {
          Authorization: 'Bearer ' + token, 'Content-Type': 'application/json'
        }, body: JSON.stringify(body)
      });
      return { status: res.status, ...await res.json() };
    } };
  }
  const a = await reader('first');
  const b = await reader('second');
  const book = await Book.create({ ...books[0], coverFileId: new mongoose.Types.ObjectId() });
  const line = (format = 'Hardcover', quantity = 1) => ({ bookId: book.id, format, quantity });
  const input = cartVersion => ({ checkoutKey: randomUUID(), cartVersion });
  const stock = async () => (await Book.findById(book.id)).formats.map(f => f.availableCopies);
  const cart = await Cart.create({ userId: a.userId, items: [line('Hardcover', 2), line('E-Book')] });

  await t.test('rejects client pricing, stale cart versions and empty carts', async () => {
    assert.equal((await a.call({ ...input(0), totalFeeCents: 1 })).status, 400);
    assert.equal((await a.call(input(5))).code, 'STALE_CART');
    assert.equal((await b.call(input(0))).code, 'EMPTY_CART');
  });

  await t.test('late cart conflict rolls back order and inventory', async t => {
    t.mock.method(Cart, 'updateOne', async () => ({ modifiedCount: 0 }));
    assert.equal((await a.call(input(0))).code, 'STALE_CART');
    assert.deepEqual(await stock(), [4, 0, 3]);
    assert.equal(await Order.countDocuments(), 0);
    assert.equal(inbox.length, 0);
  });

  await t.test('simultaneous retries create one order and one real SMTP message', async () => {
    const request = input(0);
    const results = await Promise.all([a.call(request), a.call(request)]);
    assert.deepEqual(results.map(r => r.status).sort(), [200, 201]);
    const { order } = results.find(r => r.status === 201);
    assert.equal(order.id, results[0].order.id);
    assert.equal(order.id, results[1].order.id);
    assert.equal(order.totalFeeCents, 30000);
    assert.equal(Date.parse(order.dueDate) - Date.parse(order.orderDate), 14 * 86400000);
    assert.equal(order.emailStatus, 'sent');
    assert.deepEqual(await stock(), [2, 0, 2]);
    assert.equal((await Cart.findById(cart.id)).items.length, 0);
    assert.equal((await Cart.findById(cart.id)).version, 1);
    assert.equal((await a.call(request)).order.id, order.id);
    assert.equal((await a.call({ ...request, cartVersion: 1 })).code, 'KEY_REUSED');
    assert.equal(await Order.countDocuments(), 1);
    assert.equal(inbox.length, 1);
    assert.equal(inbox[0].recipient, 'first@example.com');
    assert.ok(inbox[0].raw.includes(order.id));
    assert.ok(inbox[0].raw.includes('The Hobbit | Hardcover | Qty 2 | LKR 200.00'));
    assert.ok(inbox[0].raw.includes('The Hobbit | E-Book | Qty 1 | LKR 100.00'));
    assert.ok(!inbox[0].raw.includes('undefined'));
    assert.match(inbox[0].raw, /multipart\/alternative/i);
    assert.equal((await b.call(undefined, order.id)).status, 404);
    assert.equal((await a.call(undefined, 'invalid')).status, 400);
    await Book.updateOne({ _id: book.id }, { $set: { title: 'Changed title' } });
    assert.equal((await a.call(undefined, order.id)).order.items[0].title, 'The Hobbit');
  });

  await t.test('unavailable second edition preserves both lines and stock', async () => {
    await Cart.updateOne({ userId: a.userId }, { $set: { items: [line(), line('Paperback')] } });
    assert.equal((await a.call(input(1))).code, 'INSUFFICIENT_STOCK');
    assert.equal((await Cart.findById(cart.id)).items.length, 2);
    assert.deepEqual(await stock(), [2, 0, 2]);
    assert.equal(inbox.length, 1);
  });

  await t.test('SMTP rejection preserves the rental and retry does not rent twice', async () => {
    rejectMail = true;
    await Cart.updateOne({ userId: a.userId }, { $set: { items: [line()] } });
    const request = input(1);
    const result = await a.call(request);
    assert.equal(result.status, 201);
    assert.equal(result.order.emailStatus, 'failed');
    assert.equal((await a.call(request)).order.emailStatus, 'failed');
    assert.deepEqual(await stock(), [1, 0, 2]);
    rejectMail = false;
  });

  await t.test('only one reader can rent the last available copy', async () => {
    await Cart.updateOne({ userId: a.userId }, { $set: { items: [line()] } });
    await Cart.create({ userId: b.userId, items: [line()] });
    const results = await Promise.all([a.call(input(2)), b.call(input(0))]);
    assert.deepEqual(results.map(r => r.status).sort(), [201, 409]);
    assert.equal(results.find(r => r.status === 409).code, 'INSUFFICIENT_STOCK');
    assert.deepEqual(await stock(), [0, 0, 2]);
    assert.equal(await Order.countDocuments(), 3);
    assert.equal(await Cart.countDocuments({ 'items.0': { $exists: true } }), 1);
    assert.equal(inbox.length, 2);
  });
});
