type Deadlines = { expiresAt: Date | null; idleExpiresAt: Date | null };
export function availableSession(row: Deadlines & {status:string}, now: number) {
  // Keep publishing retries accessible after the preview has stopped.
  if (row.status === 'STOPPING') return true;
  return (row.expiresAt === null || row.expiresAt.getTime() > now)
    && (row.idleExpiresAt === null || row.idleExpiresAt.getTime() > now);
}
