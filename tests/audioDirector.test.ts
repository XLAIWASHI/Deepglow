import type Phaser from 'phaser';
import { describe, expect, it, vi } from 'vitest';
import audioAssets from '../src/data/assets/audio.json';
import peachFormAssets from '../src/assets/peachForm.assets.json';
import {
  planRealAudioLoads,
  preloadRealAssets,
  PUBLIC_ASSET_MANIFEST,
} from '../src/assets/AssetLoader';
import { assetUrl } from '../src/assets/assetUrl';
import {
  AUDIO_CONFIG,
  DELIVERED_AUDIO_IDS,
  DELIVERED_MUSIC_IDS,
  DELIVERED_SFX_IDS,
  MUSIC_BY_MODE,
  resolveMusicKey,
  resolveSfxKey,
  SFX_BY_ID,
  type MusicMode,
} from '../src/systems/audio/AudioDirector';

const deliveredIds = [...audioAssets.entries, ...peachFormAssets.entries].map((entry) => entry.id);

describe('AudioDirector 纯映射与配置', () => {
  it('只使用已交付清单中的 3 条 BGM 与 17 条 SFX（含黄桃形态专属曲）', () => {
    expect(DELIVERED_AUDIO_IDS.size).toBe(20);
    expect([...DELIVERED_MUSIC_IDS].sort()).toEqual([
      'music_cave_ambient',
      'music_ocean_ambient',
      'music_peach_form',
    ]);
    expect(DELIVERED_SFX_IDS.size).toBe(17);
    expect([...DELIVERED_AUDIO_IDS].sort()).toEqual([...deliveredIds].sort());
  });

  it('六种音乐模式全部分析到真实 BGM 或 off', () => {
    const modes: MusicMode[] = ['title', 'tutorial', 'layer_one', 'boss', 'settlement', 'off'];
    expect(modes.map(resolveMusicKey)).toEqual([
      'music_ocean_ambient',
      'music_cave_ambient',
      'music_cave_ambient',
      'music_cave_ambient',
      'music_ocean_ambient',
      null,
    ]);
    expect(Object.keys(MUSIC_BY_MODE).sort()).toEqual([...modes].sort());
  });

  it('Boss 与关卡复用洞穴曲，标题与结算复用海洋曲', () => {
    expect(resolveMusicKey('boss')).toBe(resolveMusicKey('layer_one'));
    expect(resolveMusicKey('settlement')).toBe(resolveMusicKey('title'));
  });

  it('攻击、受击、击杀、Boss、拾取、UI 与开门别名都指向真实 SFX', () => {
    const requiredAliases = [
      'attack_pistol',
      'attack_knife',
      'player_hurt',
      'enemy_kill',
      'boss_attack',
      'boss_death',
      'pickup',
      'ui_confirm',
      'door_open',
    ];
    for (const alias of requiredAliases) {
      expect(resolveSfxKey(alias)).toBe(SFX_BY_ID[alias]);
      expect(DELIVERED_SFX_IDS.has(resolveSfxKey(alias) ?? '')).toBe(true);
    }
    expect(Object.values(SFX_BY_ID).every((id) => DELIVERED_SFX_IDS.has(id))).toBe(true);
  });

  it('playSfx 语义映射接受真实 asset_id，拒绝未知 id 与 BGM', () => {
    expect(resolveSfxKey('sfx_pistol')).toBe('sfx_pistol');
    expect(resolveSfxKey('sfx_boss_death')).toBe('sfx_boss_death');
    expect(resolveSfxKey('sfx_not_delivered')).toBeNull();
    expect(resolveSfxKey('music_cave_ambient')).toBeNull();
    expect(resolveSfxKey('')).toBeNull();
  });

  it('音量集中配置且明确标记 D41 工程占位与设计 tbd', () => {
    expect(AUDIO_CONFIG.masterVolume).toBeGreaterThan(0);
    expect(AUDIO_CONFIG.masterVolume).toBeLessThanOrEqual(1);
    expect(AUDIO_CONFIG.musicVolume).toBeGreaterThan(0);
    expect(AUDIO_CONFIG.musicVolume).toBeLessThanOrEqual(1);
    expect(AUDIO_CONFIG.sfxVolume).toBeGreaterThan(0);
    expect(AUDIO_CONFIG.sfxVolume).toBeLessThanOrEqual(1);
    expect(AUDIO_CONFIG.designRef).toContain('D41');
    expect(AUDIO_CONFIG.designRef).toContain('tbd');
  });
});

describe('AssetLoader 真实音频预加载', () => {
  it('按 audio.json 与黄桃形态清单的 asset_id/path 规划全部 20 条真实音频', () => {
    const plans = planRealAudioLoads(PUBLIC_ASSET_MANIFEST.files);
    expect(plans).toHaveLength(20);
    expect(plans.map((plan) => plan.key).sort()).toEqual([...deliveredIds].sort());
    for (const entry of [...audioAssets.entries, ...peachFormAssets.entries]) {
      const plan = plans.find((candidate) => candidate.key === entry.id);
      expect(plan?.path).toBe(entry.paths[0]);
      expect(PUBLIC_ASSET_MANIFEST.files).toContain(plan?.path);
      expect(plan?.path).toMatch(/\.(wav|mp3)$/);
    }
  });

  it('manifest 缺失时不规划不存在的音频', () => {
    expect(planRealAudioLoads([])).toEqual([]);
    expect(planRealAudioLoads(['assets/audio/sfx/sfx_pistol.wav'])).toEqual([
      { key: 'sfx_pistol', path: 'assets/audio/sfx/sfx_pistol.wav' },
    ]);
  });

  it('Boot 预加载调用 load.audio，且音频键不混入视觉 requestedKeys', () => {
    const audioCalls: Array<[string, string]> = [];
    const load = {
      image: vi.fn(),
      spritesheet: vi.fn(),
      audio: vi.fn((key: string, url: string) => {
        audioCalls.push([key, url]);
      }),
    };
    const result = preloadRealAssets({ load } as unknown as Phaser.Scene);
    const plans = planRealAudioLoads(PUBLIC_ASSET_MANIFEST.files);

    expect(load.audio).toHaveBeenCalledTimes(20);
    expect(audioCalls).toEqual(plans.map((plan) => [plan.key, assetUrl(plan.path)]));
    expect([...(result.audioKeys ?? [])].sort()).toEqual([...deliveredIds].sort());
    expect(result.requestedKeys.some((key) => DELIVERED_AUDIO_IDS.has(key))).toBe(false);
  });
});
