import { Router } from 'express';
import { randomBytes, createHash } from 'node:crypto';
import { z } from 'zod';
import { requireOrg } from '../middleware/requireOrg.ts';
import { requireAuth } from '../middleware/requireAuth.ts';
import { prisma } from '../lib/prisma.ts';
import { HttpError } from '../middleware/errorHandler.ts';
export const invites = Router();
const hash = (token: string) => createHash('sha256').update(token).digest('hex');
invites.post('/orgs/:orgId/invites', requireAuth, requireOrg('ADMIN'), async (req, res) => {
  const body = z.object({ email: z.string().email().toLowerCase().optional(), role: z.enum(['ADMIN','MEMBER']).default('MEMBER') }).strict().parse(req.body ?? {});
  const token = randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + 7 * 86400000);
  await prisma.orgInvite.create({ data: { ...body, orgId: res.locals.orgId, token: hash(token), expiresAt } });
  res.status(201).json({ token, expiresAt });
});
invites.post('/invites/accept', requireAuth, async (req, res) => {
  const { token } = z.object({ token: z.string().regex(/^[a-f0-9]{64}$/) }).strict().parse(req.body);
  const user = res.locals.user;
  const member = await prisma.$transaction(async tx => {
    const digest = hash(token);
    const now = new Date();
    const claimed = await tx.orgInvite.updateMany({ where: { token: digest, acceptedAt: null, expiresAt: { gt: now }, OR: [{ email: null }, { email: user.email }] }, data: { acceptedAt: now } });
    if (!claimed.count) throw new HttpError(409, 'Invite unavailable');
    const invite = await tx.orgInvite.findUniqueOrThrow({ where: { token: digest } });
    return tx.orgMember.upsert({ where: { userId_orgId: { orgId: invite.orgId, userId: user.id } }, update: {}, create: { orgId: invite.orgId, userId: user.id, role: invite.role } });
  });
  res.json(member);
});
