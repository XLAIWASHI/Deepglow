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
 * 当前仅接入黄桃特殊掉落（每局 5 只桃金各一次）；普通道具掉落走 economyConfig.DROP_CONFIG，不占用奖励领取记录。
 */
export const DEMO_REWARD_IDS = ['yellow_peach_special_drop'] as const;

/**
 * 黄桃形态（2026-11-29 用户改定）：食用后持续 15 秒，期间无敌、循环播放指定音乐、左键攻击改为
 * 从玩家向外扩张的环形冲击（替代手枪/刀），到期恢复普通形态与普通攻击。时长 15s 与「只有环形攻击」
 * 为规则；其余为工程值。
 * fallbackName 只在 forms.json 缺名字时使用。
 *
 * 旧口径（设计 1.1 §7「持续到本局结束、攻击不变」）已被本次用户指令覆盖；M2 的自身道具/环境免疫与
 * 道具/环境击杀回血保留。
 */
export const PEACH_FORM_CONFIG = {
  formId: 'yellow_peach_form',
  sourceItemId: 'yellow_peach',
  fallbackName: '黄桃形态',
  selfImmune: true,
  healOnItemKill: 5,
  durationMs: 15_000,
  invulnerable: true,
  musicAssetId: 'music_peach_form',
  ringAttack: {
    damage: 14, // 工程值：介于手枪 8 与刀 10 之间，15s 限时 + 多目标。
    cooldownMs: 400, // 工程值：用户 2026-11-29 要求缩短；15s 内最多约 37 次。
    expandSpeedPxPerSec: 420, // 工程值：176px 约 0.42s 扩到最大。
    maxRadiusPx: 176, // 工程值：约 11 格。
    bandPx: 12, // 工程值：环带判定厚度（目标脚点距离落在扩张前后半径 ± 该值内）。
    fadeMs: 160, // 工程值：到达最大半径后短暂淡出，让冲击收尾可见。
  },
} as const;

/** 黄桃形态提示使用现有拾取飘字样式，HUD 右上点数板第三行加一行程序文字。 */
export const PEACH_FORM_VISUAL = {
  hintColor: '#ffd166',
  ringFillColor: 0xffb02e,
  ringEdgeColor: 0xffe9a8,
  ringGlowColor: 0xff9500,
  ringFillAlpha: 0.45,
  ringEdgeAlpha: 1,
  ringGlowAlpha: 0.12,
} as const;

/** Demo 时间参数集中配置；以下均为 D41 工程值。 */
export const DEMO_TIMING_CONFIG = {
  restartHoldMs: 1000, // 设计 1.1 §12 已确定「重开约 1 秒」；I12 全局长按 R 按真实时间累计。
  rightClickSlowMotionScale: 0.35, // 设计 1.1 已确定 35%：两段式右键预备期间世界统一按此推进。
  // I17：旧「按住 220ms 才慢动作、最长 1.2s 自动结束」参数已随两段式右键废弃（设计 1.1 §4）。
} as const;
