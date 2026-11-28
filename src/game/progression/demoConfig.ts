import { RECIPES } from './economyConfig';

/**
 * Demo 数值集中配置；以下均为工程值（正式设计 1.1 §12），非最终平衡。
 * I13：地图补给点已删除，不再发放补给点数/补给物品；原补给物合并进初始库存（economyConfig.INITIAL_LOADOUT）。
 * 配方、掉落、回血与库存上限集中在 economyConfig.ts。
 */
export const DEMO_PROGRESSION_CONFIG = {
  killPoints: {
    glow_beetle: 12, // D41 工程值。
    green_slime: 10, // D41 工程值。
    burrowing_worm: 14, // D41 工程值。
    peach_slime: 40, // D41 工程值。
    boss_skeleton: 150, // D41 工程值。
  },
  resourcePoints: 5, // D41 工程值。
  /** 配方表（I14/I15）：普通道具全清单＋回血药剂，见 economyConfig.RECIPES。 */
  recipes: RECIPES,
} as const;

/**
 * 可通过 claimReward 领取的奖励 ID。
 * 当前仅接入既有黄桃一次性掉落；普通道具掉落走 economyConfig.DROP_CONFIG，不占用一次性奖励记录。
 */
export const DEMO_REWARD_IDS = ['yellow_peach_special_drop'] as const;

/**
 * I25（设计 1.1 §7）：黄桃形态。持续到本局结束；攻击不变，不回血、不加速、不增伤（规则，非工程值）。
 * fallbackName 只在 forms.json 缺名字时使用。
 *
 * M2（玩法与生态升级提案 §3.0 A4，草案 2026-11-27 的「建议初始工程值」；【冲突 1.1 §7】：1.1 §7 写的是
 * 「攻击不变、不默认回血」，本条新增「自身道具/环境免疫」与「道具/环境击杀回血」属新规则，2026-11-28 用户
 * 已授权按提案建议值直接实施，登记见 docs/实现问题清单.md 本轮条目）。
 */
export const PEACH_FORM_CONFIG = {
  formId: 'yellow_peach_form',
  sourceItemId: 'yellow_peach',
  fallbackName: '黄桃形态',
  selfImmune: true,
  healOnItemKill: 5,
} as const;

/**
 * I25 视觉占位（待用户确认，docs/实现问题清单.md §6「待用户确认（视觉）」）：
 * 玩家整体 tint 沿用现有 HUD 金色 #ffd166；变身提示用现有拾取飘字样式，HUD 左上点数下方加一行程序文字。
 */
export const PEACH_FORM_VISUAL = {
  playerTint: 0xffd166,
  hintColor: '#ffd166',
} as const;

/** Demo 时间参数集中配置；以下均为 D41 工程值。 */
export const DEMO_TIMING_CONFIG = {
  restartHoldMs: 1000, // 设计 1.1 §12 已确定「重开约 1 秒」；I12 全局长按 R 按真实时间累计。
  rightClickSlowMotionScale: 0.35, // 设计 1.1 已确定 35%：两段式右键预备期间世界统一按此推进。
  // I17：旧「按住 220ms 才慢动作、最长 1.2s 自动结束」参数已随两段式右键废弃（设计 1.1 §4）。
} as const;
