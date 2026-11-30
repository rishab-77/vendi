import { Sandbox, Template, defaultBuildLogger } from 'e2b';
import { resolve } from 'node:path';

process.loadEnvFile('.env');
if (!process.env.E2B_API_KEY) throw new Error('Set E2B_API_KEY in apps/server/.env');
const probe = await Sandbox.create('base', { timeoutMs: 90_000 });
try {
  const result = await probe.commands.run('id -un; node -v || true');
  console.log('Base sandbox default user and Node version:', result.stdout);
} finally {
  await probe.kill();
}

// Check inside the actual build too. Pin the fallback to the same Node as the Mac.
const installNode = `set -eu
if ! node -e "process.exit(process.versions.node.split('.')[0] === '22' && +process.versions.node.split('.')[1] >= 12 ? 0 : 1)" 2>/dev/null; then
  arch=$(dpkg --print-architecture)
  case "$arch" in amd64) arch=x64;; arm64) arch=arm64;; *) exit 1;; esac
  archive="node-v22.22.2-linux-$arch.tar.xz"
  cd "$(mktemp -d)"
  curl -fsSLO "https://nodejs.org/dist/v22.22.2/$archive"
  curl -fsSLO https://nodejs.org/dist/v22.22.2/SHASUMS256.txt
  grep "  $archive$" SHASUMS256.txt | sha256sum -c -
  mkdir -p /opt/vendi-node-22
  tar -xJf "$archive" -C /opt/vendi-node-22 --strip-components=1
  ln -sfn /opt/vendi-node-22/bin/node /usr/local/bin/node
  ln -sfn /opt/vendi-node-22/bin/npm /usr/local/bin/npm
  ln -sfn /opt/vendi-node-22/bin/npx /usr/local/bin/npx
fi`;
const root = { user: 'root' };
const template = Template({ fileContextPath: resolve('sandbox-template') })
  .fromBaseImage()
  .aptInstall(['git', 'curl', 'xz-utils', 'ca-certificates'])
  .runCmd(installNode, root)
  .copy('agent', '/opt/vendi-agent')
  .runCmd('test "$(id -u)" != 0 && node -v && npm -v && node --check /opt/vendi-agent/runner.mjs', { user: 'user' });
console.log(await Template.build(template, process.env.E2B_TEMPLATE || 'vendi-gemini-base', { memoryMB: Number(process.env.E2B_MEMORY_MB || 2048), cpuCount: 2, onBuildLogs: defaultBuildLogger() }));
