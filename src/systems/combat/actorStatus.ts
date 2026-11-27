export type TimedActorStatus = 'frozen' | 'slowed' | 'scalded';

export interface ActorStatusTimestamps {
  frozenUntilMs: number;
  slowedUntilMs: number;
  scaldedUntilMs: number;
}

export function resistedStatusDurationMs(
  durationMs: number,
  status: TimedActorStatus,
  resistance: number = 0,
): number {
  if (!Number.isFinite(durationMs) || durationMs <= 0) return 0;
  const multiplier = Number.isFinite(resistance) ? Math.max(0, Math.min(1, resistance)) : 0;
  const resistanceKey = status === 'frozen' ? 'freeze' : status === 'scalded' ? 'steam' : null;
  return durationMs * (resistanceKey === null ? 1 : 1 - multiplier);
}

export function activeActorStatuses(
  nowMs: number,
  timestamps: ActorStatusTimestamps,
): TimedActorStatus[] {
  const active: TimedActorStatus[] = [];
  if (nowMs < timestamps.frozenUntilMs) active.push('frozen');
  if (nowMs < timestamps.slowedUntilMs) active.push('slowed');
  if (nowMs < timestamps.scaldedUntilMs) active.push('scalded');
  return active;
}
