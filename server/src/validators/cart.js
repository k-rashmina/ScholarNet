import { z } from "zod";

const quantity = z.int().min(1).max(1000000);
export const itemKey = z.strictObject({
  bookId: z
    .string()
    .regex(/^[a-f0-9]{24}$/i)
    .toLowerCase(),
  format: z.enum(["Hardcover", "Paperback", "E-Book"]),
});
export const removeItem = z.strictObject({ version: z.int().nonnegative() });
export const setItem = removeItem.extend({ quantity });
export const mergeCart = z.strictObject({
  mergeId: z.uuid(),
  items: z.array(itemKey.extend({ quantity })).min(1).max(100),
});
