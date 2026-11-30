import { createHmac } from "node:crypto";
import type { RequestHandler } from "express";
import { env } from "../config/env.ts";
import { prisma } from "../lib/prisma.ts";
import { HttpError } from "./errorHandler.ts";

export function getSessionId(token: string): string {
  return createHmac("sha256", env.SESSION_SECRET)
    .update(token)
    .digest("hex");
}

export const requireAuth: RequestHandler = async (req, res, next) => {
  const cookies = (req.headers.cookie ?? "").split(";");
  const prefix = "vendi_session=";

  const sessionCookie = cookies
    .map(cookie => cookie.trim())
    .find(cookie => cookie.startsWith(prefix));

  const token = sessionCookie?.slice(prefix.length);

  if (!token || !/^[0-9a-f]{64}$/.test(token)) {
    throw new HttpError(401, "Sign in required");
  }

  const session = await prisma.authSession.findUnique({
    where: { id: getSessionId(token) },
    select: {
      expiresAt: true,
      user: { select: { id: true, email: true } },
    },
  });

  if (!session || session.expiresAt <= new Date()) {
    throw new HttpError(401, "Sign in required");
  }
  res.locals.sessionId = getSessionId(token);
  res.locals.user = session.user;
  next();
};