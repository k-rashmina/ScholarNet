import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { registerSchema, loginSchema, validate } from "../validators/auth.js";
import { register, login, session } from "../services/auth.js";
import { requireAuth } from "../middleware/requireAuth.js";

export function authRoutes(secret) {
  const router = Router();
  const limit = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 20,
    skipSuccessfulRequests: true,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      success: false,
      code: "RATE_LIMITED",
      message: "Try again later.",
    },
  });
  router.use((_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });

  router.post(
    "/register",
    limit,
    validate(registerSchema),
    async (req, res) => {
      try {
        const user = await register(req.body);
        res.status(201).json(session(user, secret));
      } catch (error) {
        if (error.code !== 11000) throw error;
        res.status(409).json({
          success: false,
          code: "EMAIL_TAKEN",
          message: "Email is already registered.",
        });
      }
    },
  );

  router.post("/login", limit, validate(loginSchema), async (req, res) => {
    const user = await login(req.body);
    if (!user) {
      return res.status(401).json({
        success: false,
        code: "INVALID_CREDENTIALS",
        message: "Incorrect email or password.",
      });
    }
    res.json(session(user, secret));
  });

  router.get("/me", requireAuth(secret), (req, res) => {
    res.json({ success: true, user: req.user });
  });
  return router;
}
