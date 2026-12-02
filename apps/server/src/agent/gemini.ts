import { env } from '../config/env.ts';
import type { Generate } from './loop.ts';

export const generate: Generate = async (body) => {
  const key = env.GEMINI_API_KEY;
  if (!key) throw new Error('GEMINI_API_KEY is missing');

  const model = encodeURIComponent(env.GEMINI_MODEL);
  const url =
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;

  for (let attempt = 1; attempt <= 3; attempt++) {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-goog-api-key': key,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(60_000),
    });

    if (response.ok) {
      return await response.json();
    }

    const detail = await response.json().catch(() => null);
    console.error('[Gemini HTTP]', {
      attempt,
      http: response.status,
      status: detail?.error?.status,
      retryAfter: response.headers.get('retry-after'),
    });

       const canRetry = response.status === 429 || response.status === 503;
    if (!canRetry || attempt === 3) {
      throw new Error(`Gemini returned HTTP ${response.status}`);
    }

    const delayMs = 2_000 * 2 ** (attempt - 1);
    console.log(`[Gemini] Retrying in ${delayMs / 1000}s`);
    await new Promise((resolve) => setTimeout(resolve, delayMs));
  }

  throw new Error('Gemini retry limit reached');
};