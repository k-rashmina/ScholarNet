import mongoose from "mongoose";

const formatSchema = new mongoose.Schema(
  {
    format: {
      type: String,
      required: true,
      enum: ["Hardcover", "Paperback", "E-Book"],
    },
    availableCopies: {
      type: Number,
      required: true,
      min: 0,
      validate: Number.isSafeInteger,
    },
  },
  { _id: false },
);

const bookSchema = new mongoose.Schema(
  {
    seedKey: { type: String, required: true, unique: true },
    title: { type: String, trim: true, required: true },
    author: { type: String, trim: true, required: true },
    description: { type: String, trim: true, required: true },
    category: {
      type: String,
      required: true,
      enum: ["Fiction", "Non-Fiction", "Academic", "Comics"],
    },
    coverFileId: { type: mongoose.Schema.Types.ObjectId, required: true },
    formats: {
      type: [formatSchema],
      validate: {
        validator: (items) =>
          Array.isArray(items) &&
          items.length > 0 &&
          items.every(Boolean) &&
          new Set(items.map((item) => item.format)).size === items.length,
        message: "Provide at least one format and list each format only once.",
      },
    },
  },
  { timestamps: true },
);

export const Book = mongoose.model("Book", bookSchema);
