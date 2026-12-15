import { z } from "zod";

const positiveInteger = z
  .string()
  .regex(/^[1-9]\d*$/, "Expected a positive integer.")
  .transform(Number)
  .pipe(z.int().positive());

export const catalogueQuery = z.strictObject({
  q: z
    .string()
    .trim()
    .max(100)
    .regex(/^[^\x00]*$/, "Invalid search text.")
    .default(""),
  category: z.enum(["Fiction", "Non-Fiction", "Academic", "Comics"]).optional(),
  format: z.enum(["Hardcover", "Paperback", "E-Book"]).optional(),
  availability: z.enum(["all", "available"]).default("all"),
  page: positiveInteger.pipe(z.int().max(1000000)).default(1),
  limit: positiveInteger.pipe(z.int().max(50)).default(10),
});

export function buildBookFilter({ q, category, format, availability }) {
  const filter = {};
  if (q) {
    // A search such as "J.K." should match the periods literally.
    const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const pattern = new RegExp(escaped, "i");
    filter.$or = [
      { title: pattern },
      { author: pattern },
      { description: pattern },
    ];
  }
  if (category) filter.category = category;

  // Both conditions must apply to the same edition of a book.
  if (format || availability === "available") {
    const edition = {};
    if (format) edition.format = format;
    if (availability === "available") edition.availableCopies = { $gt: 0 };
    filter.formats = { $elemMatch: edition };
  }
  return filter;
}
