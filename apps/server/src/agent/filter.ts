// Turns the raw Agent SDK stream into things a non-technical user may see.
// Nothing here is shown to users except `status` and `text` events; everything else is metadata for developers.
export type SdkMessage = { type: string; [k: string]: any };
export type FilterEvent = { kind: 'status'; text: string } | { kind: 'text'; text: string };
export interface TurnSummary {
  text: string; filesChanged: string[]; toolsUsed: string[]; hasErrors: boolean;
  costUsd: number; tokensIn: number; tokensOut: number; agentSessionId?: string;
}

const STATUS: Record<string, string> = {
  Read: 'Looking through the project…', Grep: 'Looking through the project…', Glob: 'Looking through the project…',
  Edit: 'Making your change…', Write: 'Making your change…', MultiEdit: 'Making your change…',
  Bash: 'Checking that everything still works…', TodoWrite: 'Planning the work…',
};
const EDIT_TOOLS = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit']);
const FILE_RE = /(?:\.{0,2}\/)?(?:[\w@.-]+\/)*[\w@-]+\.(?:tsx?|jsx?|mjs|cjs|py|css|scss|json|html|md|ya?ml|env|lock|toml|sql)\b/g;

// Defence in depth: even the agent's own prose must not leak code or file paths.
export function sanitize(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, '')
    .replace(FILE_RE, 'a file')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export class OutputFilter {
  private files = new Set<string>(); private tools = new Set<string>(); private texts: string[] = [];
  private errors = false; private cost = 0; private tin = 0; private tout = 0; private sid?: string; private final = '';
  constructor(private root = '/workspace') {}

  private rel(p: string) { return p.startsWith(this.root + '/') ? p.slice(this.root.length + 1) : p; }

  push(m: SdkMessage): FilterEvent[] {
    const out: FilterEvent[] = [];
    if (typeof m.session_id === 'string') this.sid = m.session_id;

    if (m.type === 'assistant') {
      for (const b of m.message?.content ?? []) {
        if (b.type === 'text') {
          const t = sanitize(String(b.text ?? ''));
          if (t) { this.texts.push(t); out.push({ kind: 'text', text: t }); }
        } else if (b.type === 'tool_use') {
          this.tools.add(b.name);
          if (EDIT_TOOLS.has(b.name)) {
            const p = b.input?.file_path ?? b.input?.notebook_path ?? b.input?.path;
            if (typeof p === 'string') this.files.add(this.rel(p));
          }
          const s = STATUS[b.name];
          if (s) out.push({ kind: 'status', text: s });
        }
      }
    } else if (m.type === 'user') {
      const c = m.message?.content;
      if (Array.isArray(c)) for (const b of c) if (b.type === 'tool_result' && b.is_error) this.errors = true;
    } else if (m.type === 'result') {
      this.cost = m.total_cost_usd ?? 0;
      this.tin = m.usage?.input_tokens ?? 0;
      this.tout = m.usage?.output_tokens ?? 0;
      if (m.is_error || (m.subtype && m.subtype !== 'success')) this.errors = true;
      if (typeof m.result === 'string') this.final = sanitize(m.result);
    }
    return out;
  }

  summary(): TurnSummary {
    const n = this.files.size;
    const fallback = n > 0 ? `I've updated ${n} file${n === 1 ? '' : 's'}.` : 'Done.';
    return {
      text: this.final || this.texts.at(-1) || fallback,
      filesChanged: [...this.files], toolsUsed: [...this.tools], hasErrors: this.errors,
      costUsd: this.cost, tokensIn: this.tin, tokensOut: this.tout, agentSessionId: this.sid,
    };
  }
}
