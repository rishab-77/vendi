// Phase 5 already requires one Express process. Acquire synchronously before
// awaiting a DB or network call; durable publication checkpoints survive restart.
const pending = new Set<string>();
export function reserve(id: string) {
  if (pending.has(id)) return false;
  pending.add(id);
  return true;
}
export function release(id: string) { pending.delete(id); }
