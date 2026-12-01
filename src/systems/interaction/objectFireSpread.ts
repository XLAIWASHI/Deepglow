import { ECOLOGY_REACTION_CONFIG, type ObjectFireSpreadConfig } from './ecologyConfig';

/**
 * M9（玩法与生态升级提案 §3 M9）：物体间火势蔓延的纯逻辑快照——由 GameScene 把
 * InteractionWorld.objects（数组下标即稳定 id，objectStates 只 push 不删除）转成这个形状喂进来，
 * 不依赖 Phaser、不读 RuntimeObjectState 的具体类型，方便单测。
 */
export interface FlammableObjectSnapshot {
  readonly id: number;
  readonly x: number;
  readonly y: number;
  /** 是否可燃（tags 含 flammable 且 flammability>0）；不可燃对象永远不会被点燃/传播。 */
  readonly flammable: boolean;
  readonly burning: boolean;
  readonly charred: boolean;
  /** 湿的物体不会被点燃（§3 M9 规则 4：遇水/湿地不燃）。 */
  readonly wet: boolean;
}

interface TrackedBurning {
  eventId: string;
  /** 本条事件链已点燃的对象数（含起点），用于 §3 M9 规则 2 的 maxChain 上限。 */
  chainCount: number;
  lastSpreadAtMs: number;
}

export interface ObjectFireHazardZone {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly radiusPx: number;
}

/**
 * M9：物体间火势蔓延——只负责“哪些物体在燃烧、该不该向谁蔓延”的纯逻辑追踪，不碰 Phaser、
 * 不执行伤害（伤害仍走现有 FireHazardGate，见 hazardZones() 的用法）。实际点燃（state.burning=true）
 * 由调用方的 ignite 回调执行，这样本模块不需要知道 RuntimeObjectState 的内部字段。
 */
export class ObjectFireSpreadField {
  private readonly tracked = new Map<number, TrackedBurning>();
  private readonly config: ObjectFireSpreadConfig;

  constructor(config: ObjectFireSpreadConfig = ECOLOGY_REACTION_CONFIG.objectFire) {
    this.config = config;
  }

  reset(): void {
    this.tracked.clear();
  }

  isTracked(id: number): boolean {
    return this.tracked.has(id);
  }

  get burningCount(): number {
    return this.tracked.size;
  }

  get burningIds(): readonly number[] {
    return [...this.tracked.keys()];
  }

  /**
   * 把一个已经在燃烧的对象纳入蔓延追踪（例如火瓶/爆炸/油火蔓延直接把某个可燃对象点着了，
   * 这些既有点燃入口不需要知道本模块存在；GameScene 每 tick 扫描 burning==true 且未追踪的对象调用它）。
   */
  track(id: number, nowMs: number, eventId: string, chainCount = 1): void {
    if (this.tracked.has(id)) return;
    this.tracked.set(id, { eventId, chainCount, lastSpreadAtMs: nowMs });
  }

  /**
   * 推进一次：对追踪中但外部状态已不再燃烧/已烧焦的对象停止追踪；
   * 到达 spreadDelayMs 且事件链未达 maxChain 的燃烧对象，向 spreadRadiusPx 内未燃/未烧焦/不湿的
   * 可燃邻居蔓延——命中就调用 ignite(targetId, eventId)，调用方返回 true 才算点燃成功并继续追踪。
   */
  tick(
    nowMs: number,
    objects: readonly FlammableObjectSnapshot[],
    ignite: (id: number, eventId: string) => boolean,
  ): readonly number[] {
    const ignitedThisTick: number[] = [];
    const byId = new Map(objects.map((entry) => [entry.id, entry] as const));
    const radiusSq = this.config.spreadRadiusPx * this.config.spreadRadiusPx;
    for (const [id, tracked] of [...this.tracked]) {
      const current = byId.get(id);
      if (!current || !current.burning || current.charred) {
        this.tracked.delete(id);
        continue;
      }
      if (nowMs - tracked.lastSpreadAtMs < this.config.spreadDelayMs) continue;
      tracked.lastSpreadAtMs = nowMs;
      if (tracked.chainCount >= this.config.maxChain) continue;
      for (const other of objects) {
        if (tracked.chainCount >= this.config.maxChain) break;
        if (other.id === id || this.tracked.has(other.id)) continue;
        if (!other.flammable || other.burning || other.charred || other.wet) continue;
        const dx = other.x - current.x;
        const dy = other.y - current.y;
        if (dx * dx + dy * dy > radiusSq) continue;
        if (!ignite(other.id, tracked.eventId)) continue;
        tracked.chainCount += 1;
        this.tracked.set(other.id, { eventId: tracked.eventId, chainCount: tracked.chainCount, lastSpreadAtMs: nowMs });
        ignitedThisTick.push(other.id);
      }
    }
    return ignitedThisTick;
  }

  /** 喂给现有 FireHazardGate.step(nowMs, zones, actors, isClear) 的危险区列表（世界像素坐标）。 */
  hazardZones(objectsById: ArrayLike<{ readonly x: number; readonly y: number }>): ObjectFireHazardZone[] {
    const zones: ObjectFireHazardZone[] = [];
    for (const id of this.tracked.keys()) {
      const obj = objectsById[id];
      if (!obj) continue;
      zones.push({ id: `objectfire_${id}`, x: obj.x, y: obj.y, radiusPx: this.config.burningObjectHazardRadiusPx });
    }
    return zones;
  }
}
