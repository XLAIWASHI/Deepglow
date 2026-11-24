import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { generateLayerOneMap } from '../src/systems/map/layerOneGenerator';
import { FIRST_LAYER_MAP_CONFIG, validateLayerOneMapConfig } from '../src/systems/map/mapConfig';

/**
 * 把配置 + 种子生成的第一层地图导成一张整体 SVG，方便肉眼验收洞穴形状。
 * 输出只落 temp/（.gitignore），不产生 PNG，也不进 public/assets：素材口径不受影响。
 *
 * 用法：npx tsx scripts/mapSheetSvg.ts --out temp/map-sheets --seed 4242 --seed 7 [--scale 6]
 */

const args = process.argv.slice(2);

function readFlag(name: string): string | null {
  const index = args.indexOf(`--${name}`);
  if (index < 0) return null;
  return args[index + 1] ?? null;
}

function readAll(name: string): string[] {
  const values: string[] = [];
  for (let index = 0; index < args.length; index += 1) {
    if (args[index] === `--${name}`) values.push(args[index + 1] ?? '');
  }
  return values.filter((value) => value !== '');
}

const outDir = resolve(readFlag('out') ?? 'temp/map-sheets');
const scale = Number(readFlag('scale') ?? '6');
const requestedSeeds = readAll('seed').map((value) => Number(value));
const seeds = requestedSeeds.length > 0 ? requestedSeeds : [FIRST_LAYER_MAP_CONFIG.defaultSeed];

const COLORS = {
  wall: '#241a12',
  floor: '#6b5541',
  deep: '#1d4f6b',
  shallow: '#3f7f96',
  supply: '#d8b74a',
  boss: '#c0453d',
  explore: '#7fd08a',
  object: '#e8dcc0',
  encounter: '#ff8ad4',
  resource: '#8ad4ff',
} as const;

const svgTile = Number.isFinite(scale) && scale > 0 ? scale : 6;
mkdirSync(outDir, { recursive: true });
validateLayerOneMapConfig(FIRST_LAYER_MAP_CONFIG);

for (const seed of seeds) {
  const result = generateLayerOneMap(FIRST_LAYER_MAP_CONFIG, seed);
  const width = result.level.width_tiles * svgTile;
  const height = result.level.height_tiles * svgTile;
  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    `<rect width="${width}" height="${height}" fill="${COLORS.wall}"/>`,
  ];

  for (let y = 0; y < result.level.rows.length; y += 1) {
    const row = result.level.rows[y] ?? '';
    let runStart = -1;
    let runChar = '';
    const flush = (endX: number) => {
      if (runStart < 0) return;
      const color =
        runChar === '~' ? COLORS.deep : runChar === '=' ? COLORS.shallow : runChar === '.' ? COLORS.floor : null;
      if (color) {
        parts.push(
          `<rect x="${runStart * svgTile}" y="${y * svgTile}" width="${(endX - runStart) * svgTile}" height="${svgTile}" fill="${color}"/>`,
        );
      }
      runStart = -1;
      runChar = '';
    };
    for (let x = 0; x < row.length; x += 1) {
      const char = row[x] ?? '#';
      if (char === runChar) continue;
      flush(x);
      runChar = char;
      runStart = x;
    }
    flush(row.length);
  }

  for (const region of result.regions) {
    const color =
      region.kind === 'supply' ? COLORS.supply : region.kind === 'boss' ? COLORS.boss : COLORS.explore;
    parts.push(
      `<rect x="${region.rect.xTiles * svgTile}" y="${region.rect.yTiles * svgTile}" width="${region.rect.widthTiles * svgTile}" height="${region.rect.heightTiles * svgTile}" fill="none" stroke="${color}" stroke-width="1.5" stroke-dasharray="6 4"/>`,
    );
    parts.push(
      `<text x="${(region.rect.xTiles + 1) * svgTile}" y="${(region.rect.yTiles + 3) * svgTile}" font-size="${svgTile * 2}" fill="${color}" font-family="monospace">${region.id}</text>`,
    );
  }

  const dot = (xTiles: number, yTiles: number, color: string, radius: number) =>
    parts.push(
      `<circle cx="${(xTiles + 0.5) * svgTile}" cy="${(yTiles + 0.5) * svgTile}" r="${radius}" fill="${color}"/>`,
    );
  for (const cave of result.caves) {
    dot(cave.center.xTiles, cave.center.yTiles, '#ffffff55', svgTile * 0.6);
  }
  dot(result.spawn.xTiles, result.spawn.yTiles, COLORS.supply, svgTile * 1.4);
  dot(result.bossGate.xTiles, result.bossGate.yTiles, COLORS.boss, svgTile * 1.4);
  for (const terminal of result.terminals) dot(terminal.xTiles, terminal.yTiles, COLORS.explore, svgTile * 1.2);
  for (const point of result.resourcePoints) dot(point.xTiles, point.yTiles, COLORS.resource, svgTile);
  for (const encounter of result.encounters) dot(encounter.x_tiles, encounter.y_tiles, COLORS.encounter, svgTile);
  for (const placement of result.level.object_placements) {
    dot(placement.x_tiles, placement.y_tiles, COLORS.object, svgTile * 0.8);
  }

  parts.push('</svg>');
  const file = resolve(outDir, `seed-${seed}.svg`);
  writeFileSync(file, `${parts.join('\n')}\n`, 'utf8');

  const classes = { large: 0, medium: 0, small: 0, rift: 0 } as Record<string, number>;
  for (const cave of result.caves) classes[cave.sizeClass] = (classes[cave.sizeClass] ?? 0) + 1;
  const areas = result.caves.map((cave) => cave.areaTiles).sort((a, b) => a - b);
  console.log(
    `seed ${seed} → ${file}\n` +
      `  attempts ${result.attempts} fallback ${result.usedFallback} failures [${result.failures.join(', ')}]\n` +
      `  caves ${result.caves.length} (large ${classes.large} medium ${classes.medium} small ${classes.small} rift ${classes.rift})` +
      ` area min ${areas[0] ?? 0} median ${areas[Math.floor((areas.length - 1) / 2)] ?? 0} max ${areas[areas.length - 1] ?? 0}\n` +
      `  floor ${result.counts.floorTiles} deep ${result.counts.deepWaterTiles} shallow ${result.counts.shallowWaterTiles}` +
      ` wall ${result.counts.wallTiles} reachable ${result.reachableTiles}/${result.counts.walkableTiles}` +
      ` (${((result.reachableTiles / Math.max(1, result.counts.walkableTiles)) * 100).toFixed(1)}%)`,
  );
}
