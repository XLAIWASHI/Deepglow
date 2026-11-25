/** Demo 数值集中配置；以下均为 D41 工程占位，正式设计值 tbd。 */
export const DEMO_PROGRESSION_CONFIG = {
  killPoints: {
    glow_beetle: 12, // D41 工程占位；设计值 tbd。
    green_slime: 10, // D41 工程占位；设计值 tbd。
    burrowing_worm: 14, // D41 工程占位；设计值 tbd。
    peach_slime: 40, // D41 工程占位；设计值 tbd。
    boss_skeleton: 150, // D41 工程占位；设计值 tbd。
  },
  resourcePoints: 5, // D41 工程占位；设计值 tbd。
  supplyPoints: 20, // D41 工程占位；设计值 tbd。
  supplyItems: [
    // D41 工程占位；道具与数量设计值 tbd。
    { itemId: 'fire_bottle', quantity: 2 },
    // D41 工程占位；道具与数量设计值 tbd。
    { itemId: 'ice_bottle', quantity: 2 },
    // D41 工程占位；道具与数量设计值 tbd。
    { itemId: 'bomb', quantity: 2 },
  ],
  recipes: [
    // D41 工程占位；配方、产物数量与价格设计值 tbd。
    { id: 'craft_fire', itemId: 'fire_bottle', quantity: 3, cost: 15 },
    // D41 工程占位；配方、产物数量与价格设计值 tbd。
    { id: 'craft_ice', itemId: 'ice_bottle', quantity: 3, cost: 15 },
    // D41 工程占位；配方、产物数量与价格设计值 tbd。
    { id: 'craft_bomb', itemId: 'bomb', quantity: 2, cost: 25 },
    // D41 工程占位；配方、产物数量与价格设计值 tbd。
    { id: 'craft_ball', itemId: 'bowling_ball', quantity: 1, cost: 20 },
    // D41 工程占位；配方、产物数量与价格设计值 tbd。
    { id: 'craft_magnet', itemId: 'magnet', quantity: 1, cost: 18 },
  ],
} as const;

/**
 * 可通过 claimReward 领取的奖励 ID。
 * D41 工程占位；当前仅接入既有黄桃一次性掉落，完整奖励集合设计值 tbd。
 */
export const DEMO_REWARD_IDS = ['yellow_peach_special_drop'] as const;

/** Demo 时间参数集中配置；以下均为 D41 工程占位，正式设计值 tbd。 */
export const DEMO_TIMING_CONFIG = {
  restartHoldMs: 1000, // D41 工程占位；设计值 tbd。
  rightClickSlowMotionScale: 0.35, // D41 工程占位；设计值 tbd。
  rightClickMaxHoldMs: 1200, // D41 工程占位；设计值 tbd。
} as const;
