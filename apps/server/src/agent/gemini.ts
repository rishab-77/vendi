import { env } from '../config/env.ts';
import type { Generate } from './loop.ts';

export const generate: Generate = async (body) => {
  const key = env.GEMINI_API_KEY;
  if (!key) throw new Error('GEMINI_API_KEY is missing');
  const model = encodeURIComponent(env.GEMINI_MODEL);
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
  const timeout = Number(process.env.GEMINI_TIMEOUT_MS ?? 120000);
  if (!Number.isInteger(timeout) || timeout < 1000 || timeout > 300000)
    throw new Error('GEMINI_TIMEOUT_MS must be between 1000 and 300000');
  let retriedTimeout = false;
  for (let attempt = 1; attempt <= 3; attempt++) {
    const signal = AbortSignal.timeout(timeout);
    const start = Date.now();
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {'content-type':'application/json','x-goog-api-key':key},
        body: JSON.stringify(body), signal,
      });
      if (response.ok) return await response.json();
      const detail = await response.json().catch(() => null);
      console.error('[Gemini HTTP]', {attempt, model, http:response.status,
        status:detail?.error?.status, retryAfter:response.headers.get('retry-after')});
      if (![429,503,504].includes(response.status) || attempt === 3)
        throw new Error(`Gemini returned HTTP ${response.status}`);
    } catch (error) {
      if (!signal.aborted && !(error instanceof Error && error.name === 'TimeoutError')) throw error;
      console.warn('[Gemini timeout]', {attempt, model, elapsedMs:Date.now()-start, timeout});
      if (retriedTimeout || attempt === 3) {
        const failure = new Error('Gemini request timed out');
        failure.name = 'TimeoutError';
        throw failure;
      }
      retriedTimeout = true;
    }
    await new Promise(resolve=>setTimeout(resolve,2000 * 2 ** (attempt-1)));
  }
  throw new Error('Gemini retry limit reached');
};
