import { CommandExitError, Sandbox } from 'e2b';
process.loadEnvFile('.env');
const revision = process.argv[2];
if (!revision || !/^[a-f0-9]{40}$/.test(revision)) throw new Error('Pass the fixture commit SHA');
const template = process.env.E2B_TEMPLATE || 'vendi-gemini-base';
const box = await Sandbox.create(template, { timeoutMs: 360_000 });
try {
  console.log({ template, revision, sandbox: box.sandboxId });
  const run = (cmd: string) => box.commands.run(cmd, { user: 'user', timeoutMs: 240_000 });
  const memory = "grep MemTotal /proc/meminfo; cat /sys/fs/cgroup/memory.events 2>/dev/null || true";
  console.log((await run(memory)).stdout);
  await run('git clone https://github.com/rishab-77/vendi-test-app.git /tmp/fixture && cd /tmp/fixture && git checkout --detach ' + revision);
  try {
    const r = await run(`
      cd /tmp/fixture || exit 1
      node -v
      npm -v
      df -h .
      curl -sS --max-time 10 -o /dev/null -w 'npm registry HTTP %{http_code}\\n' https://registry.npmjs.org/vite

      npm ci --no-audit --no-fund --foreground-scripts --loglevel=verbose
      first=$?
      echo "Normal install exit: $first"

      if [ "$first" -ne 0 ]; then
        log=$(ls -t "$HOME"/.npm/_logs/*-debug-0.log 2>/dev/null | head -1)
        if [ -n "$log" ]; then tail -80 "$log"; fi

        npm ci --ignore-scripts --no-audit --no-fund
        echo "Install with scripts disabled exit: $?"
      fi
      exit "$first"
    `);
    console.log('npm ci exit:', r.exitCode);
  } catch (e) {
    if (!(e instanceof CommandExitError)) throw e;
    console.error('npm ci exit:', e.exitCode, e.stdout, e.stderr);
    process.exitCode = 1;
  }
  console.log((await run(memory)).stdout);
} finally { await box.kill(); }
