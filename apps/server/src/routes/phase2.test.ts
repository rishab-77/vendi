import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';

test('database-backed phase 2 workflow', { skip: !process.env.TEST_DATABASE_URL }, async t => {
  Object.assign(process.env, { DATABASE_URL: process.env.TEST_DATABASE_URL, NODE_ENV: 'test', SESSION_SECRET: '11'.repeat(32), ENCRYPTION_KEY: '22'.repeat(32) });
  const { app } = await import('../app.ts');
  const { prisma } = await import('../lib/prisma.ts');
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const root = 'http://127.0.0.1:' + (server.address() as AddressInfo).port;
  const runId = randomUUID();
  const suffix = '@' + runId + '.example';
  const fetchLocal = globalThis.fetch;
  const call = (path: string, method = 'GET', cookie = '', body?: unknown) => fetchLocal(root + path, {
    method, headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify(body)
  });
  async function login(email: string) {
    const r = await call('/auth/dev-login', 'POST', '', { email });
    assert.equal(r.status, 200);
    const header = r.headers.get('set-cookie')!;
    assert.match(header, /HttpOnly/);
    return header.split(';')[0];
  }
  try {
    const admin = await login('admin' + suffix);
    const member = await login('member' + suffix);
    const me = await (await call('/auth/me', 'GET', admin)).json();
    assert.equal((await call('/users/api-key', 'PUT', admin, { key: 'secret-key' })).status, 204);
    assert.deepEqual(await (await call('/users/api-key/status', 'GET', admin)).json(), { set: true });
    const dbUser = await prisma.user.findUniqueOrThrow({ where: { id: me.id } });
    assert.ok(dbUser.encryptedApiKey && dbUser.encryptedApiKey !== 'secret-key');
    assert.equal((await call('/users/api-key', 'DELETE', admin)).status, 204);
    assert.deepEqual(await (await call('/users/api-key/status', 'GET', admin)).json(), { set: false });
    const org = await (await call('/orgs', 'POST', admin, { slug: runId, name: 'Demo' })).json();
    const base = '/orgs/' + org.id;
    const stage = process.env.VENDI_CHECK_PHASE ?? '2.6';
    if (stage === '2.3') {
      const teammate = await (await call('/auth/me', 'GET', member)).json();
      await prisma.orgMember.create({ data: { orgId: org.id, userId: teammate.id, role: 'MEMBER' } });
      for (const method of ['GET', 'PATCH', 'DELETE']) {
        assert.equal((await call(base, method, member)).status, 403);
      }
      assert.equal((await call(base + '/members/' + teammate.id, 'DELETE', admin)).status, 204);
      assert.equal((await call(base, 'DELETE', admin)).status, 204);
      return;
    }
    async function invite() {
      const r = await call(base + '/invites', 'POST', admin, { email: 'member' + suffix });
      assert.equal(r.status, 201);
      return (await r.json()).token as string;
    }
    const expired = await invite();
    await prisma.orgInvite.updateMany({ where: { orgId: org.id }, data: { expiresAt: new Date(0) } });
    assert.equal((await call('/invites/accept', 'POST', member, { token: expired })).status, 409);
    const token = await invite();
    const accepts = await Promise.all([1,2].map(() => call('/invites/accept','POST', member, { token })));
    assert.deepEqual(accepts.map(r => r.status).sort(), [200,409]);
    for (const method of ['GET', 'PATCH', 'DELETE']) {
      assert.equal((await call(base, method, member)).status, 403);
    }
    if (stage === "2.4") return;
    const path = base + '/projects';
    const body = { name: 'Demo', githubRepoFullName: 'test/demo', githubRepoUrl: 'https://github.com/test/demo', envVars: { TOKEN: 'private-value' }, testCommand: 'npm test', allowedFilePatterns: ['src/**'], previewPort: 4000, backendPort: 4001 };
    assert.equal((await call(path, 'POST', member, body)).status, 403);
    const created = await call(path, 'POST', admin, body);
    assert.equal(created.status, 201);
    const project = await created.json();
    assert.deepEqual(project.envVars, ['TOKEN']);
    const stored = await prisma.project.findUniqueOrThrow({ where: { id: project.id } });
    assert.ok(stored.envVars && !stored.envVars.includes('private-value'));
    assert.equal((await call(path + '/' + project.id, 'GET', member)).status, 200);
    assert.equal((await call(path + '/' + project.id, 'PATCH', admin, { backendPort: 70000 })).status, 400);
    assert.equal((await call(path + '/' + project.id, 'PATCH', admin, { name: 'Updated' })).status, 200);
    assert.equal((await call(path + '/' + project.id, 'DELETE', admin)).status, 204);
    if (stage === "2.5") return;
    const pat = 'github_pat_fixture';
    assert.equal((await call('/github/token','PUT',admin,{ token: pat })).status, 204);
    const [saved] = await prisma.$queryRaw<{ encryptedGithubPat: string }[]>`SELECT "encryptedGithubPat" FROM "User" WHERE id = ${me.id}`;
    assert.ok(saved.encryptedGithubPat && !saved.encryptedGithubPat.includes(pat));
    t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
      assert.equal(new URL(url).hostname, 'api.github.com');
      assert.match(new Headers(init.headers).get('authorization') ?? '', /github_pat_fixture/);
      return new Response(JSON.stringify([{ id: 1, full_name: 'test/demo', html_url: body.githubRepoUrl, default_branch: 'main', private: true }]), { headers: { 'content-type': 'application/json' } });
    });
    const repos = await call('/github/repos','GET',admin);
    assert.equal(repos.status, 200);
    assert.equal((await repos.json())[0].fullName, 'test/demo');
    const teammate = await (await call('/auth/me', 'GET', member)).json();
    assert.equal((await call(base + '/members/' + teammate.id, 'DELETE', admin)).status, 204);
    assert.equal((await call(base + '/members', 'GET', member)).status, 403);
    assert.equal((await call(base, 'DELETE', admin)).status, 204);
    assert.equal((await call('/auth/logout', 'POST', admin)).status, 204);
    assert.equal((await call('/auth/me', 'GET', admin)).status, 401);
  } finally {
    await prisma.organization.deleteMany({ where: { slug: runId } });
    await prisma.user.deleteMany({ where: { email: { endsWith: suffix } } });
    await prisma.$disconnect();
    server.close();
  }
});
