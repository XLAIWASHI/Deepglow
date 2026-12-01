import type Phaser from 'phaser';
import audioAssets from '../../data/assets/audio.json';
import peachFormAssets from '../../assets/peachForm.assets.json';
import type { AssetFile } from '../../types/assets';

export type MusicMode = 'title' | 'tutorial' | 'layer_one' | 'boss' | 'settlement' | 'off';

/**
 * D41 §6.4 检查点 7 的最小音频工程占位；正式设计音量仍为 tbd。
 * 所有播放音量集中在这里，master 由 Phaser 全局声音管理器应用。
 */
export const AUDIO_CONFIG = {
  masterVolume: 0.8,
  musicVolume: 0.35,
  sfxVolume: 0.7,
  designRef: 'D41 §6.4 检查点 7；工程占位，设计值 tbd',
} as const;

const audioFile = audioAssets as unknown as AssetFile;
const peachFormFile = peachFormAssets as unknown as AssetFile;
const deliveredAudioIds = [...audioFile.entries, ...peachFormFile.entries]
  .filter((entry) => entry.kind === 'audio')
  .map((entry) => entry.id);

export const DELIVERED_AUDIO_IDS: ReadonlySet<string> = new Set(deliveredAudioIds);
export const DELIVERED_MUSIC_IDS: ReadonlySet<string> = new Set(
  deliveredAudioIds.filter((id) => id.startsWith('music_')),
);
export const DELIVERED_SFX_IDS: ReadonlySet<string> = new Set(
  deliveredAudioIds.filter((id) => id.startsWith('sfx_')),
);

/**
 * 交付只有洞穴/海洋两条环境 BGM，没有标题、Boss 或结算专属曲。
 * 缺少专属曲的模式复用真实交付曲目；off 不虚构音频键。
 */
export const MUSIC_BY_MODE = {
  title: 'music_ocean_ambient',
  tutorial: 'music_cave_ambient',
  layer_one: 'music_cave_ambient',
  boss: 'music_cave_ambient',
  settlement: 'music_ocean_ambient',
  off: null,
} as const satisfies Record<MusicMode, string | null>;

/** 语义别名只指向已交付 SFX；没有专属文件的受击/普通击杀/开门复用最接近的真实交付音。 */
export const SFX_BY_ID: Readonly<Record<string, string>> = {
  attack: 'sfx_impact',
  attack_pistol: 'sfx_pistol',
  pistol: 'sfx_pistol',
  attack_knife: 'sfx_knife',
  knife: 'sfx_knife',
  throw: 'sfx_throw',
  glass_shatter: 'sfx_glass_shatter',
  fire: 'sfx_fire',
  ice: 'sfx_ice',
  water: 'sfx_water',
  wind: 'sfx_wind',
  steam: 'sfx_steam',
  impact: 'sfx_impact',
  hurt: 'sfx_impact',
  player_hurt: 'sfx_impact',
  enemy_hurt: 'sfx_impact',
  kill: 'sfx_impact',
  enemy_kill: 'sfx_impact',
  spring: 'sfx_spring',
  heal: 'sfx_heal',
  pickup: 'sfx_pickup',
  transform: 'sfx_transform',
  ui_confirm: 'sfx_ui_confirm',
  ui_click: 'sfx_ui_confirm',
  door_open: 'sfx_ui_confirm',
  boss_attack: 'sfx_impact',
  boss_hurt: 'sfx_impact',
  boss_death: 'sfx_boss_death',
  boss_kill: 'sfx_boss_death',
  explosion: 'sfx_explosion',
};

export function resolveMusicKey(mode: MusicMode): string | null {
  const key = MUSIC_BY_MODE[mode];
  return key && DELIVERED_MUSIC_IDS.has(key) ? key : null;
}

/** 同时接受语义别名与真实 asset_id；未知 id 和 BGM 都不能作为 SFX 播放。 */
export function resolveSfxKey(id: string): string | null {
  const key = SFX_BY_ID[id] ?? id;
  return DELIVERED_SFX_IDS.has(key) ? key : null;
}

const ACTIVE_DIRECTORS = new WeakMap<Phaser.Game, AudioDirector>();
const GESTURE_EVENTS = ['pointerdown', 'mousedown', 'touchstart', 'keydown'] as const;

/**
 * 每个 Phaser.Game 同时只保留一个 AudioDirector。
 * 场景切换时新实例先销毁旧实例，再继承音乐模式与暂停状态，避免 BGM 叠播。
 */
export class AudioDirector {
  private scene: Phaser.Scene;
  private mode: MusicMode = 'off';
  private paused = false;
  private audioUnlocked = false;
  private destroyed = false;
  private music: Phaser.Sound.BaseSound | null = null;
  private musicKey: string | null = null;
  /** 黄桃形态等临时曲：存在时压制按模式切换的 BGM，结束后恢复当前 mode。 */
  private specialMusic: Phaser.Sound.BaseSound | null = null;
  private specialKey: string | null = null;

  private readonly handleGesture = (): void => {
    this.removeGestureListeners();
    if (this.destroyed) return;
    if (this.scene.sound.locked) {
      this.scene.sound.unlock();
    } else {
      this.handleUnlocked();
    }
  };

  private readonly handleUnlocked = (): void => {
    if (this.destroyed) return;
    this.scene.sound.off('unlocked', this.handleUnlocked);
    this.removeGestureListeners();
    this.audioUnlocked = true;
    this.startMusic();
  };

  constructor(scene: Phaser.Scene) {
    const previous = ACTIVE_DIRECTORS.get(scene.game);
    const inheritedMode = previous?.mode ?? 'off';
    const inheritedPaused = previous?.paused ?? false;
    previous?.destroy();

    this.scene = scene;
    this.mode = inheritedMode;
    this.paused = inheritedPaused;
    this.scene.sound.volume = AUDIO_CONFIG.masterVolume;
    this.scene.events.once('shutdown', this.destroy, this);
    this.scene.events.once('destroy', this.destroy, this);
    ACTIVE_DIRECTORS.set(scene.game, this);

    if (this.scene.sound.locked) {
      this.armUnlock();
    } else {
      this.audioUnlocked = true;
      this.startMusic();
    }
  }

  setMusic(mode: MusicMode): void {
    if (this.destroyed) return;
    if (this.specialKey) {
      // 临时曲期间只记住场景模式（Boss 逼近/离开）；结算/停音属于更高优先级，直接结束临时曲。
      this.mode = mode;
      if (mode === 'settlement' || mode === 'off') this.stopSpecialMusic();
      return;
    }
    if (mode === this.mode) {
      if (!this.music && this.audioUnlocked) this.startMusic();
      return;
    }

    const nextKey = resolveMusicKey(mode);
    const keepsCurrentTrack = nextKey !== null && nextKey === this.musicKey;
    this.mode = mode;
    if (keepsCurrentTrack) return;

    this.stopMusic();
    if (this.audioUnlocked) this.startMusic();
  }

  /** 播放临时循环曲（黄桃形态 15s）；期间 setMusic 只更新待恢复的场景模式。 */
  playSpecialMusic(key: string): void {
    if (this.destroyed) return;
    if (this.specialKey === key) {
      if (!this.specialMusic) this.startSpecialMusic();
      return;
    }
    this.specialKey = key;
    this.stopMusic();
    this.startSpecialMusic();
  }

  /** 结束临时曲并恢复当前场景模式；重复调用无副作用。 */
  stopSpecialMusic(): void {
    this.stopSpecialMusicInternal(true);
  }

  playSfx(id: string): void {
    if (this.destroyed || this.paused || !this.audioUnlocked) return;
    const key = resolveSfxKey(id);
    if (!key || !this.scene.cache.audio.exists(key)) return;
    this.scene.sound.play(key, { volume: AUDIO_CONFIG.sfxVolume });
  }

  setPaused(paused: boolean): void {
    if (this.destroyed || paused === this.paused) return;
    this.paused = paused;
    if (paused) {
      this.scene.sound.pauseAll();
      return;
    }
    this.scene.sound.resumeAll();
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.removeGestureListeners();
    this.scene.sound.off('unlocked', this.handleUnlocked);
    this.scene.events.off('shutdown', this.destroy, this);
    this.scene.events.off('destroy', this.destroy, this);
    this.stopSpecialMusicInternal(false);
    this.stopMusic();
    this.scene.sound.stopAll();
    this.scene.sound.removeAll();
    if (ACTIVE_DIRECTORS.get(this.scene.game) === this) {
      ACTIVE_DIRECTORS.delete(this.scene.game);
    }
  }

  private armUnlock(): void {
    if (typeof window === 'undefined' || this.destroyed) return;
    this.scene.sound.once('unlocked', this.handleUnlocked);
    for (const event of GESTURE_EVENTS) {
      window.addEventListener(event, this.handleGesture, { capture: true, passive: true });
    }
  }

  private removeGestureListeners(): void {
    if (typeof window === 'undefined') return;
    for (const event of GESTURE_EVENTS) {
      window.removeEventListener(event, this.handleGesture, true);
    }
  }

  private startMusic(): void {
    if (this.destroyed || !this.audioUnlocked) return;
    if (this.specialKey) {
      this.startSpecialMusic();
      return;
    }
    const key = resolveMusicKey(this.mode);
    if (!key || !this.scene.cache.audio.exists(key) || this.musicKey === key) return;
    this.stopMusic();

    const music = this.scene.sound.add(key, {
      loop: true,
      volume: AUDIO_CONFIG.musicVolume,
    });
    this.music = music;
    this.musicKey = key;
    music.play();
    if (this.paused) music.pause();
  }

  private startSpecialMusic(): void {
    if (this.destroyed || !this.audioUnlocked || !this.specialKey || this.specialMusic) return;
    const key = this.specialKey;
    if (!this.scene.cache.audio.exists(key)) return;
    const music = this.scene.sound.add(key, {
      loop: true,
      volume: AUDIO_CONFIG.musicVolume,
    });
    this.specialMusic = music;
    music.play();
    if (this.paused) music.pause();
  }

  private stopSpecialMusicInternal(resume: boolean): void {
    const music = this.specialMusic;
    const hadSpecial = this.specialKey !== null;
    this.specialMusic = null;
    this.specialKey = null;
    if (music) {
      music.stop();
      this.scene.sound.remove(music);
    }
    if (resume && hadSpecial && this.audioUnlocked && !this.destroyed) this.startMusic();
  }

  private stopMusic(): void {
    const music = this.music;
    this.music = null;
    this.musicKey = null;
    if (!music) return;
    music.stop();
    this.scene.sound.remove(music);
  }
}
