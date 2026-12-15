import mongoose from 'mongoose';

const orderLine = new mongoose.Schema({
  bookId: { type: mongoose.Schema.Types.ObjectId, ref: 'Book', required: true },
  title: { type: String, required: true },
  format: { type: String, required: true, enum: ['Hardcover', 'Paperback', 'E-Book'] },
  quantity: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
  unitFeeCents: { type: Number, required: true, min: 0, validate: Number.isSafeInteger }
}, { _id: false });

const orderSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  checkoutKey: { type: String, required: true },
  cartVersion: { type: Number, required: true },
  items: { type: [orderLine], validate: items => items.length > 0 },
  totalFeeCents: { type: Number, required: true, min: 0, validate: Number.isSafeInteger },
  currency: { type: String, required: true },
  orderDate: { type: Date, required: true },
  dueDate: { type: Date, required: true },
  emailStatus: { type: String, enum: ['pending', 'sent', 'failed'], default: 'pending' }
}, { versionKey: false });

orderSchema.index({ userId: 1, checkoutKey: 1 }, { unique: true });
export const Order = mongoose.model('Order', orderSchema);
