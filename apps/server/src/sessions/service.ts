import { Prisma } from '@prisma/client';
import {reserve,release} from './actions.ts';
import { randomUUID } from 'node:crypto';
import { prisma } from '../lib/prisma.ts';
import { HttpError } from '../middleware/errorHandler.ts';
import type { SandboxHandle, SandboxProvider } from './provider.ts';
import { probePreview, activityWindow, excludeRuntimeEnv, hostError } from './preview.ts';
import { decrypt } from '../lib/crypto.ts';
const cwd = '/home/user/project';
const quote = (s: string) => "'" + s.replaceAll("'", "'\\''") + "'";
export function lifecycle<H extends SandboxHandle>(provider: SandboxProvider<H>, probe = probePreview) {
  async function membership(orgId: string, userId: string) {
    const row = await prisma.orgMember.findUnique({ where: { userId_orgId: { userId, orgId } } });
    if (!row) throw new HttpError(403, 'Organization membership required');
  }
  async function details(id: string, userId: string) {
    const row = await prisma.session.findUnique({ where: { id }, include: { project: { select: { orgId: true } } } });
    if (!row) throw new HttpError(404, 'Session unavailable');
    await membership(row.project.orgId, userId);
    const otherRunningSessions = await prisma.session.count({ where: { projectId: row.projectId, status: 'RUNNING', id: { not: id } } });
    const {publishState, ...visible} = row;
    return { ...visible, otherRunningSessions };
  }
  async function finish(id: string) {
    const row = await prisma.session.findUniqueOrThrow({ where: { id } });
    if (row.endedAt) return;
    if (row.sandboxId) await provider.kill(row.sandboxId);
    await prisma.session.updateMany({ where: { id, status: row.status, endedAt: null }, data: {
      status: row.status === 'STOPPING' ? 'COMPLETED' : row.status, endedAt: new Date()
    } });
  }
  async function startSession(projectId: string, userId: string) {
    const project = await prisma.project.findUnique({ where: { id: projectId } });
    if (!project) throw new HttpError(404, 'Project unavailable');
    await membership(project.orgId, userId);
    const id = randomUUID();
    const branchName = 'vendi/session-' + id;
    const timeoutMs = project.maxSessionDurationMin * 60_000;
    const deadline = new Date(Date.now() + timeoutMs);
    const port = project.previewPort;
    if (project.backendStartCommand && (!project.backendPort || port === project.backendPort))
      throw new HttpError(400, 'Configure a separate backend port');
    if (timeoutMs <= 0 || port < 1 || port > 65535) throw new HttpError(400, 'Invalid project limits');
    await prisma.session.create({ data: { id, userId, projectId, branchName, expiresAt: deadline, idleExpiresAt: new Date(Math.min(deadline.getTime(),Date.now()+1800000)) } });
    let box: H | undefined;
    let registered = false;
    let stage = 'create sandbox';
    try {
      box = await provider.create(activityWindow(deadline));
      const claim = await prisma.session.updateMany({ where: { id, status: 'STARTING', endedAt: null }, data: { sandboxId: box.id } });
      registered = claim.count === 1;
      if (!registered) throw new Error('Start cancelled');
      stage = 'clone';
      const url = new URL(project.githubRepoUrl);
      if (url.origin !== 'https://github.com' || url.username || url.password || url.search || url.hash ||
          !/^\/[\w.-]+\/[\w.-]+\/?$/.test(url.pathname)) throw new Error('Invalid GitHub repo');
      await provider.run(box, 'GIT_TERMINAL_PROMPT=0 git clone --depth 1 --branch ' + quote(project.defaultBranch) + ' -- ' + quote(url.href) + ' ' + cwd);
      await provider.run(box, 'git switch -c ' + quote(branchName), { cwd });
      const baseSha = (await provider.run(box, 'git rev-parse HEAD', { cwd })).trim();
      if (!/^[a-f0-9]{40}$/.test(baseSha)) throw new Error('Invalid base revision');
      await provider.run(box, excludeRuntimeEnv, {cwd});
      stage = 'npm ci';
      await provider.run(box, 'npm ci --no-audit --no-fund', { cwd });
      stage = 'start preview';
      const host = provider.getHost(box, port);
      const origin = 'https://' + host;
      const vars: Record<string,string> = project.envVars ? JSON.parse(decrypt(JSON.parse(project.envVars))) : {};
      const frontend = { ...vars, VENDI_PREVIEW_HOST: host, __VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS: host, PORT: String(port) };
      if (project.backendStartCommand && project.backendPort) {
        Object.assign(frontend, { [project.backendUrlEnvVar]: 'https://' + provider.getHost(box, project.backendPort) });
        stage = 'start backend';
        await provider.run(box, project.backendStartCommand, {cwd, background:true, envs:{...vars, PORT:String(project.backendPort), VENDI_PREVIEW_ORIGIN:origin}});
        await provider.run(box, 'curl -sS --max-time 3 --retry 25 --retry-connrefused --retry-delay 1 http://127.0.0.1:' + project.backendPort + '/ >/dev/null', {cwd});
      }
      stage = 'start frontend';
      await provider.run(box, project.frontendStartCommand || 'npm run dev -- --host 0.0.0.0 --port ' + port + ' --strictPort', {cwd, background:true, envs:frontend});
      await provider.run(box, 'curl -fsS --max-time 3 --retry 25 --retry-connrefused --retry-delay 1 http://127.0.0.1:' + port + '/ >/dev/null', {cwd});
      stage = 'check public preview';
      await probe(origin);
      const saved = await prisma.session.updateMany({ where: { id, status: 'STARTING', expiresAt: { gt: new Date() } }, data: { status: 'RUNNING', baseSha, previewUrl: 'https://' + host } });
      if (!saved.count) throw new Error('Start cancelled');
    } catch (error) {
      if (box && !registered) await provider.kill(box.id);
      await prisma.session.updateMany({ where: { id, status: 'STARTING' }, data: { status: 'ERRORED', errorMessage: error instanceof HttpError ? error.message : 'Failed to '+stage } });
      await finish(id);
      if (error instanceof HttpError && error.message === hostError) throw error;
      const code = error instanceof Error && /^Sandbox command exited \d+$/.test(error.message) ? ': ' + error.message : '';
      throw new HttpError(502, 'Session ' + id + ' failed during ' + stage + code);
    }
    return details(id, userId);
  }
  async function stop(id: string, userId: string) {
    await details(id, userId);
    if (!reserve(id)) throw new HttpError(409,'Session is busy');
    try {
    const current=await prisma.session.findUniqueOrThrow({where:{id}});
    if(current.publishState && !current.outcome) throw new HttpError(409,'Publication pending');
    await prisma.session.updateMany({ where: { id, status: { in: ['STARTING','RUNNING'] } }, data: { status: 'STOPPING' } });
    await finish(id);
    return details(id, userId);
    } finally {release(id);}
  }
  async function cleanup() {
    await prisma.session.updateMany({ where: { OR:[{expiresAt: {lte:new Date()}},{idleExpiresAt:{lte:new Date()}}], status: { in: ['STARTING','RUNNING'] } }, data: { status: 'TIMED_OUT' } });
    const rows = await prisma.session.findMany({ where: { endedAt: null, OR:[{publishState:{equals:Prisma.DbNull}},{outcome:{not:null}}], status: { in: ['STOPPING','TIMED_OUT','ERRORED'] } }, select: { id: true } });
    for (const row of rows) {
      try { await finish(row.id); } catch { console.error('Sandbox cleanup pending:', row.id); }
    }
  }
  return { startSession, details, stop, cleanup };
}
