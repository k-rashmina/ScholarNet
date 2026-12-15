import express from "express";
import multer from "multer";
import sharp from "sharp";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { Book } from "../models/book.js";
import { covers, storeCover } from "../services/covers.js";
import { books } from "./books.js";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join, resolve } from "node:path";

// Default to the covers folder beside this file, regardless of working directory.
const defaultDir = fileURLToPath(new URL("./covers/", import.meta.url));

async function loadCovers(pending, directory) {
  const images = new Map();
  const errors = [];
  for (const { seedKey } of pending) {
    const filename = seedKey + ".png";
    try {
      const bytes = await readFile(join(directory, filename));
      const input = sharp(bytes, { limitInputPixels: 40000000 });
      if ((await input.metadata()).format !== "png") {
        errors.push(filename + " (expected PNG)");
        continue;
      }
      // Keep the full artwork and match the existing catalogue dimensions.
      const png = await input
        .resize(480, 720, { fit: "contain", background: "#ffffff" })
        .png()
        .toBuffer();
      images.set(seedKey, png);
    } catch (error) {
      const reason =
        error.code === "ENOENT" ? "missing" : "unreadable or invalid PNG";
      errors.push(filename + " (" + reason + ")");
    }
  }
  if (errors.length) {
    throw new Error(
      "Cover upload failed. Check " + directory + ":\n" + errors.join("\n"),
    );
  }
  return images;
}

// This temporary server is never mounted on the public application.
export function uploadApp(token) {
  const app = express();
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { files: 1, fields: 0, fileSize: 2 * 1024 * 1024 },
  });
  app.post(
    "/api/internal/covers",
    (req, res, next) => {
      if (req.get("authorization") !== "Bearer " + token)
        return res.sendStatus(403);
      next();
    },
    upload.single("cover"),
    async (req, res) => {
      if (req.file?.mimetype !== "image/png") return res.sendStatus(415);
      let bytes;
      try {
        const input = sharp(req.file.buffer, { limitInputPixels: 2000000 });
        if ((await input.metadata()).format !== "png")
          return res.sendStatus(415);
        bytes = await input.png().toBuffer();
      } catch {
        return res.sendStatus(415);
      }
      const fileId = await storeCover(
        bytes,
        randomBytes(12).toString("hex") + ".png",
      );
      res.status(201).json({ fileId });
    },
  );
  app.use((error, _req, res, _next) => {
    if (error instanceof multer.MulterError)
      return res.sendStatus(error.code === "LIMIT_FILE_SIZE" ? 413 : 400);
    res.sendStatus(500);
  });
  return app;
}

export async function seedBooks(
  directory = process.env.BOOK_COVERS_DIR || defaultDir,
) {
  await Book.init();
  const existing = new Set(await Book.distinct("seedKey"));
  const pending = books.filter((book) => !existing.has(book.seedKey));
  if (!pending.length) return { inserted: 0, skipped: books.length };

  // Check all required images before uploading anything or inserting books.
  const images = await loadCovers(pending, resolve(directory));
  const token = randomBytes(32).toString("hex");
  const server = uploadApp(token).listen(0, "127.0.0.1");
  await once(server, "listening");
  const url =
    "http://127.0.0.1:" + server.address().port + "/api/internal/covers";
  let inserted = 0;
  try {
    for (const book of pending) {
      const form = new FormData();
      const image = images.get(book.seedKey);
      form.append(
        "cover",
        new Blob([image], { type: "image/png" }),
        book.seedKey + ".png",
      );
      const response = await fetch(url, {
        method: "POST",
        headers: { Authorization: "Bearer " + token },
        body: form,
      });
      if (!response.ok)
        throw new Error(
          "Cover upload failed for " +
            book.seedKey +
            " (HTTP " +
            response.status +
            ")",
        );
      const { fileId } = await response.json();
      const record = new Book({ ...book, coverFileId: fileId });
      try {
        await record.save();
        inserted++;
      } catch (error) {
        // Clean up a rejected insert without deleting a successfully linked file.
        if (!(await Book.exists({ coverFileId: record.coverFileId }))) {
          await covers().delete(record.coverFileId);
        }
        throw error;
      }
    }
    return { inserted, skipped: books.length - inserted };
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}
