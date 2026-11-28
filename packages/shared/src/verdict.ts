export type Verdict = 'ready' | 'needs_dev_review' | 'blocked' | 'nothing_changed';
export type ShipMode = 'pr' | 'main';
export type Role = 'ADMIN' | 'MEMBER';
export type ShipDecision = { ok: true } | { ok: false; reason: string };

// Single source of truth for who may publish what. Server enforces it; the UI only mirrors it.
export function canShip(verdict: Verdict, mode: ShipMode, role: Role): ShipDecision {
  if (verdict === 'nothing_changed') return { ok: false, reason: 'There is nothing to publish yet.' };
  if (verdict === 'blocked') return { ok: false, reason: 'This change touched areas your team has not allowed, so it cannot be published.' };
  if (mode === 'pr') return { ok: true };
  if (role !== 'ADMIN') return { ok: false, reason: 'Only an admin can publish directly. Create a PR instead.' };
  if (verdict !== 'ready') return { ok: false, reason: 'A developer needs to review this before it goes live. Create a PR instead.' };
  return { ok: true };
}
