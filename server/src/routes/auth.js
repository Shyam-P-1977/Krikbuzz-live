import { Router } from "express";
import User from "../models/User.js";
import {
  formatUser,
  hashPassword,
  signToken,
  verifyPassword,
} from "../utils/auth.js";
import { requireAuth, requireRole } from "../middleware/auth.js";

const router = Router();
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

router.post("/signup", async (req, res, next) => {
  try {
    const { email, password, name } = req.body ?? {};

    if (typeof name !== "string" || name.trim().length < 2 || name.trim().length > 80) {
      return res
        .status(400)
        .json({ error: "Name must be between 2 and 80 characters" });
    }

    if (typeof email !== "string" || !EMAIL_REGEX.test(email.trim())) {
      return res.status(400).json({ error: "Please provide a valid email address" });
    }

    if (typeof password !== "string" || password.length < 6 || password.length > 128) {
      return res
        .status(400)
        .json({ error: "Password must be between 6 and 128 characters" });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const trimmedName = name.trim();

    const existing = await User.findOne({ email: normalizedEmail });
    if (existing) {
      return res
        .status(409)
        .json({ error: "An account with this email already exists" });
    }

    const passwordHash = await hashPassword(password);

    // Public registration always assigns the "fan" role on the server.
    const user = await User.create({
      name: trimmedName,
      email: normalizedEmail,
      passwordHash,
      role: "fan",
    });

    const token = signToken(user);
    return res.status(201).json({
      token,
      user: formatUser(user),
    });
  } catch (err) {
    if (err?.code === 11000) {
      return res
        .status(409)
        .json({ error: "An account with this email already exists" });
    }
    return next(err);
  }
});

router.post("/login", async (req, res, next) => {
  try {
    const { email, password } = req.body ?? {};

    if (
      typeof email !== "string" ||
      !email.trim() ||
      typeof password !== "string" ||
      password.length === 0
    ) {
      return res.status(400).json({ error: "Email and password are required" });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const user = await User.findOne({ email: normalizedEmail }).select(
      "+passwordHash"
    );

    if (!user) {
      return res.status(401).json({ error: "Invalid email or password" });
    }

    const isPasswordValid = await verifyPassword(user.passwordHash, password);
    if (!isPasswordValid) {
      return res.status(401).json({ error: "Invalid email or password" });
    }

    const token = signToken(user);
    return res.status(200).json({
      token,
      user: formatUser(user),
    });
  } catch (err) {
    return next(err);
  }
});

router.get("/me", requireAuth, (req, res) => {
  res.status(200).json({ user: req.user });
});

router.get("/admin-check", requireAuth, requireRole("admin"), (req, res) => {
  res.status(200).json({
    status: "ok",
    message: "Admin access verified",
    user: req.user,
  });
});

export default router;
