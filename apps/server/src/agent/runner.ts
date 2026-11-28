// Baked into every e2b template at /sandbox-agent/runner.ts. Runs INSIDE the sandbox.
// The Vendi server executes it with sandbox.commands.run and reads one JSON message per line.
import { query } from '@anthropic-ai/claude-agent-sdk';

const prompt = process.argv[2];
if (!prompt) { console.error('usage: runner <prompt>'); process.exit(2); }
const env = process.env;

for await (const message of query({
  prompt,
  options: {
    cwd: env.WORKSPACE_DIR ?? '/workspace',
    permissionMode: 'bypassPermissions',
    allowedTools: ['Read', 'Edit', 'Write', 'MultiEdit', 'Glob', 'Grep', 'Bash', 'TodoWrite'],
    maxBudgetUsd: Number(env.MAX_BUDGET_USD ?? 5),
    // Keep Claude Code's own tool instructions and only APPEND ours (a plain string would replace them).
    systemPrompt: { type: 'preset', preset: 'claude_code', append: env.SYSTEM_PROMPT_APPEND ?? '' },
    // Continue the same conversation across turns instead of starting cold each message.
    resume: env.RESUME_SESSION_ID || undefined,
  },
})) {
  process.stdout.write(JSON.stringify(message) + '\n');
}
