/**
 * 1.2 光影第 1 步的 Phaser 层（参数与纯函数在 src/game/lighting/lightingConfig.ts）。
 * - 光照贴图：与相机视野同大的 RenderTexture，每帧先填环境暗色，再把视野内光源的径向渐变 ADD 上去，
 *   整层 MULTIPLY 盖在世界上（只画视野内光源，几十个 stamp，性能可控）。
 * - 发光：第二张 RenderTexture，只画 r×0.35 的核心光晕，ADD 叠在世界上（玩家光不画核心，避免冲白）。
 * - 暗角 / 泛光 / 轻微青色调色：camera.postFX，仅 WebGL。
 * - 孢子：ADD 粒子，在视野内随机出生、在世界里缓慢上飘（不跟着屏幕走）。
 * Canvas 回退只保留光照贴图（发光层、孢子、postFX 都不建）。
 */
import Phaser from 'phaser';
import { LIGHT_GLOW_DEPTH, LIGHT_MAP_DEPTH, SPORE_DEPTH } from '../game/depths';
import type { RenderCaps } from '../game/renderCaps';
import {
  colorToCss,
  colorToHex,
  fireLightRadius,
  flicker,
  gradientStops,
  haloStops,
  LIGHTING_CONFIG,
  LIGHTING_PROFILE_V1,
  lightRadius,
  scaleColor,
  visibleLights,
  type LightColor,
  type LightingProfile,
  type LightKind,
  type LightKindId,
  type LightSource,
} from '../game/lighting/lightingConfig';

/** 1.2 第 6 步：墙层单独环境光遮罩（TerrainV2Layer 生成，1 格 1 像素，屏幕格是墙＝不透明）。 */
export interface WallLightInput {
  readonly multiplyKey: string;
  readonly addKey: string;
  readonly widthTiles: number;
  readonly heightTiles: number;
}

export interface FireLightInput {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly radiusPx: number;
}

export interface LightingFrame {
  readonly player: { x: number; y: number } | null;
  readonly fires: readonly FireLightInput[];
  readonly worldTimeMs: number;
}

const SPORE_KEY = 'light_spore';
const SPORE_TINTS = [0x7fffe0, 0xb8fff0, 0x9fd8ff, 0xff9fe0, 0x7fdc76];

function gradientKey(profile: LightingProfile, kind: LightKindId): string {
  return profile.id === 'v1' ? `light_gradient_${kind}` : `light_gradient_${profile.id}_${kind}`;
}

function haloKey(profile: LightingProfile, kind: LightKindId | 'lamp_halo'): string {
  return `light_halo_${profile.id}_${kind}`;
}

function radialTexture(scene: Phaser.Scene, key: string, color: LightColor, stops: readonly { offset: number; value: number }[]): void {
  if (scene.textures.exists(key)) return;
  const size = LIGHTING_CONFIG.gradientTexturePx;
  const texture = scene.textures.createCanvas(key, size, size);
  if (!texture) return;
  const context = texture.getContext();
  const half = size / 2;
  const gradient = context.createRadialGradient(half, half, 0, half, half, half);
  for (const stop of stops) gradient.addColorStop(stop.offset, `rgba(${colorToCss(color)}, ${stop.value.toFixed(4)})`);
  context.fillStyle = gradient;
  context.fillRect(0, 0, size, size);
  texture.refresh();
}

function seedOf(id: string): number {
  let hash = 0;
  for (let index = 0; index < id.length; index += 1) hash = (Math.imul(hash, 31) + id.charCodeAt(index)) >>> 0;
  return hash;
}

/** 预生成按颜色着色的径向渐变（Canvas 与 WebGL 都能用，不依赖 tint）。 */
function ensureGradientTexture(scene: Phaser.Scene, profile: LightingProfile, kind: LightKindId): void {
  const definition = profile.kinds[kind];
  if (!definition) return;
  const color = scaleColor(definition.color, definition.intensity);
  // 颜色保持满值、亮度放在 alpha：ADD 叠加时实际加上的是 颜色×alpha＝颜色×衰减（颜色里再乘一次会变成衰减平方）。
  radialTexture(scene, gradientKey(profile, kind), color, gradientStops(LIGHTING_CONFIG.gradientSteps, profile.falloffExponent));
  if (profile.halo.mode === 'gaussian') radialTexture(scene, haloKey(profile, kind), color, haloStops(profile.halo.sigmaRatio));
}

function ensureSporeTexture(scene: Phaser.Scene): string {
  if (scene.textures.exists(SPORE_KEY)) return SPORE_KEY;
  const graphics = scene.make.graphics({ x: 0, y: 0 }, false);
  graphics.fillStyle(0xffffff, 0.35);
  graphics.fillRect(0, 1, 4, 2);
  graphics.fillRect(1, 0, 2, 4);
  graphics.fillStyle(0xffffff, 1);
  graphics.fillRect(1, 1, 2, 2);
  graphics.generateTexture(SPORE_KEY, 4, 4);
  graphics.destroy();
  return SPORE_KEY;
}

export class LightingLayer {
  private readonly scene: Phaser.Scene;
  private readonly caps: RenderCaps;
  private readonly staticLights: LightSource[];
  private readonly lightMap: Phaser.GameObjects.RenderTexture;
  private readonly glowMap: Phaser.GameObjects.RenderTexture | null;
  private readonly spores: Phaser.GameObjects.Particles.ParticleEmitter | null;
  private readonly ambientHex: number;
  private readonly mapWidth: number;
  private readonly mapHeight: number;
  private readonly profile: LightingProfile;
  /** 墙层与水面层的单独环境光遮罩：每对＝先 MULTIPLY 再 ADD。 */
  private readonly maskPairs: { multiply: Phaser.GameObjects.Image; add: Phaser.GameObjects.Image }[] = [];
  private lastStats = { lights: 0, glows: 0 };

  constructor(
    scene: Phaser.Scene,
    caps: RenderCaps,
    staticLights: readonly LightSource[],
    profile: LightingProfile = LIGHTING_PROFILE_V1,
    wallLight: WallLightInput | null = null,
    waterLight: WallLightInput | null = null,
  ) {
    this.scene = scene;
    this.caps = caps;
    this.profile = profile;
    this.staticLights = [...staticLights];
    const camera = scene.cameras.main;
    // 视野尺寸（世界像素）＋2：相机按小数滚动，贴图左上角取整后仍要盖满视野。
    this.mapWidth = Math.ceil(camera.width / camera.zoom) + 2;
    this.mapHeight = Math.ceil(camera.height / camera.zoom) + 2;
    this.ambientHex = colorToHex(profile.ambient);
    for (const kind of Object.keys(profile.kinds) as LightKindId[]) ensureGradientTexture(scene, profile, kind);
    if (profile.playerHalo) radialTexture(scene, haloKey(profile, 'lamp_halo'), profile.playerHalo.color, haloStops(profile.halo.mode === 'gaussian' ? profile.halo.sigmaRatio : 0.42));
    // 墙层单独环境光：不加进显示列表的两张遮罩图（×16 铺到世界），每帧先 MULTIPLY 再 ADD 画进光照贴图。
    for (const mask of [profile.wall ? wallLight : null, waterLight]) {
      if (!mask || !scene.textures.exists(mask.multiplyKey) || !scene.textures.exists(mask.addKey)) continue;
      this.maskPairs.push({
        multiply: scene.make.image({ x: 0, y: 0, key: mask.multiplyKey }, false).setOrigin(0).setScale(16).setBlendMode(Phaser.BlendModes.MULTIPLY),
        add: scene.make.image({ x: 0, y: 0, key: mask.addKey }, false).setOrigin(0).setScale(16).setBlendMode(Phaser.BlendModes.ADD),
      });
    }

    this.lightMap = scene.add
      .renderTexture(0, 0, this.mapWidth, this.mapHeight)
      .setOrigin(0)
      .setDepth(LIGHT_MAP_DEPTH)
      .setBlendMode(Phaser.BlendModes.MULTIPLY);
    if (caps.webgl) {
      this.glowMap = scene.add
        .renderTexture(0, 0, this.mapWidth, this.mapHeight)
        .setOrigin(0)
        .setDepth(LIGHT_GLOW_DEPTH)
        .setBlendMode(Phaser.BlendModes.ADD);
      this.spores = this.createSpores();
      this.applyPostFx();
    } else {
      this.glowMap = null;
      this.spores = null;
    }
  }

  get stats(): { lights: number; glows: number } {
    return this.lastStats;
  }

  private createSpores(): Phaser.GameObjects.Particles.ParticleEmitter {
    const key = ensureSporeTexture(this.scene);
    const camera = this.scene.cameras.main;
    const lifespan = 7000;
    return this.scene.add
      .particles(0, 0, key, {
        x: { onEmit: () => camera.worldView.x + Math.random() * camera.worldView.width },
        y: { onEmit: () => camera.worldView.y + Math.random() * camera.worldView.height },
        lifespan: { min: lifespan * 0.6, max: lifespan * 1.3 },
        speedX: { min: -5, max: 5 },
        speedY: { min: -9, max: -2 },
        alpha: { start: 0.85, end: 0 },
        scale: { min: 0.35, max: 0.8 },
        tint: SPORE_TINTS,
        blendMode: Phaser.BlendModes.ADD,
        frequency: Math.round(lifespan / this.profile.sporeCount),
        maxAliveParticles: this.profile.sporeCount,
      })
      .setDepth(SPORE_DEPTH);
  }

  private applyPostFx(): void {
    const fx = this.scene.cameras.main.postFX;
    if (!fx) return;
    const { bloom, vignette, colorTint } = this.profile;
    fx.addBloom(bloom.color, bloom.offsetX, bloom.offsetY, bloom.blurStrength, bloom.strength, bloom.steps);
    fx.addVignette(vignette.x, vignette.y, vignette.radius, vignette.strength);
    const matrix = fx.addColorMatrix();
    matrix.set([
      colorTint.r, 0, 0, 0, 0,
      0, colorTint.g, 0, 0, 0,
      0, 0, colorTint.b, 0, 0,
      0, 0, 0, 1, 0,
    ]);
  }

  update(frame: LightingFrame): void {
    const camera = this.scene.cameras.main;
    const left = Math.floor(camera.worldView.x);
    const top = Math.floor(camera.worldView.y);
    const view = { x: left, y: top, width: this.mapWidth, height: this.mapHeight };
    const dynamic: LightSource[] = [];
    if (frame.player) dynamic.push({ x: frame.player.x, y: frame.player.y - 10, kind: 'player' });
    for (const fire of frame.fires) {
      dynamic.push({
        x: fire.x,
        y: fire.y,
        kind: 'fire',
        radiusPx: fireLightRadius(fire.radiusPx),
        intensity: flicker(frame.worldTimeMs, seedOf(fire.id)),
      });
    }
    const kinds = this.profile.kinds;
    const lights = [
      ...visibleLights(this.staticLights, view, LIGHTING_CONFIG.cullMarginPx, kinds),
      ...visibleLights(dynamic, view, LIGHTING_CONFIG.cullMarginPx, kinds),
    ];

    this.lightMap.setPosition(left, top);
    this.lightMap.fill(this.ambientHex, 1);
    const size = LIGHTING_CONFIG.gradientTexturePx;
    for (const light of lights) {
      const radius = lightRadius(light, kinds);
      this.lightMap.stamp(gradientKey(this.profile, light.kind), undefined, light.x - left, light.y - top, {
        scale: (radius * 2) / size,
        alpha: Math.max(0, Math.min(1, light.intensity ?? 1)),
        blendMode: Phaser.BlendModes.ADD,
      });
    }
    // 墙区域：×lightScale 再 +(墙环境 − lightScale×地面环境) ⇒ 墙环境 + lightScale×光照（README §6 第 1' 层）。
    for (const pair of this.maskPairs) {
      this.lightMap.draw(pair.multiply, -left, -top);
      this.lightMap.draw(pair.add, -left, -top);
    }
    let glows = 0;
    if (this.glowMap && this.profile.halo.mode === 'gaussian') {
      this.glowMap.setPosition(left, top);
      this.glowMap.clear();
      const haloAlpha = this.profile.halo.alpha;
      for (const light of lights) {
        const definition = kinds[light.kind];
        if (!definition) continue;
        const radius = lightRadius(light, kinds);
        if (light.kind === 'player' && this.profile.playerHalo) {
          this.glowMap.stamp(haloKey(this.profile, 'lamp_halo'), undefined, light.x - left, light.y - top, {
            scale: (radius * 2) / size,
            alpha: this.profile.playerHalo.alpha,
            blendMode: Phaser.BlendModes.ADD,
          });
          glows += 1;
          continue;
        }
        if (!definition.coreGlow) continue;
        this.glowMap.stamp(haloKey(this.profile, light.kind), undefined, light.x - left, light.y - top, {
          scale: (radius * 2) / size,
          alpha: haloAlpha * Math.max(0, Math.min(1.2, light.intensity ?? 1)),
          blendMode: Phaser.BlendModes.ADD,
        });
        glows += 1;
      }
    } else if (this.glowMap) {
      this.glowMap.setPosition(left, top);
      this.glowMap.clear();
      for (const light of lights) {
        const definition: LightKind | undefined = kinds[light.kind];
        if (!definition) continue;
        const wash = definition.wash ?? 0;
        if (wash > 0) {
          this.glowMap.stamp(gradientKey(this.profile, light.kind), undefined, light.x - left, light.y - top, {
            scale: (lightRadius(light, kinds) * 2) / size,
            alpha: wash * Math.max(0, Math.min(1.2, light.intensity ?? 1)),
            blendMode: Phaser.BlendModes.ADD,
          });
        }
        if (!definition.coreGlow) continue;
        const ratio = this.profile.halo.mode === 'core' ? this.profile.halo.ratio : LIGHTING_CONFIG.coreGlowRatio;
        const radius = lightRadius(light, kinds) * ratio;
        this.glowMap.stamp(gradientKey(this.profile, light.kind), undefined, light.x - left, light.y - top, {
          scale: (radius * 2) / size,
          alpha: this.profile.halo.alpha * Math.max(0, Math.min(1.2, light.intensity ?? 1)),
          blendMode: Phaser.BlendModes.ADD,
        });
        glows += 1;
      }
    }
    this.lastStats = { lights: lights.length, glows };
  }

  destroy(): void {
    if (this.caps.webgl) this.scene.cameras.main.postFX?.clear();
    this.lightMap.destroy();
    this.glowMap?.destroy();
    for (const pair of this.maskPairs) {
      pair.multiply.destroy();
      pair.add.destroy();
    }
    this.spores?.destroy();
  }
}
