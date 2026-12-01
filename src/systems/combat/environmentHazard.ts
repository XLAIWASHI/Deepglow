import { FIRE_HAZARD_CONFIG } from './combatConfig';

export interface HazardZone {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly radiusPx: number;
}

export interface HazardActor {
  readonly id: string;
  /** 逻辑脚点。 */
  readonly x: number;
  readonly y: number;
}

export interface HazardHit {
  readonly actorId: string;
  readonly zoneId: string;
  readonly damage: number;
}

/**
 * I27 / 设计 §7：火区对区内活体的持续火焰伤害（Boss 场「油火/可燃环境持续伤害」的实际优势）。
 * 同一目标同时站在多个火区内也只按间隔结算一次；脚点在火区半径内且火区中心到脚点无墙遮挡才算。
 * 伤害按 fire 抗性削减由调用方完成；返回的是未削减的原始伤害。
 */
export class FireHazardGate {
  private readonly lastHitAtMs = new Map<string, number>();

  constructor(
    private readonly damagePerTick: number = FIRE_HAZARD_CONFIG.damagePerTick,
    private readonly intervalMs: number = FIRE_HAZARD_CONFIG.intervalMs,
  ) {}

  reset(): void {
    this.lastHitAtMs.clear();
  }

  step(
    nowMs: number,
    zones: readonly HazardZone[],
    actors: readonly HazardActor[],
    isClear: (from: { x: number; y: number }, to: { x: number; y: number }) => boolean = () => true,
  ): HazardHit[] {
    const hits: HazardHit[] = [];
    if (!Number.isFinite(nowMs) || zones.length === 0 || this.damagePerTick <= 0) return hits;
    for (const actor of actors) {
      const zone = zones.find((candidate) =>
        Math.hypot(actor.x - candidate.x, actor.y - candidate.y) <= candidate.radiusPx &&
        isClear({ x: candidate.x, y: candidate.y }, { x: actor.x, y: actor.y }));
      if (!zone) continue;
      const last = this.lastHitAtMs.get(actor.id);
      if (last !== undefined && nowMs - last < this.intervalMs) continue;
      this.lastHitAtMs.set(actor.id, nowMs);
      hits.push({ actorId: actor.id, zoneId: zone.id, damage: this.damagePerTick });
    }
    return hits;
  }
}
