import { Sandbox, CommandExitError } from 'e2b';
import { createInterface } from 'node:readline/promises';
import { OutputFilter } from '../src/agent/filter.ts';
import { buildSystemPromptAppend } from '../src/agent/prompt.ts';
import { verify, type Exec } from '../src/verify/verifier.ts';

process.loadEnvFile('.env');
const apiKey = process.env.GEMINI_API_KEY;
if (!process.env.E2B_API_KEY || !apiKey) throw new Error('Set E2B_API_KEY and GEMINI_API_KEY in apps/server/.env');
const repo = 'https://github.com/rishab-77/vendi-test-app.git';
const prompt = 'Make the heading say Hello Vendi';
const cwd = '/home/user/vendi-test-app';
const allowedFilePatterns = ['index.html'];
const sbx = await Sandbox.create(process.env.E2B_TEMPLATE || 'vendi-gemini-base', { timeoutMs: 20 * 60_000 });
try {
  const run = (cmd: string) => sbx.commands.run(cmd, { cwd, user: 'user', timeoutMs: 180_000 });
  await sbx.commands.run('test "$(id -u)" != 0 && git clone --depth 1 ' + repo + ' ' + cwd, { user: 'user', timeoutMs: 120_000 });
  console.log('Runtime:', (await run('whoami && node -v')).stdout.trim());
  await run(`
  npm ci --no-audit --no-fund --loglevel=verbose || {
    code=$?
    log=$(ls -t "$HOME"/.npm/_logs/*-debug-0.log 2>/dev/null | head -1)
    if [ -n "$log" ]; then
      echo "Last 60 lines of the sandbox npm log:" >&2
      tail -n 60 "$log" >&2
    fi
    exit "$code"
  }
`);;
  const baseSha = (await run('git rev-parse HEAD')).stdout.trim();
  if (!/^[a-f0-9]{40}$/.test(baseSha)) throw new Error('Invalid Git baseline');
  const host = sbx.getHost(5173);
  await sbx.commands.run('npm run dev -- --host 0.0.0.0 --port 5173 --strictPort', {
    cwd, user: 'user', background: true, timeoutMs: 0, envs: { VENDI_PREVIEW_HOST: host }
  });
  await run('curl -fsS --retry 30 --retry-connrefused --retry-delay 1 http://127.0.0.1:5173/ >/dev/null');
  console.log('Preview:', 'https://' + host);
  const filter = new OutputFilter(cwd);
  let pending = '';
  let count = 0;
  let resultSeen = false;
  function line(raw: string) {
    if (!raw.trim()) return;
    if (++count <= 5) console.error('[adapter event]', raw.replaceAll(apiKey!, '[redacted]'));
    const message = JSON.parse(raw);
    resultSeen ||= message.type === 'result';
    for (const event of filter.push(message)) console.log(event.text);
  }
  await sbx.commands.run('node /opt/vendi-agent/runner.mjs "$VENDI_REQUEST"', {
    cwd, user: 'user', timeoutMs: 8 * 60_000,
    envs: { GEMINI_API_KEY: apiKey, WORKSPACE_DIR: cwd, VENDI_REQUEST: prompt, 
      SYSTEM_PROMPT_APPEND: buildSystemPromptAppend({ allowedFilePatterns, contextInstructions: 'Read index.html and edit its existing h1. The host runs all checks.' }) },
    onStdout(chunk) {
      const lines = (pending + chunk).split('\n');
      pending = lines.pop()!;
      lines.forEach(line);
    }
  });
  line(pending);
  const exec: Exec = async (cmd, dir) => {
    try { return await sbx.commands.run(cmd, { cwd: dir, user: 'user', timeoutMs: 120_000 }); }
    catch (error) {
      if (error instanceof CommandExitError) return { stdout: error.stdout, exitCode: error.exitCode };
      throw error;
    }
  };
  const report = await verify({ exec, cwd, baseSha, request: prompt, allowedFilePatterns,
    testCmd: "npm run build && curl -fsS http://127.0.0.1:5173/ | grep -F '<h1>Hello Vendi</h1>'" });
  console.log(JSON.stringify(report, null, 2));
  if (!resultSeen || filter.summary().hasErrors || report.verdict !== 'needs_dev_review' || report.tests !== 'passed' || !report.filesChanged.includes('index.html')) {
    throw new Error('Live acceptance checks failed; inspect the report and SDK diagnostics.');
  }
  if (process.stdin.isTTY) {
    const input = createInterface({ input: process.stdin, output: process.stdout });
    try { await input.question('Open the preview and check the heading. Press Return to close the sandbox. '); }
    finally { input.close(); }
  }
} finally {
  await sbx.kill();
}
