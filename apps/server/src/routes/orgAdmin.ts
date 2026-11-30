import { Router } from 'express';
import { prisma } from '../lib/prisma.ts';
import { requireAuth } from '../middleware/requireAuth.ts';
import { requireOrg } from '../middleware/requireOrg.ts';
import { HttpError } from '../middleware/errorHandler.ts';

export const orgAdmin = Router();
orgAdmin.use(requireAuth);

orgAdmin.delete('/:orgId/members/:userId', requireOrg('ADMIN'), async (req, res) => {
  const userId = String(req.params.userId);
  if (userId === res.locals.user.id) throw new HttpError(409, 'Cannot remove yourself');
  const removed = await prisma.orgMember.deleteMany({ where: { orgId: res.locals.orgId, userId } });
  if (!removed.count) throw new HttpError(404, 'Member unavailable');
  res.sendStatus(204);
});

orgAdmin.delete('/:orgId', requireOrg('ADMIN'), async (_req, res) => {
  await prisma.organization.delete({ where: { id: res.locals.orgId } });
  res.sendStatus(204);
});
