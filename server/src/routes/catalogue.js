import { catalogueQuery, buildBookFilter } from "../validators/catalogue.js";
import { Router } from "express";
import mongoose from "mongoose";
import { pipeline } from "node:stream/promises";
import { Book } from "../models/book.js";
import { covers } from "../services/covers.js";

export const catalogue = Router();

function validId(req, res, next) {
  if (!mongoose.isObjectIdOrHexString(req.params.id)) {
    return res
      .status(400)
      .json({ success: false, code: "INVALID_ID", message: "Invalid ID." });
  }
  next();
}

function present(book) {
  const { _id, title, author, description, category, formats, coverFileId } =
    book;
  return {
    id: _id,
    title,
    author,
    description,
    category,
    formats,
    coverFileId,
    coverUrl: "/api/covers/" + coverFileId,
  };
}

catalogue.get("/books", async (req, res) => {
  const query = catalogueQuery.safeParse(req.query);
  if (!query.success) {
    return res.status(400).json({
      success: false,
      code: "INVALID_QUERY",
      message: "Check the catalogue query parameters.",
      fields: query.error.issues.map((issue) => ({
        field: issue.path[0] ?? "query",
        message: issue.message,
      })),
    });
  }

  const { page, limit } = query.data;
  const filter = buildBookFilter(query.data);
  const [books, total] = await Promise.all([
    Book.find(filter)
      .sort({ title: 1, _id: 1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Book.countDocuments(filter),
  ]);
  res.json({
    success: true,
    items: books.map(present),
    page,
    limit,
    total,
    totalPages: Math.ceil(total / limit),
  });
});

catalogue.get("/books/:id", validId, async (req, res) => {
  const book = await Book.findById(req.params.id).lean();
  if (!book)
    return res.status(404).json({
      success: false,
      code: "BOOK_NOT_FOUND",
      message: "Book not found.",
    });
  res.json({ success: true, book: present(book) });
});

catalogue.get("/covers/:id", validId, async (req, res) => {
  const id = new mongoose.Types.ObjectId(req.params.id);
  const bucket = covers();
  const file = await bucket.find({ _id: id }).next();
  if (!file)
    return res.status(404).json({
      success: false,
      code: "COVER_NOT_FOUND",
      message: "Cover not found.",
    });
  res.set({
    "Content-Type": "image/png",
    "Content-Length": String(file.length),
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "public, max-age=86400",
  });
  await pipeline(bucket.openDownloadStream(id), res);
});
