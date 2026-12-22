import "dotenv/config";
import mongoose from "mongoose";
import { connectDB } from "../config/db.js";
import User from "../models/User.js";
import { formatUser, hashPassword } from "../utils/auth.js";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function main() {
  const args = process.argv.slice(2);
  const promote = args.includes("--promote");
  const positional = args.filter((arg) => arg !== "--promote");

  const emailArg = positional[0] || process.env.ADMIN_EMAIL;
  const passwordArg = positional[1] || process.env.ADMIN_PASSWORD;
  const nameArg = positional[2] || process.env.ADMIN_NAME || "Krikbuzz Admin";

  if (!emailArg || !passwordArg) {
    console.error(
      'Usage: npm run create-admin -- <email> <password> "<name>" [--promote]'
    );
    console.error(
      "Or set ADMIN_EMAIL, ADMIN_PASSWORD, and optional ADMIN_NAME in server/.env"
    );
    process.exitCode = 1;
    return;
  }

  const normalizedEmail = emailArg.trim().toLowerCase();
  const trimmedName = nameArg.trim();

  if (!EMAIL_REGEX.test(normalizedEmail)) {
    console.error("Invalid email format.");
    process.exitCode = 1;
    return;
  }

  if (passwordArg.length < 8) {
    console.error("Admin password must be at least 8 characters long.");
    process.exitCode = 1;
    return;
  }

  await connectDB();

  const existing = await User.findOne({ email: normalizedEmail });
  if (existing) {
    if (existing.role === "admin") {
      console.log("Admin already exists:", formatUser(existing));
      return;
    }

    if (!promote) {
      console.error(
        `User ${normalizedEmail} already exists with role "${existing.role}". Re-run with --promote to elevate to admin.`
      );
      process.exitCode = 1;
      return;
    }

    existing.role = "admin";
    existing.name = trimmedName;
    existing.passwordHash = await hashPassword(passwordArg);
    await existing.save();
    console.log("Promoted user to admin:", formatUser(existing));
    return;
  }

  const passwordHash = await hashPassword(passwordArg);
  const admin = await User.create({
    name: trimmedName,
    email: normalizedEmail,
    passwordHash,
    role: "admin",
  });

  console.log("Created admin user:", formatUser(admin));
}

try {
  await main();
} catch (err) {
  console.error("Failed to create admin:", err.message);
  process.exitCode = 1;
} finally {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}
