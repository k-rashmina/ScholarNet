import mongoose from 'mongoose';
import { Cart } from '../models/cart.js';
import { Book } from '../models/book.js';
import { Order } from '../models/order.js';
import { buildOrder } from '../rental.js';

export class CheckoutError extends Error {
  constructor(code, message, status = 409) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

function replay(order, cartVersion) {
  if (order.cartVersion !== cartVersion) {
    throw new CheckoutError('KEY_REUSED', 'Use a new checkout key for a different cart version.');
  }
  return { order, created: false };
}

async function commitRental(userId, { checkoutKey, cartVersion }) {
  const key = { userId, checkoutKey };
  try {
    return await mongoose.connection.transaction(async session => {
      const previous = await Order.findOne(key).session(session);
      if (previous) return replay(previous, cartVersion);

      const cart = await Cart.findOne({ userId }).session(session).lean();
      if (!cart?.items.length) throw new CheckoutError('EMPTY_CART', 'Your cart is empty.');
      if (cart.version !== cartVersion) throw new CheckoutError('STALE_CART', 'Review the updated cart.');

      const lines = cart.items.map(item => ({ ...item, bookId: String(item.bookId) }));
      const books = await Book.find({ _id: { $in: lines.map(item => item.bookId) } })
        .session(session).lean();
      let rental;
      try {
        rental = buildOrder(lines, books);
      } catch (error) {
        if (error.message.startsWith('Unavailable:')) {
          throw new CheckoutError('INSUFFICIENT_STOCK', error.message);
        }
        throw new CheckoutError('INVALID_CART', 'Review the items in your cart.');
      }

      // Apply the stock condition and decrement to the same edition.
      for (const { bookId, format, quantity } of rental.items) {
        const result = await Book.updateOne({
          _id: bookId, formats: { $elemMatch: { format, availableCopies: { $gte: quantity } } }
        }, { $inc: { 'formats.$.availableCopies': -quantity } }, { session });
        if (result.modifiedCount !== 1) {
          throw new CheckoutError('INSUFFICIENT_STOCK', 'Unavailable: ' + bookId + ' ' + format);
        }
      }

      const order = await new Order({ ...key, cartVersion, ...rental }).save({ session });
      const cleared = await Cart.updateOne({ userId, version: cartVersion },
        { $set: { items: [] }, $inc: { version: 1 } }, { session });
      if (cleared.modifiedCount !== 1) throw new CheckoutError('STALE_CART', 'Review the updated cart.');
      return { order, created: true };
    }, { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } });
  } catch (error) {
    if (error.code === 11000) {
      const previous = await Order.findOne(key);
      if (previous) return replay(previous, cartVersion);
    }
    if (error.code === 20) {
      throw new CheckoutError('TRANSACTIONS_REQUIRED', 'Use MongoDB Atlas or a replica set for checkout.', 503);
    }
    throw error;
  }
}

export async function checkout(user, input, sendConfirmation) {
  const result = await commitRental(user.id, input);
  if (!result.created) return result;

  // Transactions can retry their callback. Send only after the successful commit.
  const { order } = result;
  let emailStatus;
  try {
    await sendConfirmation(user, order);
    emailStatus = 'sent';
  } catch {
    emailStatus = 'failed';
    console.warn('Confirmation failed for order ' + order.id);
  }
  try {
    await Order.updateOne({ _id: order._id }, { $set: { emailStatus } });
    order.emailStatus = emailStatus;
  } catch {
    console.warn('Email status could not be saved for order ' + order.id);
  }
  return result;
}
