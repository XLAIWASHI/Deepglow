import type { EcologicalTheme } from './themeDistribution';

/**
 * M11（玩法与生态升级提案 §3 M11）：遭遇集中成房间——纯逻辑的敌人组成表。
 * “房间”不是新开的几何房间（本项目的腔体本就是有机洞穴，不画墙/门），而是把 roomSize 只敌人
 * 聚簇摆在同一个锚点附近（roomEnemySpreadTiles 格内），让玩家一进腔就看到一整群敌人，与散落
 * 单只遭遇形成对比。消耗方沿用现有 `pickPlaceableCells`/`EncounterDefinition`，不新开判定系统。
 */

/** 甲虫=glow_beetle、蠕虫=burrowing_worm、史莱姆=green_slime（桃金史莱姆是 I24 专属特殊遭遇，不在这里）。 */
export interface EnemyWeight {
  readonly enemyId: string;
  readonly weight: number;
}

/** 提案 §3 M11 表格：主题 → 敌人组成权重。null 主题（无主题格）三种各 1。 */
export const ENCOUNTER_ROOM_COMPOSITION: Readonly<Record<EcologicalTheme | 'default', readonly EnemyWeight[]>> = {
  dark_rock: [
    { enemyId: 'glow_beetle', weight: 2 },
    { enemyId: 'burrowing_worm', weight: 2 },
    { enemyId: 'green_slime', weight: 1 },
  ],
  luminous_fungus: [
    { enemyId: 'green_slime', weight: 3 },
    { enemyId: 'glow_beetle', weight: 1 },
  ],
  underground_water: [
    { enemyId: 'green_slime', weight: 2 },
    { enemyId: 'burrowing_worm', weight: 2 },
  ],
  default: [
    { enemyId: 'glow_beetle', weight: 1 },
    { enemyId: 'burrowing_worm', weight: 1 },
    { enemyId: 'green_slime', weight: 1 },
  ],
} as const;

export type EncounterRoomEcologyKind = 'oil_pool' | 'fungus_clump' | 'wetland';

/** 房间主题与对应生态绑定；无主题房间不强制添加生态。 */
export function encounterRoomEcologyFor(theme: EcologicalTheme | null): EncounterRoomEcologyKind | null {
  if (theme === 'dark_rock') return 'oil_pool';
  if (theme === 'luminous_fungus') return 'fungus_clump';
  if (theme === 'underground_water') return 'wetland';
  return null;
}

/** 按权重从组成表里抽一个敌人 id（纯函数，roll 是调用方传入的 0..1 随机数，便于单测）。 */
export function pickCompositionEnemy(pool: readonly EnemyWeight[], roll: number): string | null {
  const valid = pool.filter((entry) => Number.isFinite(entry.weight) && entry.weight > 0);
  const total = valid.reduce((sum, entry) => sum + entry.weight, 0);
  if (total <= 0) return null;
  let remaining = Math.max(0, Math.min(1, roll)) * total;
  for (const entry of valid) {
    remaining -= entry.weight;
    if (remaining < 0) return entry.enemyId;
  }
  return valid[valid.length - 1]?.enemyId ?? null;
}

/** 组成表里按主题取池；拿不到主题（null）时走 default（§3 M11 表格“无主题”一行）。 */
export function compositionPoolFor(theme: EcologicalTheme | null): readonly EnemyWeight[] {
  return theme ? ENCOUNTER_ROOM_COMPOSITION[theme] : ENCOUNTER_ROOM_COMPOSITION.default;
}
