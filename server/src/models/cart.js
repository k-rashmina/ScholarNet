import mongoose from "mongoose";

const line = new mongoose.Schema(
  {
    bookId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Book",
      required: true,
    },
    format: {
      type: String,
      enum: ["Hardcover", "Paperback", "E-Book"],
      required: true,
    },
    quantity: {
      type: Number,
      min: 1,
      required: true,
      validate: Number.isSafeInteger,
    },
  },
  { _id: false },
);

const cartSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      unique: true,
    },
    items: [line],
    version: { type: Number, default: 0 },
    // Remember completed guest imports even after other cart edits.
    merges: [{ _id: false, mergeId: String, digest: String }],
  },
  { timestamps: true, versionKey: false },
);

export const Cart = mongoose.model("Cart", cartSchema);
