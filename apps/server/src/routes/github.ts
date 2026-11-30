import { Router } from 'express';
import { Octokit } from '@octokit/rest';
import { z } from 'zod';
import { requireAuth } from '../middleware/requireAuth.ts';
import { prisma } from '../lib/prisma.ts';
import { encrypt, decrypt } from '../lib/crypto.ts';
import { HttpError } from '../middleware/errorHandler.ts';
export const github = Router();
github.use(requireAuth);
github.put('/token', async (req, res) => {
  const { token } = z.object({ token: z.string().trim().startsWith('github_pat_').max(8192) }).strict().parse(req.body);
  await prisma.user.update({ where: { id: res.locals.user.id }, data: { encryptedGithubPat: JSON.stringify(encrypt(token)) }, select: { id: true } });
  res.sendStatus(204);
});
github.get('/repos', async (_req, res) => {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: res.locals.user.id }, select: { encryptedGithubPat: true } });
  if (!user.encryptedGithubPat) throw new HttpError(409, 'Configure a GitHub token first');
  const octokit = new Octokit({ auth: decrypt(JSON.parse(user.encryptedGithubPat)), log: { debug() {}, info() {}, warn() {}, error() {} } });
  try {
    const repos = await octokit.paginate(octokit.repos.listForAuthenticatedUser, { per_page: 100 }, response => response.data.map(r => ({
      id: r.id, fullName: r.full_name, url: r.html_url, defaultBranch: r.default_branch, private: r.private
    })));
    res.json(repos);
  } catch { throw new HttpError(502, 'GitHub repository listing failed'); }
});
