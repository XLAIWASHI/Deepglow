import type { Vector2 } from './attack';

export const ENEMY_ROSTER_IDS = ['glow_beetle', 'green_slime', 'burrowing_worm'] as const;
export type EnemyRosterId = (typeof ENEMY_ROSTER_IDS)[number];

export type EnemyPlaceholderId = EnemyRosterId | 'peach_slime';

export interface EnemyPlaceholderConfig {
  id: EnemyPlaceholderId;
  maxHp: number;
  speed: number;
  touchDamage: number;
  aggroRangePx: number;
  attackIntervalMs: number;
  spawnTile: { x: number; y: number };
}

/**
 * D22 工程占位：数值与调试点位均为实现期选择，不是设计定案。
 * 敌人数值在 P12 未定；绿色史莱姆行为在 P17 未定，本轮只做追击/接触。
 */
export const ENEMY_PLACEHOLDERS: readonly EnemyPlaceholderConfig[] = [
  {
    id: 'glow_beetle',
    maxHp: 20,
    speed: 40,
    touchDamage: 10,
    aggroRangePx: 240,
    attackIntervalMs: 800,
    spawnTile: { x: 12, y: 6 },
  },
  {
    id: 'green_slime',
    maxHp: 20,
    speed: 40,
    touchDamage: 10,
    aggroRangePx: 240,
    attackIntervalMs: 800,
    spawnTile: { x: 10, y: 12 },
  },
  {
    id: 'burrowing_worm',
    maxHp: 20,
    speed: 40,
    touchDamage: 10,
    aggroRangePx: 240,
    attackIntervalMs: 800,
    spawnTile: { x: 5, y: 10 },
  },
];

export function placeholderFor(id: EnemyPlaceholderId): EnemyPlaceholderConfig {
  const config = ENEMY_PLACEHOLDERS.find((entry) => entry.id === id);
  if (!config) throw new Error(`缺少敌人工程占位配置：${id}`);
  return config;
}

export function enemyAnimationIds(id: string): {
  idle: string;
  move: string;
  hurt: string;
  death: string;
} {
  if (id === 'glow_beetle') {
    return { idle: 'hover', move: 'fly', hurt: 'hurt', death: 'death' };
  }
  if (id === 'green_slime') {
    return { idle: 'idle', move: 'hop', hurt: 'hurt', death: 'death' };
  }
  return { idle: 'idle', move: 'idle', hurt: 'hurt', death: 'death' };
}

/** 只有进入索敌范围才追击；返回 null 表示停在原地。 */
export function chaseVelocityFor(
  enemy: Vector2,
  player: Vector2,
  speed: number,
  aggroRangePx: number,
): Vector2 | null {
  const dx = player.x - enemy.x;
  const dy = player.y - enemy.y;
  const distance = Math.hypot(dx, dy);
  if (!Number.isFinite(distance) || distance === 0 || distance > aggroRangePx) {
    return null;
  }
  return { x: (dx / distance) * speed, y: (dy / distance) * speed };
}

export class ContactAttackGate {
  private readonly lastAttempts = new Map<string, number>();

  tryStart(id: string, nowMs: number, intervalMs: number): boolean {
    if (!Number.isFinite(nowMs) || !Number.isFinite(intervalMs)) return false;
    const last = this.lastAttempts.get(id);
    if (last !== undefined && nowMs - last < Math.max(0, intervalMs)) return false;
    this.lastAttempts.set(id, nowMs);
    return true;
  }

  lastAttemptAtFor(id: string): number | null {
    return this.lastAttempts.get(id) ?? null;
  }

  reset(): void {
    this.lastAttempts.clear();
  }
}