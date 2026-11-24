#!/usr/bin/env tsx
/**
 * 将素材交付 v1 的 JSON 格式转换为游戏引擎使用的 assets JSON 格式。
 * 
 * 交付格式特点：
 * - schema_version: "delivery.v1"
 * - assets 数组（不是 entries）
 * - asset_id（不是 id）
 * - frame_size: [width, height] 数组
 * - anchor: [x, y] 数组
 * - sheet.margin/spacing（不是 margin_px/spacing_px）
 * - animations 是对象（不是数组）
 * 
 * 目标格式特点：
 * - schema_version: 2
 * - entries 数组
 * - id
 * - frame_size: {width, height}
 * - anchor: {x, y}
 * - sheet.margin_px/spacing_px
 * - animations 是数组
 */

import { readFileSync, writeFileSync, readdirSync } from 'fs';
import { join } from 'path';

interface DeliveryAsset {
  asset_id: string;
  path: string;
  frame_size: [number, number];
  anchor: [number, number];
  sheet?: {
    columns?: number;
    rows?: number;
    frame_count: number;
    margin: number;
    spacing: number;
  };
  animations?: Record<string, {
    frames: number[];
    frame_rate: number;
    repeat: number;
  }>;
  collision?: {
    size: [number, number];
    center_offset_from_anchor: [number, number];
  };
  status?: string;
  production_method?: string;
  draft?: boolean;
}

interface DeliveryFile {
  schema_version: string;
  assets: DeliveryAsset[];
}

interface GameAsset {
  id: string;
  kind: 'image' | 'spritesheet' | 'audio';
  path?: string;
  paths?: string[];
  frame_size?: { width: number; height: number };
  anchor?: { x: number; y: number };
  sheet?: {
    frame_count: number;
    margin_px: number;
    spacing_px: number;
  };
  animations?: Array<{
    id: string;
    frames: number[];
    frame_rate: number;
    repeat: number;
  }>;
  collision?: {
    size: { width: number; height: number };
    center_offset_from_anchor: { x: number; y: number };
  };
  certainty?: string;
  notes?: string;
  tbd_refs?: string[];
}

interface GameFile {
  schema_version: number;
  entries: GameAsset[];
}

/** 交付包 id → 游戏侧 id：设计数据引用的是语义 id，交付文件名不保证同名。 */
const ID_RENAMES: Record<string, Record<string, string>> = {
  'terrain.json': {
    terrain_cave_water: 'terrain_cave_deep_water',
    terrain_shallow_water: 'terrain_cave_shallow_water',
  },
};

/** objects 分组统一加 `object_` 前缀（交付包只有 object_spring 已经带）；状态变体表不加。 */
function renameObject(id: string): string {
  if (id.endsWith('_states')) return id;
  return id.startsWith('object_') ? id : `object_${id}`;
}

/**
 * Boss 桃金史莱姆在交付包里只是 drafts/ 视觉草案，不是运行素材，因此这里按其它史莱姆的
 * 表规格占位登记，path 指向尚未交付的文件；缺素材由 validate:data 记 warning，
 * 运行期回退内存占位纹理（见实现差异清单 D36）。
 */
const PENDING_BOSS_ENTRY = 'enemy_peach_slime';

function convertAsset(asset: DeliveryAsset, fileName: string): GameAsset {
  const isAudio = asset.path.includes('/audio/');
  const isSpritesheet = !!asset.sheet;

  let id = ID_RENAMES[fileName]?.[asset.asset_id] ?? asset.asset_id;
  if (fileName === 'objects.json') id = renameObject(id);

  const result: GameAsset = {
    id,
    kind: isAudio ? 'audio' : isSpritesheet ? 'spritesheet' : 'image',
    path: asset.path,
  };

  if (isAudio) {
    // 音频走 paths 数组（一条素材可有多个候选文件），不带 frame_size/anchor。
    result.paths = [asset.path];
    delete result.path;
    return finish(result);
  }

  if (asset.frame_size) {
    result.frame_size = {
      width: asset.frame_size[0],
      height: asset.frame_size[1],
    };
  }

  if (asset.anchor) {
    result.anchor = {
      x: asset.anchor[0],
      y: asset.anchor[1],
    };
  }

  if (asset.sheet) {
    result.sheet = {
      frame_count: asset.sheet.frame_count,
      margin_px: asset.sheet.margin,
      spacing_px: asset.sheet.spacing,
    };
  }

  if (asset.animations) {
    result.animations = Object.entries(asset.animations).map(([animId, anim]) => ({
      id: animId,
      frames: anim.frames,
      frame_rate: anim.frame_rate,
      repeat: anim.repeat,
    }));
  }

  // 碰撞体形状的唯一来源是 gameplay 定义（schema 不允许 assets spritesheet 再带 collision）。
  if (asset.collision && !isSpritesheet) {
    result.collision = {
      size: {
        width: asset.collision.size[0],
        height: asset.collision.size[1],
      },
      center_offset_from_anchor: {
        x: asset.collision.center_offset_from_anchor[0],
        y: asset.collision.center_offset_from_anchor[1],
      },
    };
  }

  return finish(result);
}

/** 交付包不带溯源字段，这里统一补 confirmed/空引用，保证 validate:data 的必填项成立。 */
function finish(result: GameAsset): GameAsset {
  result.certainty = 'confirmed';
  result.notes = '';
  result.tbd_refs = [];
  return result;
}

function convertFile(delivery: DeliveryFile, fileName: string): GameFile {
  const entries = delivery.assets.map((asset) => convertAsset(asset, fileName));
  if (fileName === 'enemies.json') entries.push(pendingBossSlime(entries));
  return { schema_version: 2, entries };
}

/** 桃金史莱姆：按 green_slime 的表规格登记待交付条目，动画名沿用，path 指向尚未交付的文件。 */
function pendingBossSlime(entries: GameAsset[]): GameAsset {
  const base = entries.find((entry) => entry.id === 'enemy_green_slime');
  if (!base) throw new Error('交付包缺少 enemy_green_slime，无法推导桃金史莱姆表规格');
  const clone: GameAsset = {
    ...base,
    id: PENDING_BOSS_ENTRY,
    path: 'assets/enemies/cave/enemy_peach_slime.png',
    notes: '桃金史莱姆交付包仅有 drafts/ 视觉草案，运行素材未交付（D36）',
  };
  return clone;
}

// Map delivery file names to game file names
const FILE_NAME_MAP: Record<string, string> = {
  'characters.json': 'player.json',
  'boss.json': 'bosses.json',
  'backgrounds.json': 'backgrounds.json',
  'ui.json': 'ui.json',
};

function main() {
  const deliveryDir = join(process.cwd(), '素材交付_v1/src/data/assets');
  const gameDir = join(process.cwd(), 'src/data/assets');

  const deliveryFiles = readdirSync(deliveryDir).filter(f => f.endsWith('.json'));

  console.log(`Found ${deliveryFiles.length} delivery files`);

  for (const deliveryFile of deliveryFiles) {
    const deliveryPath = join(deliveryDir, deliveryFile);
    const gameFileName = FILE_NAME_MAP[deliveryFile] || deliveryFile;
    const gamePath = join(gameDir, gameFileName);

    console.log(`Converting ${deliveryFile} -> ${gameFileName}`);

    const deliveryContent = readFileSync(deliveryPath, 'utf-8');
    const delivery: DeliveryFile = JSON.parse(deliveryContent);

    const game: GameFile = convertFile(delivery, deliveryFile);

    writeFileSync(gamePath, JSON.stringify(game, null, 2) + '\n', 'utf-8');
    console.log(`  ${game.entries.length} entries`);
  }

  console.log('Done!');
}

main();
