import { z } from "zod";

const credentials = {
  email: z.string().trim().max(254).toLowerCase().pipe(z.email()),
  password: z
    .string()
    .min(8)
    .max(72)
    .refine(
      (value) => Buffer.byteLength(value, "utf8") <= 72,
      "Password must fit within 72 UTF-8 bytes.",
    ),
};

export const loginSchema = z.strictObject(credentials);
export const registerSchema = z.strictObject({
  name: z.string().trim().min(1).max(100),
  ...credentials,
});

export function validate(schema) {
  return (req, res, next) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      return res.status(400).json({
        success: false,
        code: "INVALID_INPUT",
        message: "Check your input.",
        fields: result.error.issues.map((issue) => ({
          field: issue.path[0] ?? "body",
          message: issue.message,
        })),
      });
    }
    req.body = result.data;
    next();
  };
}
