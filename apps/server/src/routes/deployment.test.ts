import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import type { AddressInfo } from "node:net";

test("hosted API checks database availability and blocks development login", async t => {
  Object.assign(process.env, {
    VERCEL: "1", NODE_ENV: "test", DATABASE_URL: "postgresql://localhost/test",
    ENCRYPTION_KEY: "0".repeat(64), SESSION_SECRET: "x".repeat(32)
  });
  const { default: app } = await import("../index.ts");
  const server = app.listen(0, "127.0.0.1");
  t.after(() => { server.close(); });
  await once(server, "listening");
  const base = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
  assert.equal((await fetch(base + "/health")).status, 200);
  assert.equal((await fetch(base + "/auth/dev-login", { method: "POST" })).status, 404);
  const query = t.mock.method(app.locals, "checkDatabase", async () => null);
  assert.deepEqual(await (await fetch(base + "/health/db")).json(), { ok: true });
  query.mock.mockImplementation(async () => { throw Error("private details"); });
  const failure = await fetch(base + "/health/db");
  assert.equal(failure.status, 503);
  assert.deepEqual(await failure.json(), { ok: false });
});
