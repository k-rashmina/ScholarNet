import test from "node:test";
import assert from "node:assert/strict";
import { mergeItems, buildOrder } from "../src/rental.js";

const paper = { bookId: "a", format: "Paperback", quantity: 1 };
const hard = { ...paper, format: "Hardcover" };
const books = [
  {
    _id: "a",
    title: "Little Women",
    formats: [
      { format: "Paperback", availableCopies: 2 },
      { format: "Hardcover", availableCopies: 0 },
    ],
  },
];

test("merge adds matching lines and preserves distinct formats without mutation", () => {
  assert.deepEqual(mergeItems([paper], [paper, hard]), [
    { ...paper, quantity: 2 },
    hard,
  ]);
  assert.equal(paper.quantity, 1);
});
test("reject invalid quantities", () => {
  for (const quantity of [0, -1, 1.5, "2", NaN, Infinity]) {
    assert.throws(() => mergeItems([], [{ ...paper, quantity }]), /quantity/);
  }
});
test("reject invalid formats and empty carts", () => {
  assert.throws(() => mergeItems([], [{ ...paper, format: "DVD" }]), /format/);
  assert.throws(() => buildOrder([], books), /Empty/);
});
test("check stock in the selected format and reject missing records", () => {
  assert.throws(() => buildOrder([hard], books), /Unavailable/);
  assert.throws(() => buildOrder([paper], []), /Unavailable/);
});
test("duplicate lines cannot bypass stock validation", () => {
  assert.throws(() => buildOrder([paper, paper, paper], books), /Unavailable/);
});
test("calculate fees and snapshot titles using server values across year end", () => {
  const date = new Date("2026-12-22T12:00:00Z");
  const order = buildOrder(
    [{ ...paper, title: "Fake", unitFeeCents: 1, quantity: 2 }],
    books,
    date,
  );
  assert.equal(order.totalFeeCents, 20000);
  assert.equal(order.items[0].title, "Little Women");
  assert.equal(order.dueDate.toISOString(), "2027-01-05T12:00:00.000Z");
  assert.equal(date.getUTCDate(), 22);
});
