import { Router } from 'express';
import type { Project } from '@prisma/client';
import { z } from 'zod';
import { requireAuth } from '../middleware/requireAuth.ts';
import { requireOrg } from '../middleware/requireOrg.ts';
import { encrypt, decrypt } from '../lib/crypto.ts';
import { prisma } from '../lib/prisma.ts';
const port = z.number().int().min(1).max(65535);
const schema = z.object({
  name: z.string().trim().min(1).max(120), githubRepoFullName: z.string().regex(/^[\w.-]+\/[\w.-]+$/),
  githubRepoUrl: z.url(), defaultBranch: z.string().min(1).optional(),
  envVars: z.record(z.string().regex(/^[A-Za-z_][A-Za-z0-9_]*$/), z.string()).optional(),
  allowedFilePatterns: z.array(z.string().min(1)).optional(), testCommand: z.string().nullable().optional(),
  maxSessionDurationMin: z.number().int().min(1).max(60).optional(), previewPort: port.optional(), backendPort: port.nullable().optional(),
  frontendStartCommand: z.string().trim().min(1).max(1000).nullable().optional(),
  backendStartCommand: z.string().trim().min(1).max(1000).nullable().optional(),
  backendUrlEnvVar: z.string().regex(/^[A-Za-z_][A-Za-z0-9_]{0,90}$/).optional()
}).strict();
function publicProject({ envVars, ...project }: Project) {
  return { ...project, envVars: envVars ? Object.keys(JSON.parse(decrypt(JSON.parse(envVars)))) : [] };
}
function storeVars(vars?: Record<string,string>) { return vars && JSON.stringify(encrypt(JSON.stringify(vars))); }
export const projects = Router({ mergeParams: true });
projects.use(requireAuth);
projects.post('/', requireOrg('ADMIN'), async (req, res) => {
  const body = schema.parse(req.body);
  const project = await prisma.project.create({ data: { ...body, publisherUserId: res.locals.user.id, envVars: storeVars(body.envVars), orgId: res.locals.orgId } });
  res.status(201).json(publicProject(project));
});
projects.get('/', requireOrg('MEMBER'), async (_req, res) => res.json((await prisma.project.findMany({ where: { orgId: res.locals.orgId } })).map(publicProject)));
projects.get('/:id', requireOrg('MEMBER'), async (req, res) => res.json(publicProject(await prisma.project.findFirstOrThrow({ where: { id: String(req.params.id), orgId: res.locals.orgId } }))));
projects.patch('/:id', requireOrg('ADMIN'), async (req, res) => {
  const data = schema.partial().parse(req.body);
  res.json(publicProject(await prisma.project.update({ where: { id: String(req.params.id), orgId: res.locals.orgId }, data: { ...data, publisherUserId: res.locals.user.id, envVars: storeVars(data.envVars) } })));
});
projects.delete('/:id', requireOrg('ADMIN'), async (req, res) => {
  await prisma.project.delete({ where: { id: String(req.params.id), orgId: res.locals.orgId } }); res.sendStatus(204);
});
