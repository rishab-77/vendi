import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { SandboxProvider, SandboxHandle } from './provider.ts';

class FakeProvider implements SandboxProvider<SandboxHandle> {
  live = new Set<string>();
  failInstall = false;
  async create() {
    const id = randomUUID();
    this.live.add(id);
    return { id };
  }
  async connect(id: string) {
    assert.ok(this.live.has(id));
    return { id };
  }
  async run(box: SandboxHandle, command: string) {
    await this.connect(box.id);
    if (this.failInstall && command.startsWith('npm ci')) throw new Error('Sandbox command exited 1');
    return command === 'git rev-parse HEAD' ? 'a'.repeat(40) : '';
  }
  getHost(box: SandboxHandle, port: number) { return port + '-' + box.id + '.example'; }
  async kill(id: string) { this.live.delete(id); }
}

test('session permissions, start, project conflict, stop, expiration and failed install', { skip: !process.env.TEST_DATABASE_URL }, async () => {
  Object.assign(process.env, { DATABASE_URL: process.env.TEST_DATABASE_URL, SESSION_SECRET: 'aa'.repeat(32), ENCRYPTION_KEY: 'bb'.repeat(32) });
  const { prisma } = await import('../lib/prisma.ts');
  const { lifecycle } = await import('./service.ts');
  const fake = new FakeProvider();
  const service = lifecycle(fake);
  const member = await prisma.user.create({ data: { email: randomUUID() + '@example.test' } });
  const org = await prisma.organization.create({ data: { name: 'Session test', slug: randomUUID(), members: { create: { userId: member.id } } } });
  const project = await prisma.project.create({ data: { orgId: org.id, name: 'fixture', githubRepoUrl: 'https://github.com/example/fixture', githubRepoFullName: 'example/fixture' } });
  try {
    await assert.rejects(service.startSession(project.id, 'outsider'), { status: 403 });
    assert.equal(fake.live.size, 0);
    const first = await service.startSession(project.id, member.id);
    assert.equal(first.status, 'RUNNING');
    assert.equal(first.baseSha, 'a'.repeat(40));
    assert.equal(first.branchName, 'vendi/session-' + first.id);
    assert.equal(first.otherRunningSessions, 0);
    const second = await service.startSession(project.id, member.id);
    assert.equal(second.otherRunningSessions, 1);
    await assert.rejects(service.details(first.id, 'outsider'), { status: 403 });
    await assert.rejects(service.stop(first.id, 'outsider'), { status: 403 });
    assert.equal((await lifecycle(fake).stop(first.id, member.id)).status, 'COMPLETED');
    await prisma.session.update({ where: { id: second.id }, data: { expiresAt: new Date(0) } });
    await service.cleanup();
    assert.equal((await service.details(second.id, member.id)).status, 'TIMED_OUT');
    fake.failInstall = true;
    await assert.rejects(service.startSession(project.id, member.id), { status: 502 });
    const failed = await prisma.session.findFirstOrThrow({ where: { projectId: project.id, status: 'ERRORED' } });
    assert.ok(failed.endedAt);
    assert.equal(fake.live.size, 0);
  } finally {
    await prisma.session.deleteMany({ where: { projectId: project.id } });
    await prisma.organization.delete({ where: { id: org.id } });
    await prisma.user.delete({ where: { id: member.id } });
    await prisma.$disconnect();
  }
});
