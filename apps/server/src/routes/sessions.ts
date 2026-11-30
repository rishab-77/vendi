import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/requireAuth.ts';
import { e2b } from '../sessions/provider.ts';
import { lifecycle } from '../sessions/service.ts';
export const sessionService = lifecycle(e2b);
export const sessions = Router();
sessions.use(requireAuth);
sessions.post('/', async (req, res) => {
  const { projectId } = z.object({ projectId: z.string().min(1) }).strict().parse(req.body);
  res.status(201).json(await sessionService.startSession(projectId, res.locals.user.id));
});
sessions.get('/:id', async (req, res) => res.json(await sessionService.details(req.params.id, res.locals.user.id)));
sessions.post('/:id/stop', async (req, res) => res.json(await sessionService.stop(req.params.id, res.locals.user.id)));
