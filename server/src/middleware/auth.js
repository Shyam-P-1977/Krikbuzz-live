import User from "../models/User.js";
import { formatUser, verifyToken } from "../utils/auth.js";

function extractBearerToken(req) {
  const authHeader = req.headers.authorization || "";
  if (!authHeader.startsWith("Bearer ")) {
    return null;
  }
  const token = authHeader.slice("Bearer ".length).trim();
  return token || null;
}

/**
 * Verify JWT bearer token and attach the current database user to req.user.
 */
export async function requireAuth(req, res, next) {
  try {
    const token = extractBearerToken(req);
    if (!token) {
      return res
        .status(401)
        .json({ error: "Authorization bearer token is required" });
    }

    const payload = verifyToken(token);
    const user = await User.findById(payload.sub);
    if (!user) {
      return res.status(401).json({ error: "Invalid or expired token" });
    }

    req.user = formatUser(user);
    return next();
  } catch {
    return res.status(401).json({ error: "Invalid or expired token" });
  }
}

/**
 * Attach req.user when a valid bearer token is provided; otherwise continue as anonymous visitor.
 */
export async function optionalAuth(req, _res, next) {
  try {
    const token = extractBearerToken(req);
    if (!token) {
      return next();
    }
    const payload = verifyToken(token);
    const user = await User.findById(payload.sub);
    if (user) {
      req.user = formatUser(user);
    }
  } catch {
    // Ignore invalid optional tokens on public endpoints
  }
  return next();
}

/**
 * Enforce server-side role permissions on protected routes.
 */
export function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: "Authentication required" });
    }

    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ error: "Forbidden: insufficient role" });
    }

    return next();
  };
}
