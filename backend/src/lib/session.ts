import jwt from "jsonwebtoken";
import type { RequestHandler } from "express";
import { env } from "../config/env.js";

export const signSession = (user: { id: string; role: string }) =>
  jwt.sign({ role: user.role }, env.jwtSecret, {
    subject: user.id,
    expiresIn: "7d",
    algorithm: "HS256",
  });

/**
 * Identity comes only from a signed JWT. Any client-supplied `x-user-id` (or an
 * unsigned bearer value) is discarded, then the verified user id is written to
 * `x-user-id` so the existing route handlers keep working unchanged.
 */
export const sessionMiddleware: RequestHandler = (req, _res, next) => {
  const header = req.headers.authorization;
  delete req.headers["x-user-id"];
  delete req.headers.authorization;

  if (header?.startsWith("Bearer ")) {
    try {
      const payload = jwt.verify(header.slice(7), env.jwtSecret, {
        algorithms: ["HS256"],
      });
      if (typeof payload === "object" && typeof payload.sub === "string") {
        req.headers["x-user-id"] = payload.sub;
      }
    } catch {
      // invalid or expired token: treated as signed out
    }
  }
  next();
};
