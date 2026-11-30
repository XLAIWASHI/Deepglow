import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as depths from '../src/game/depths';
import {
  AIM_INDICATOR_DEPTH,
  BOSS_DEPTH,
  ENEMY_DEPTH,
  GROUND_DEPTH,
  ICE_OVERLAY_DEPTH,
  INTERACT_MARKER_DEPTH,
  LIGHT_GLOW_DEPTH,
  LIGHT_MAP_DEPTH,
  OIL_OVERLAY_DEPTH,
  PLACED_DEPTH,
  PLAYER_DEPTH,
  SANDBOX_OBJECT_DEPTH,
  SPORE_DEPTH,
  THROW_DEPTH,
  TOUCH_ATTACK_AIM_DEPTH,
  UI_DEPTH,
  WALL_SHADOW_DEPTH,
  WATER_SURFACE_DEPTH,
  WALL_SIDE_DEPTH,
  WALL_TOP_DEPTH,
} from '../src/game/depths';
import { AIM_VISUALS } from '../src/systems/interaction/gadgetConfig';

/**
 * 1.2 画面准备：深度常量集中后，数值必须与 1.1 现状一致（画面不变）。
 * 以后 1.2 有意调整层级时，改这里的期望值并在 qoder §7 记录原因。
 */

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

describe('世界层级（GameScene）', () => {
  it('数值与 1.1 现状一致（1.2 新增水面/光影/孢子，1.5 新增触控攻击方向线 38，其余不变）', () => {
    // 1.2 第 6 步起 depths 还导出了 ySortDepth 函数，这里只比数值常量。
    const world = Object.fromEntries(Object.entries(depths).filter(([name, value]) => name !== 'UI_DEPTH' && typeof value === 'number'));
    expect(world).toEqual({
      WALL_TOP_DEPTH: 1,
      WALL_SHADOW_DEPTH: 2,
      WALL_SIDE_DEPTH: 4,
      MAP_MARKER_DEPTH: 6,
      GROUND_DEPTH: 0,
      WATER_SURFACE_DEPTH: 0.5,
      TILE_DECAL_DEPTH: 0.6,
      WATER_DECOR_DEPTH: 0.62,
      Y_SORT_BASE_DEPTH: 9,
      Y_SORT_SPAN: 0.98,
      Y_SORT_RANGE_PX: 4096,
      WALL_TOP_V2_DEPTH: 10.5,
      TILE_EMISSIVE_DEPTH: 30.2,
      // 1.2 打磨 c：被墙顶盖住对象的描边剪影。
      WALL_OCCLUSION_OUTLINE_DEPTH: 30.25,
      WALL_RIM_DEPTH: 30.3,
      ICE_OVERLAY_DEPTH: 2,
      OIL_OVERLAY_DEPTH: 3,
      SANDBOX_OBJECT_DEPTH: 5,
      EXIT_GATE_DEPTH: 6,
      PLACED_DEPTH: 7,
      ITEM_SHADOW_DEPTH: 6,
      PLACED_OVERLAY_DEPTH: 8,
      SHATTER_EFFECT_DEPTH: 9,
      PICKUP_EFFECT_DEPTH: 10,
      BOSS_EFFECTS_DEPTH: 8,
      COMBAT_TARGET_DEFAULT_DEPTH: 8,
      COMBAT_LABEL_DEPTH_OFFSET: 5,
      ENEMY_DEPTH: 9,
      ENEMY_TELEGRAPH_DEPTH: 8,
      PLAYER_DEPTH: 10,
      THROW_DEPTH: 11,
      GRAPPLE_ROPE_DEPTH: 12,
      GRAPPLE_HOOK_DEPTH: 13,
      BOSS_DEPTH: 12,
      BULLET_DEPTH: 12,
      EFFECT_DEFAULT_DEPTH: 12,
      BOSS_BURST_EFFECT_DEPTH: 13,
      LIGHT_MAP_DEPTH: 30,
      LIGHT_GLOW_DEPTH: 31,
      SPORE_DEPTH: 32,
      TOUCH_ATTACK_AIM_DEPTH: 38,
      AIM_INDICATOR_DEPTH: 39,
      INTERACT_MARKER_DEPTH: 40,
    });
  });

  it('关键顺序：地面 < 冰/油 < 墙侧 < 物件 < 敌人 < 玩家 < 投掷物 < Boss < 指示层 < E 提示', () => {
    const chain = [
      ['地面', GROUND_DEPTH],
      ['水面 shader', WATER_SURFACE_DEPTH],
      ['墙顶', WALL_TOP_DEPTH],
      ['冰', ICE_OVERLAY_DEPTH],
      ['油', OIL_OVERLAY_DEPTH],
      ['墙侧', WALL_SIDE_DEPTH],
      ['沙盒物件', SANDBOX_OBJECT_DEPTH],
      ['场上道具', PLACED_DEPTH],
      ['敌人', ENEMY_DEPTH],
      ['玩家', PLAYER_DEPTH],
      ['投掷物', THROW_DEPTH],
      ['Boss', BOSS_DEPTH],
      ['光照贴图', LIGHT_MAP_DEPTH],
      ['核心光晕', LIGHT_GLOW_DEPTH],
      ['孢子', SPORE_DEPTH],
      ['触控攻击方向线', TOUCH_ATTACK_AIM_DEPTH],
      ['两段式指示层', AIM_INDICATOR_DEPTH],
      ['E 提示', INTERACT_MARKER_DEPTH],
    ] as const;
    for (let index = 1; index < chain.length; index += 1) {
      const [lowName, low] = chain[index - 1]!;
      const [highName, high] = chain[index]!;
      expect(low, `${lowName} 应低于 ${highName}`).toBeLessThan(high);
    }
  });

  it('现状里的同层：冰覆盖与墙脚阴影同为 2（按创建顺序叠放），实体都高于墙侧', () => {
    expect(ICE_OVERLAY_DEPTH).toBe(WALL_SHADOW_DEPTH);
    expect(OIL_OVERLAY_DEPTH).toBeLessThan(WALL_SIDE_DEPTH);
    for (const entity of [ENEMY_DEPTH, PLAYER_DEPTH, BOSS_DEPTH]) expect(entity).toBeGreaterThan(WALL_SIDE_DEPTH);
  });

  it('两段式指示层沿用集中常量（AIM_VISUALS.depth = 39）', () => {
    expect(AIM_VISUALS.depth).toBe(AIM_INDICATOR_DEPTH);
    expect(AIM_VISUALS.depth).toBe(39);
  });
});

describe('UI 层级（UIScene）', () => {
  it('数值与 1.1 现状一致（1.2 D 轻量新增 minimap 28 / hudBackdrop 29 / hudOverlay 34、mapOverlay 46 / mapPanel 47；1.5 新增 mobileControls 42，其余不变）', () => {
    expect(UI_DEPTH).toEqual({
      tutorialPanel: 18,
      inventoryOverlay: 20,
      inventoryPanel: 21,
      inventoryList: 22,
      inventoryText: 23,
      inventoryRecipe: 24,
      inventoryFront: 25,
      minimap: 28,
      hudBackdrop: 29,
      hudGraphics: 30,
      hudContent: 31,
      hudLabel: 32,
      interactPrompt: 33,
      hudOverlay: 34,
      bossBar: 40,
      bossBarText: 41,
      mobileControls: 42,
      mapOverlay: 46,
      mapPanel: 47,
      pauseOverlay: 50,
      pauseMenu: 51,
      deathOverlay: 60,
      deathPanel: 61,
      deathContent: 62,
      settlementOverlay: 70,
      settlementPanel: 71,
      restartHold: 80,
      restartHoldText: 81,
    });
  });

  it('关键顺序：教学 < 背包 < HUD < E 文字 < Boss 条 < 触控控件 < 大地图 < 暂停 < 死亡 < 结算 < 长按 R', () => {
    const order = [
      UI_DEPTH.tutorialPanel,
      UI_DEPTH.inventoryOverlay,
      UI_DEPTH.inventoryFront,
      UI_DEPTH.hudGraphics,
      UI_DEPTH.interactPrompt,
      UI_DEPTH.bossBar,
      UI_DEPTH.mobileControls,
      UI_DEPTH.mapOverlay,
      UI_DEPTH.mapPanel,
      UI_DEPTH.pauseOverlay,
      UI_DEPTH.deathOverlay,
      UI_DEPTH.settlementOverlay,
      UI_DEPTH.restartHold,
    ];
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(new Set(order).size).toBe(order.length);
  });
});

describe('调用方只引用集中常量', () => {
  const FILES = [
    'src/scenes/GameScene.ts',
    'src/scenes/UIScene.ts',
    'src/world/SpriteFactory.ts',
    'src/systems/combat/CombatTarget.ts',
    'src/systems/interaction/gadgetConfig.ts',
  ];

  it('这些文件里没有数字字面量深度（setDepth(数字) / depth: 数字 / depth ?? 数字）', () => {
    const offenders: string[] = [];
    for (const file of FILES) {
      const lines = readFileSync(join(ROOT, file), 'utf-8').split(/\r?\n/);
      lines.forEach((line, index) => {
        if (/setDepth\(\s*\d|\bdepth:\s*\d|depth\s*\?\?\s*\d|_DEPTH\s*=\s*\d/.test(line)) {
          offenders.push(`${file}:${index + 1}: ${line.trim()}`);
        }
      });
    }
    expect(offenders).toEqual([]);
  });
});
