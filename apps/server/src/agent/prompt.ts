export interface PromptConfig { allowedFilePatterns: string[]; contextInstructions?: string | null }

export function buildSystemPromptAppend(c: PromptConfig): string {
  const scope = c.allowedFilePatterns.length
    ? `You may ONLY modify files matching: ${c.allowedFilePatterns.join(', ')}. Anything else will be rejected.`
    : 'Modify only what the request needs.';
  return [
    'You are working for a NON-TECHNICAL teammate who cannot read code.',
    'Make the smallest change that satisfies the request. If the request is ambiguous, ask one short question first.',
    scope,
    'Do not touch authentication, payments, billing, database migrations, lockfiles, CI workflows or secrets.',
    'Do NOT run git commit or git push. Vendi commits after the change has been checked.',
    'Keep the dev server running and fix anything you break before replying.',
    'Reply in 1-3 plain sentences: no code, no file names, no jargon.',
    c.contextInstructions ? `Project notes from the developer:\n${c.contextInstructions}` : '',
  ].filter(Boolean).join('\n');
}
