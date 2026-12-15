import { Router } from "express";
import { requireAuth } from "../middleware/requireAuth.js";
import { itemKey, mergeCart, removeItem, setItem } from "../validators/cart.js";
import { CartError, editCart, getCart, mergeGuest } from "../services/cart.js";
import { ZodError } from "zod";

export function cartRoutes(secret) {
  const router = Router();
  router.use((_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  }, requireAuth(secret));

  router.get("/", async (req, res) => {
    res.json({ success: true, cart: await getCart(req.user.id) });
  });
  const edit = (schema) => async (req, res) => {
    const cart = await editCart(
      req.user.id,
      itemKey.parse(req.params),
      schema.parse(req.body),
    );
    res.json({ success: true, cart });
  };
  router.put("/items/:bookId/:format", edit(setItem));
  router.delete("/items/:bookId/:format", edit(removeItem));
  router.post("/merge", async (req, res) => {
    const cart = await mergeGuest(req.user.id, mergeCart.parse(req.body));
    res.json({ success: true, cart });
  });

  router.use((error, _req, res, next) => {
    if (error instanceof ZodError) {
      return res.status(400).json({
        success: false,
        code: "INVALID_CART",
        message: "Check cart parameters.",
        fields: error.issues.map((issue) => issue.path.join(".")),
      });
    }
    if (!(error instanceof CartError)) return next(error);
    res
      .status(error.status)
      .json({ success: false, code: error.code, message: error.message });
  });
  return router;
}
