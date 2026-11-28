import { test } from 'node:test';
import assert from 'node:assert/strict';
import { OutputFilter, sanitize } from './filter.ts';

test('tool calls become friendly status, never raw tool output', () => {
  const f = new OutputFilter();
  const ev = f.push({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Read', input: { file_path: '/workspace/src/App.tsx' } }] } });
  assert.deepEqual(ev, [{ kind: 'status', text: 'Looking through the project…' }]);
});

test('edits are recorded as metadata (relative paths) but not shown', () => {
  const f = new OutputFilter();
  const ev = f.push({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Edit', input: { file_path: '/workspace/src/App.tsx' } }] } });
  assert.equal(ev.some(e => e.kind === 'text'), false);
  assert.deepEqual(f.summary().filesChanged, ['src/App.tsx']);
});

test('sanitize removes code fences and file paths from prose', () => {
  const out = sanitize('I updated `src/App.tsx`:\n```ts\nconst a = 1;\n```\nThe heading is now bigger.');
  assert.ok(!out.includes('```') && !out.includes('App.tsx') && !out.includes('const a'));
  assert.ok(out.includes('The heading is now bigger.'));
});

test('summary uses final result text and reports cost, tokens, session id', () => {
  const f = new OutputFilter();
  f.push({ type: 'result', subtype: 'success', session_id: 'abc', result: 'Your heading is bigger now.', total_cost_usd: 0.12, usage: { input_tokens: 100, output_tokens: 20 } });
  const s = f.summary();
  assert.equal(s.text, 'Your heading is bigger now.');
  assert.equal(s.costUsd, 0.12); assert.equal(s.tokensIn, 100); assert.equal(s.tokensOut, 20); assert.equal(s.agentSessionId, 'abc');
});

test('when the agent says nothing but edited files, a count-only summary is generated', () => {
  const f = new OutputFilter();
  for (const p of ['/workspace/a.tsx', '/workspace/b.tsx'])
    f.push({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Write', input: { file_path: p } }] } });
  assert.equal(f.summary().text, "I've updated 2 files.");
});

test('errored tool results and failed runs set hasErrors', () => {
  const f = new OutputFilter();
  f.push({ type: 'user', message: { content: [{ type: 'tool_result', is_error: true, content: 'boom' }] } });
  assert.equal(f.summary().hasErrors, true);
});
