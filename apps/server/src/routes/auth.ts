import { clearReviewCookies } from './reviewerApp.ts';
import { Router } from "express";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { env } from "../config/env.ts";
import { prisma } from "../lib/prisma.ts";
import { HttpError } from "../middleware/errorHandler.ts";
import { getSessionId, requireAuth } from "../middleware/requireAuth.ts";


export const authRouter = Router();

const loginBody = z.object({
  email: z.string().trim().email().toLowerCase(),
}).strict();

authRouter.post("/dev-login", async (req, res) => {
  if (env.NODE_ENV === "production" || process.env.VERCEL === "1") {
    throw new HttpError(404, "Route unavailable");
  }

  const { email } = loginBody.parse(req.body);

  const user = await prisma.user.upsert({
    where: { email },
    update: {},
    create: { email },
    select: { id: true, email: true },
  });

  const token = randomBytes(32).toString("hex");
  const sessionId = getSessionId(token);
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

  await prisma.authSession.create({
    data: { id: sessionId, userId: user.id, expiresAt },
  });

  res.cookie("vendi_session", token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });

    res.json(user);
}); // End of POST /dev-login

authRouter.get("/me", requireAuth, (_req, res) => {
  res.json(res.locals.user);
});

authRouter.post("/logout", requireAuth, async (_req, res) => {
  await prisma.authSession.deleteMany({
    where: { id: res.locals.sessionId },
  });

  res.clearCookie("vendi_session", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
  });

  clearReviewCookies(res);
  res.sendStatus(204);
});