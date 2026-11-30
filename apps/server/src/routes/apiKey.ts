import { Router } from "express";
import { z } from "zod";
import { encrypt } from "../lib/crypto.ts";
import { prisma } from "../lib/prisma.ts";
import { requireAuth } from "../middleware/requireAuth.ts";

export const apiKeyRouter = Router();

apiKeyRouter.use(requireAuth);

const keyBody = z.object({
  key: z.string().trim().min(1).max(8192),
}).strict();

apiKeyRouter.put("/", async (req, res) => {
  const { key } = keyBody.parse(req.body);
  const { ciphertext, iv, tag } = encrypt(key);

  await prisma.user.update({
    where: { id: res.locals.user.id },
    data: {
      encryptedApiKey: ciphertext,
      apiKeyIv: iv,
      apiKeyTag: tag,
    },
    select: { id: true },
  });

  res.sendStatus(204);
});

apiKeyRouter.get("/status", async (_req, res) => {
  const count = await prisma.user.count({
    where: {
      id: res.locals.user.id,
      encryptedApiKey: { not: null },
    },
  });

  res.json({ set: count === 1 });
});

apiKeyRouter.delete("/", async (_req, res) => {
  await prisma.user.update({
    where: { id: res.locals.user.id },
    data: {
      encryptedApiKey: null,
      apiKeyIv: null,
      apiKeyTag: null,
    },
    select: { id: true },
  });

  res.sendStatus(204);
});