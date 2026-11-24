import type Phaser from 'phaser';
import type { AssetSource } from './texturePlan';

export interface AnimationPlan {
  key: string;
  textureKey: string;
  animationId: string;
  frames: readonly number[];
  frameRate: number;
  repeat: number;
}

export function animationKeyFor(assetId: string, animationId: string): string {
  return `${assetId}:${animationId}`;
}

/** 只收集 spritesheet 上声明的动画；帧索引原样保留，不改写素材数据。 */
export function collectAnimationPlans(
  sources: readonly AssetSource[],
): AnimationPlan[] {
  const plans: AnimationPlan[] = [];
  const seen = new Set<string>();
  for (const source of sources) {
    for (const entry of source.entries) {
      if (entry.kind !== 'spritesheet') continue;
      if (!entry.animations) continue;
      for (const animation of entry.animations) {
        const key = animationKeyFor(entry.id, animation.id);
        if (seen.has(key)) throw new Error(`动画键重复：${key}`);
        seen.add(key);
        plans.push({
          key,
          textureKey: entry.id,
          animationId: animation.id,
          frames: [...animation.frames],
          frameRate: animation.frame_rate,
          repeat: animation.repeat,
        });
      }
    }
  }
  return plans;
}

/** 返回本次新建的动画数量；已存在的键不重复创建。 */
export function registerAnimations(
  scene: Phaser.Scene,
  plans: readonly AnimationPlan[],
): number {
  let created = 0;
  for (const plan of plans) {
    if (scene.anims.exists(plan.key)) continue;
    scene.anims.create({
      key: plan.key,
      frames: plan.frames.map((frame) => ({ key: plan.textureKey, frame })),
      frameRate: plan.frameRate,
      repeat: plan.repeat,
    });
    created += 1;
  }
  return created;
}
