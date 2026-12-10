import { Sandbox, CommandExitError, NotFoundError } from '../lib/e2b.ts';
import { env } from '../config/env.ts';

export interface SandboxHandle { id: string }
export interface RunOptions { cwd?: string; background?: boolean; envs?: Record<string,string> }
export interface SandboxProvider<H extends SandboxHandle> {
  create(timeoutMs: number): Promise<H>;
  extend(id: string, timeoutMs: number): Promise<void>;
  connect(id: string, timeoutMs?: number): Promise<H>;
  run(handle: H, command: string, options?: RunOptions): Promise<string>;
  getHost(handle: H, port: number): string;
  kill(id: string): Promise<void>;
}
type LiveHandle = { id: string; client: Sandbox };
function handle(client: Sandbox): LiveHandle { return { id: client.sandboxId, client }; }
export const e2b: SandboxProvider<LiveHandle> = {
  async create(timeoutMs) {
    return handle(await Sandbox.create(env.E2B_TEMPLATE, {
      apiKey: env.E2B_API_KEY, timeoutMs, network: { allowPublicTraffic: true }
    }));
  },
  async extend(id, timeoutMs) { await Sandbox.setTimeout(id, timeoutMs, {apiKey: env.E2B_API_KEY}); },
  async connect(id, timeoutMs) { return handle(await Sandbox.connect(id, { timeoutMs, apiKey: env.E2B_API_KEY })); },
  getHost(h, port) { return h.client.getHost(port); },
  async run(h, command, options = {}) {
    const opts = { cwd: options.cwd, envs: options.envs, user: 'user' };
    try {
      if (options.background) {
        await h.client.commands.run(command, { ...opts, background: true, timeoutMs: 0 });
        return '';
      }
      return (await h.client.commands.run(command, { ...opts, timeoutMs: 180_000 })).stdout;
    } catch (error) {
      if (error instanceof CommandExitError) throw new Error('Sandbox command exited ' + error.exitCode);
      throw error;
    }
  },
  async kill(id) {
    try { await Sandbox.kill(id, { apiKey: env.E2B_API_KEY }); }
    catch (error) { if (!(error instanceof NotFoundError)) throw error; }
  },
};
