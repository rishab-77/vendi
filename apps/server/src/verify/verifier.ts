import type { Verdict } from '@vendi/shared';

export type Exec = (cmd: string, cwd: string) => Promise<{ stdout: string; exitCode: number }>;
export interface CriticInput { request: string; diff: string; tests: 'passed' | 'failed' | 'none'; files: string[] }
export interface CriticResult { matchesRequest: boolean; summary: string; risks: string[] }
export interface VerifyInput {
  exec: Exec; cwd: string; baseSha: string; request: string;
  allowedFilePatterns?: string[]; testCmd?: string;
  critic?: (i: CriticInput) => Promise<CriticResult | null>;
}
export interface VerifyResult {
  verdict: Verdict; summary: string; risks: string[]; tests: 'passed' | 'failed' | 'none';
  filesChanged: string[]; outOfScope: string[];
}

export const SENSITIVE = /(^|\/)(\.env[^/]*|migrations?|(auth|payments?|billing|secrets?)(\.[^/]+)?)(\/|$)|(^|\/)(package-lock\.json|yarn\.lock|pnpm-lock\.yaml|bun\.lockb?)$|^\.github\/workflows\//i;

export function globToRegExp(g: string): RegExp {
  let re = '';
  for (let i = 0; i < g.length; i++) {
    const c = g[i];
    if (c === '*') { if (g[i + 1] === '*') { re += '.*'; i++; if (g[i + 1] === '/') i++; } else re += '[^/]*'; }
    else if (c === '?') re += '[^/]';
    else re += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp('^' + re + '$');
}

// Layer 1: deterministic rules (cannot be argued with). Layer 2: LLM critic (can only ADD risks).
// Fail closed: no critic, or a critic that errors, means the change can never be "ready".
export async function verify(i: VerifyInput): Promise<VerifyResult> {
  const sh = (c: string) => i.exec(c, i.cwd);
  await sh('git add -A'); // stage so brand-new (untracked) files appear in the diff too
  const files = (await sh(`git diff --cached --name-only ${i.baseSha}`)).stdout.split('\n').filter(Boolean);
  if (files.length === 0)
    return { verdict: 'nothing_changed', summary: 'No change has been made yet.', risks: [], tests: 'none', filesChanged: [], outOfScope: [] };

  const res = { filesChanged: files, outOfScope: [] as string[] };
  const patterns = (i.allowedFilePatterns ?? []).map(globToRegExp);
  res.outOfScope = patterns.length ? files.filter(f => !patterns.some(re => re.test(f))) : [];

  let tests: VerifyResult['tests'] = 'none';
  if (i.testCmd) tests = (await sh(i.testCmd)).exitCode === 0 ? 'passed' : 'failed';

  const risks: string[] = [];
  if (files.some(f => SENSITIVE.test(f))) risks.push('This touches a sensitive area (security, payments, or configuration).');
  if (tests === 'failed') risks.push('Automated checks failed.');

  let matches = false, summary = 'Changes prepared for developer review.';
  if (!i.critic) risks.push('A developer must review the pull request before merging.');
  else {
    try {
      const diff = (await sh(`git diff --cached ${i.baseSha}`)).stdout.slice(0, 12000);
      const c = await i.critic({ request: i.request, diff, tests, files });
      if (!c) risks.push('The independent review was unavailable.');
      else { matches = c.matchesRequest; summary = c.summary; risks.push(...c.risks); if (!matches) risks.push('The change may not match what you asked for.'); }
    } catch { risks.push('The independent review was unavailable.'); }
  }

  const uniq = [...new Set(risks)];
  let verdict: Verdict;
  if (res.outOfScope.length) { verdict = 'blocked'; uniq.unshift('Some changes were outside the areas your team allows.'); }
  else verdict = uniq.length === 0 && matches ? 'ready' : 'needs_dev_review';
  return { verdict, summary, risks: uniq, tests, ...res };
}
