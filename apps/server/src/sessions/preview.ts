import { HttpError } from '../middleware/errorHandler.ts';

export const hostError = "The preview host isn't allowed. A developer needs to add `.e2b.app` to the app's `server.allowedHosts`.";
export const excludeRuntimeEnv = "test -z \"$(git ls-files -- .env)\" && printf '\\n/.env\\n' >> .git/info/exclude && git check-ignore -q -- .env";

export function activityWindow(deadline: Date, now = Date.now()) {
  const remaining = deadline.getTime() - now;
  if (remaining <= 0) throw new HttpError(409, 'Session deadline reached');
  return Math.min(30 * 60_000, remaining);
}

export async function probePreview(url: string, request: typeof fetch = fetch) {
  const response = await request(url, { redirect: 'manual', signal: AbortSignal.timeout(10000) });
  if (response.status !== 200) {
    await response.body?.cancel();
    throw new HttpError(502, hostError);
  }
  const reader = response.body?.getReader();
  if (!reader) return;
  const decoder = new TextDecoder();
  let tail = '';
  try {
    while (true) {
      const {done, value} = await reader.read();
      if (done) return;
      const chunk = tail + decoder.decode(value, {stream:true});
      if (/blocked request/i.test(chunk)) throw new HttpError(502, hostError);
      tail = chunk.slice(-14);
    }
  } finally { await reader.cancel(); }
}
