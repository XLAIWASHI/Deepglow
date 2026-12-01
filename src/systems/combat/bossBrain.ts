import type { BossAttackDefinition, BossDefinition } from '../../types/gameplay';
import { BOSS_MOVEMENT_CONFIG } from './combatConfig';

export type BossAttack = 'slam' | 'sweep' | 'spikes';

export interface BossBrainSnapshot {
  phase: 1 | 2;
  state: 'idle' | 'windup' | 'active' | 'recover';
  attack: BossAttack;
  elapsedMs: number;
  speedMultiplier: number;
}

type BossState = BossBrainSnapshot['state'];
type BossPhase = BossBrainSnapshot['phase'];

export interface BossCombatPhaseConfig {
  attackIds: readonly BossAttack[];
  triggerHpRatio: number;
  timeMultiplier: number;
}

export interface BossCombatConfig {
  phases: Readonly<Record<BossPhase, BossCombatPhaseConfig>>;
  attacks: Readonly<Record<BossAttack, BossAttackDefinition>>;
  defaultAttack: BossAttack;
}

const BOSS_ATTACK_IDS: readonly BossAttack[] = ['slam', 'sweep', 'spikes'];
const TIME_EPSILON_MS = 1e-9;

function isBossAttackId(value: string): value is BossAttack {
  return (BOSS_ATTACK_IDS as readonly string[]).includes(value);
}

function phaseNumberFor(id: string): BossPhase | null {
  if (id === 'phase_1') return 1;
  if (id === 'phase_2') return 2;
  return null;
}

function finiteNumber(value: unknown, path: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`${path} 必须是有限数值`);
  }
  return value;
}

function nonNegativeNumber(value: unknown, path: string): number {
  const number = finiteNumber(value, path);
  if (number < 0) throw new Error(`${path} 不能为负数`);
  return number;
}

function validateAttack(
  attack: BossAttackDefinition | undefined,
  path: string,
): asserts attack is BossAttackDefinition & { id: BossAttack } {
  if (!attack || typeof attack !== 'object') throw new Error(`${path} 缺少攻击定义`);
  if (!isBossAttackId(attack.id)) throw new Error(`${path}.id 不是受支持的 Boss 攻击：${String(attack.id)}`);
  if (typeof attack.animation_id !== 'string' || attack.animation_id.length === 0) {
    throw new Error(`${path}.animation_id 不能为空`);
  }
  nonNegativeNumber(attack.damage, `${path}.damage`);
  nonNegativeNumber(attack.impulse, `${path}.impulse`);
  nonNegativeNumber(attack.radius_px, `${path}.radius_px`);
  const windupMs = nonNegativeNumber(attack.windup_ms, `${path}.windup_ms`);
  const activeMs = nonNegativeNumber(attack.active_ms, `${path}.active_ms`);
  const recoveryMs = nonNegativeNumber(attack.recovery_ms, `${path}.recovery_ms`);
  const durationMs = windupMs + activeMs + recoveryMs;
  if (!Number.isFinite(durationMs) || durationMs <= 0) {
    throw new Error(`${path} 的攻击总时长必须为有限正数`);
  }
}

function validatePhase(
  phase: BossCombatPhaseConfig | undefined,
  phaseNumber: BossPhase,
  attacks: Readonly<Record<BossAttack, BossAttackDefinition>>,
): void {
  const path = `Boss phases.${phaseNumber}`;
  if (!phase || typeof phase !== 'object') throw new Error(`${path} 缺失`);
  const triggerHpRatio = finiteNumber(phase.triggerHpRatio, `${path}.triggerHpRatio`);
  if (triggerHpRatio <= 0 || triggerHpRatio > 1) {
    throw new Error(`${path}.triggerHpRatio 必须大于 0 且不超过 1`);
  }
  const timeMultiplier = finiteNumber(phase.timeMultiplier, `${path}.timeMultiplier`);
  if (timeMultiplier <= 0) throw new Error(`${path}.timeMultiplier 必须大于 0`);
  if (!Array.isArray(phase.attackIds) || phase.attackIds.length === 0) {
    throw new Error(`${path}.attackIds 不能为空`);
  }
  for (const [index, attackId] of phase.attackIds.entries()) {
    if (!isBossAttackId(attackId) || !attacks[attackId]) {
      throw new Error(`${path}.attackIds[${index}] 引用了不存在的攻击：${String(attackId)}`);
    }
  }
}

function validateCombatConfig(config: BossCombatConfig): void {
  if (!config || typeof config !== 'object') throw new Error('BossCombatConfig 缺失');
  const attacks = config.attacks;
  if (!attacks || typeof attacks !== 'object') throw new Error('BossCombatConfig.attacks 缺失');
  for (const key of Object.keys(attacks)) {
    if (!isBossAttackId(key)) throw new Error(`BossCombatConfig.attacks 包含未知攻击：${key}`);
  }
  for (const attackId of BOSS_ATTACK_IDS) {
    const attack = attacks[attackId];
    validateAttack(attack, `BossCombatConfig.attacks.${attackId}`);
    if (attack.id !== attackId) {
      throw new Error(`BossCombatConfig.attacks.${attackId}.id 与配置键不一致`);
    }
  }
  validatePhase(config.phases?.[1], 1, attacks);
  validatePhase(config.phases?.[2], 2, attacks);
  if (!isBossAttackId(config.defaultAttack) || !attacks[config.defaultAttack]) {
    throw new Error('BossCombatConfig.defaultAttack 引用了不存在的攻击');
  }
  if (config.defaultAttack !== config.phases[1].attackIds[0]) {
    throw new Error('BossCombatConfig.defaultAttack 必须取阶段 1 的首招');
  }
}

/** 将生成 JSON 的 Boss 定义投影为行为脑所需的只读运行配置，并拒绝非法时序/引用。 */
export function bossCombatConfigFromDefinition(definition: BossDefinition): BossCombatConfig {
  if (!definition || typeof definition !== 'object') throw new Error('BossDefinition 缺失');
  if (!Array.isArray(definition.attacks)) throw new Error('BossDefinition.attacks 缺失');
  if (!Array.isArray(definition.phases)) throw new Error('BossDefinition.phases 缺失');

  const attacks = {} as Record<BossAttack, BossAttackDefinition>;
  for (const [index, attack] of definition.attacks.entries()) {
    const path = `BossDefinition.attacks[${index}]`;
    validateAttack(attack, path);
    if (Object.hasOwn(attacks, attack.id)) throw new Error(`${path}.id 重复：${attack.id}`);
    attacks[attack.id] = { ...attack };
  }
  for (const attackId of BOSS_ATTACK_IDS) {
    if (!Object.hasOwn(attacks, attackId)) throw new Error(`BossDefinition 缺少攻击：${attackId}`);
  }

  const phases = {} as Record<BossPhase, BossCombatPhaseConfig>;
  for (const [index, phase] of definition.phases.entries()) {
    const path = `BossDefinition.phases[${index}]`;
    if (!phase || typeof phase !== 'object') throw new Error(`${path} 缺失`);
    const phaseNumber = phaseNumberFor(phase.id);
    if (phaseNumber === null) throw new Error(`${path}.id 必须是 phase_1 或 phase_2`);
    if (Object.hasOwn(phases, phaseNumber)) throw new Error(`${path}.id 重复：${phase.id}`);
    if (!Array.isArray(phase.attack_ids) || phase.attack_ids.length === 0) {
      throw new Error(`${path}.attack_ids 不能为空`);
    }
    const attackIds = phase.attack_ids.map((attackId, attackIndex) => {
      if (!isBossAttackId(attackId) || !Object.hasOwn(attacks, attackId)) {
        throw new Error(`${path}.attack_ids[${attackIndex}] 引用了不存在的攻击：${String(attackId)}`);
      }
      return attackId;
    });
    phases[phaseNumber] = {
      attackIds,
      triggerHpRatio: finiteNumber(phase.trigger_hp_ratio, `${path}.trigger_hp_ratio`),
      timeMultiplier: finiteNumber(phase.time_multiplier, `${path}.time_multiplier`),
    };
  }
  if (!Object.hasOwn(phases, 1) || !Object.hasOwn(phases, 2)) {
    throw new Error('BossDefinition 必须同时包含 phase_1 与 phase_2');
  }

  const phaseOne = phases[1];
  const defaultAttack = phaseOne.attackIds[0];
  if (!defaultAttack) throw new Error('BossDefinition.phase_1 缺少首招');
  const config: BossCombatConfig = { phases, attacks, defaultAttack };
  validateCombatConfig(config);
  return config;
}

function nonNegativeDelta(deltaMs: number): number {
  return Number.isFinite(deltaMs) ? Math.max(0, deltaMs) : 0;
}

/** Boss 恢复期站位速度：过远逼近、过近后撤、理想距离附近侧移；其他状态恒为零。 */
export function bossRecoveryVelocity(
  position: { readonly x: number; readonly y: number },
  target: { readonly x: number; readonly y: number },
  state: BossState,
  phase: BossPhase,
  strafeSign: number,
  canMove = true,
): { x: number; y: number } {
  if (state !== 'recover' || !canMove) return { x: 0, y: 0 };
  const dx = target.x - position.x;
  const dy = target.y - position.y;
  const distance = Math.hypot(dx, dy);
  if (!Number.isFinite(distance) || distance < 1e-9) return { x: 0, y: 0 };
  const nx = dx / distance;
  const ny = dy / distance;
  const speed = BOSS_MOVEMENT_CONFIG.recoverSpeedPxPerSecond[phase];
  const preferred = BOSS_MOVEMENT_CONFIG.preferredDistancePx;
  const deadband = BOSS_MOVEMENT_CONFIG.distanceDeadbandPx;
  if (distance > preferred + deadband) return { x: nx * speed, y: ny * speed };
  if (distance < preferred - deadband) return { x: -nx * speed, y: -ny * speed };
  const side = strafeSign < 0 ? -1 : 1;
  const strafeSpeed = speed * BOSS_MOVEMENT_CONFIG.strafeSpeedScale;
  return { x: -ny * side * strafeSpeed || 0, y: nx * side * strafeSpeed || 0 };
}

/** 巨大骷髅的纯时间行为脑；伤害与特效由调用方按 state/attack 执行。 */
export class BossBrain {
  private phase: BossPhase = 1;
  private state: BossState = 'idle';
  private attack: BossAttack;
  private attackIndex = 0;
  private elapsedMs = 0;

  constructor(private readonly config: BossCombatConfig) {
    validateCombatConfig(config);
    this.attack = config.defaultAttack;
    this.reset();
  }

  reset(): void {
    this.phase = 1;
    this.state = 'idle';
    this.attack = this.config.defaultAttack;
    this.attackIndex = 0;
    this.elapsedMs = 0;
  }

  update(
    deltaMs: number,
    hpRatio: number,
    playerAlive: boolean,
  ): BossBrainSnapshot {
    if (!playerAlive) {
      this.state = 'idle';
      this.attack = this.config.defaultAttack;
      this.attackIndex = 0;
      this.elapsedMs = 0;
      return this.snapshot();
    }

    // 半血只进不退；即使后续 hpRatio 回升也保持阶段 2。
    if (Number.isFinite(hpRatio) && hpRatio <= this.config.phases[2].triggerHpRatio) {
      this.phase = 2;
    }

    let remainingMs = nonNegativeDelta(deltaMs);
    if (this.state === 'idle') {
      if (remainingMs <= TIME_EPSILON_MS) return this.snapshot();
      this.beginNextAttack();
    }

    while (remainingMs > TIME_EPSILON_MS) {
      const durationMs = this.stateDurationMs();
      const untilTransitionMs = durationMs - this.elapsedMs;
      if (remainingMs + TIME_EPSILON_MS < untilTransitionMs) {
        this.elapsedMs += remainingMs;
        return this.snapshot();
      }
      remainingMs = Math.max(0, remainingMs - untilTransitionMs);
      this.elapsedMs = 0;
      this.transition();
    }

    return this.snapshot();
  }

  private beginNextAttack(): void {
    const sequence = this.config.phases[this.phase].attackIds;
    this.attack = sequence[this.attackIndex] ?? this.config.defaultAttack;
    this.state = 'windup';
    this.elapsedMs = 0;
  }

  private transition(): void {
    switch (this.state) {
      case 'windup':
        this.state = 'active';
        break;
      case 'active':
        this.state = 'recover';
        break;
      case 'recover':
        // 恢复结束直接开始下一招，不插入额外 idle 冷却。
        const sequence = this.config.phases[this.phase].attackIds;
        this.attackIndex = (this.attackIndex + 1) % sequence.length;
        this.beginNextAttack();
        break;
      case 'idle':
        this.beginNextAttack();
        break;
    }
  }

  private stateDurationMs(): number {
    const attack = this.config.attacks[this.attack];
    const baseDurationMs = this.state === 'windup'
      ? attack.windup_ms
      : this.state === 'active'
        ? attack.active_ms
        : attack.recovery_ms;
    return baseDurationMs * this.timeMultiplier();
  }

  private timeMultiplier(): number {
    return this.config.phases[this.phase].timeMultiplier;
  }

  private snapshot(): BossBrainSnapshot {
    return {
      phase: this.phase,
      state: this.state,
      attack: this.attack,
      elapsedMs: this.elapsedMs,
      speedMultiplier: 1 / this.timeMultiplier(),
    };
  }
}
