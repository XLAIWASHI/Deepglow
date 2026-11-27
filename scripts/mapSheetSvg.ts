import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { generateLayerOneMap } from '../src/systems/map/layerOneGenerator';
import { FIRST_LAYER_MAP_CONFIG, validateLayerOneMapConfig } from '../src/systems/map/mapConfig';
import { biomeSurfaceAt } from '../src/systems/map/biomeSurface';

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
  rock: '#6b5541',
  // I29：正式图不再生成沙滩地表；这里不再给 sand 配色，出现即按普通地面画（并在统计行里报出数量）。
  moss: '#527848',
  grass: '#78a94e',
  deep: '#1d4f6b',
  shallow: '#3f7f96',
  supply: '#d8b74a',
  boss: '#c0453d',
  explore: '#7fd08a',
  route: '#b9a4e6',
  object: '#e8dcc0',
  encounter: '#ff8ad4',
  resource: '#8ad4ff',
  exit: '#ffe066',
  peach: '#ffc35a',
  prop: '#c48bff',
  spine: '#f2a65e',
  branch: '#5ecf7f',
  branchTip: '#ff5e5e',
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
      const surface = biomeSurfaceAt(result.surface, runStart, y);
      const color =
        runChar === '~' ? COLORS.deep : runChar === '=' ? COLORS.shallow :
        runChar === '.'
          ? COLORS[surface === 'rock' || surface === 'moss' || surface === 'grass' ? surface : 'floor']
          : null;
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

  for (const node of result.nodes) {
    const color =
      node.role === 'supply'
        ? COLORS.supply
        : node.role === 'boss'
          ? COLORS.boss
          : node.role === 'hub'
            ? COLORS.explore
            : COLORS.route;
    parts.push(
      `<rect x="${node.bounds.xTiles * svgTile}" y="${node.bounds.yTiles * svgTile}" width="${node.bounds.widthTiles * svgTile}" height="${node.bounds.heightTiles * svgTile}" fill="none" stroke="${color}" stroke-width="1.5" stroke-dasharray="6 4"/>`,
    );
    parts.push(
      `<text x="${(node.bounds.xTiles + 1) * svgTile}" y="${(node.bounds.yTiles + 3) * svgTile}" font-size="${svgTile * 2}" fill="${color}" font-family="monospace">${node.id}</text>`,
    );
  }

  // 通路拓扑：主干实线、环路虚线，肉眼一眼能看出「每局连法不同」而不是「同一张图挪了几格」。
  const nodeById = new Map(result.nodes.map((node) => [node.id, node] as const));
  for (const edge of result.routes) {
    const from = nodeById.get(edge.fromId);
    const to = nodeById.get(edge.toId);
    if (!from || !to) continue;
    const dash = edge.kind === 'loop' ? ' stroke-dasharray="10 8"' : '';
    parts.push(
      `<line x1="${(from.center.xTiles + 0.5) * svgTile}" y1="${(from.center.yTiles + 0.5) * svgTile}" x2="${(to.center.xTiles + 0.5) * svgTile}" y2="${(to.center.yTiles + 0.5) * svgTile}" stroke="${COLORS.route}" stroke-width="1"${dash} opacity="0.55"/>`,
    );
  }

  // Step C 的真实通道骨架：逐格折线，一眼能看出通道是弯曲变宽的，而不是节点之间的直线连线。
  for (const spine of result.trunkSpines) {
    const path = spine.points
      .map((point, index) => `${index === 0 ? 'M' : 'L'}${((point.xTiles + 0.5) * svgTile).toFixed(1)} ${((point.yTiles + 0.5) * svgTile).toFixed(1)}`)
      .join(' ');
    parts.push(
      `<path d="${path}" fill="none" stroke="${COLORS.spine}" stroke-width="2" stroke-linejoin="round" opacity="0.9"/>`,
    );
  }

  // Step D 的支路骨架：绿色细线，末端红点标记 tip 位置。
  for (const branch of result.branches) {
    const path = branch.spine.points
      .map((point, index) => `${index === 0 ? 'M' : 'L'}${((point.xTiles + 0.5) * svgTile).toFixed(1)} ${((point.yTiles + 0.5) * svgTile).toFixed(1)}`)
      .join(' ');
    parts.push(
      `<path d="${path}" fill="none" stroke="${COLORS.branch}" stroke-width="1.5" stroke-linejoin="round" opacity="0.7"/>`,
    );
    parts.push(
      `<circle cx="${(branch.tip.xTiles + 0.5) * svgTile}" cy="${(branch.tip.yTiles + 0.5) * svgTile}" r="${svgTile * 0.8}" fill="${COLORS.branchTip}"/>`,
    );
  }

  // Step E 水系：主湖边界框用蓝色虚线，水道用蓝色实线，桥用黄色点，结冰点用青色点。
  if (result.hydrology.mainLake) {
    const lake = result.hydrology.mainLake;
    parts.push(
      `<rect x="${lake.xTiles * svgTile}" y="${lake.yTiles * svgTile}" width="${lake.widthTiles * svgTile}" height="${lake.heightTiles * svgTile}" fill="none" stroke="#4a9eff" stroke-width="2" stroke-dasharray="8 4" opacity="0.8"/>`,
    );
  }
  for (const waterway of result.hydrology.waterways) {
    const path = waterway.spine
      .map((point, index) => `${index === 0 ? 'M' : 'L'}${((point.xTiles + 0.5) * svgTile).toFixed(1)} ${((point.yTiles + 0.5) * svgTile).toFixed(1)}`)
      .join(' ');
    parts.push(
      `<path d="${path}" fill="none" stroke="#4a9eff" stroke-width="2" stroke-linejoin="round" opacity="0.6"/>`,
    );
  }
  for (const bridge of result.hydrology.bridges) {
    parts.push(
      `<rect x="${bridge.xTiles * svgTile}" y="${bridge.yTiles * svgTile}" width="${svgTile}" height="${svgTile}" fill="#ffd700" opacity="0.9"/>`,
    );
  }
  for (const icePoint of result.hydrology.icePoints) {
    parts.push(
      `<circle cx="${(icePoint.xTiles + 0.5) * svgTile}" cy="${(icePoint.yTiles + 0.5) * svgTile}" r="${svgTile * 0.6}" fill="#00ffff" opacity="0.9"/>`,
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
  dot(result.bossSpawn.xTiles, result.bossSpawn.yTiles, COLORS.boss, svgTile * 2);
  // I10：Boss 死后出口（Boss 腔内安全格）；I24：桃金（支路末端）；I28：交互物。
  dot(result.exit.xTiles, result.exit.yTiles, COLORS.exit, svgTile * 1.4);
  if (result.specialEncounter) {
    dot(result.specialEncounter.x_tiles, result.specialEncounter.y_tiles, COLORS.peach, svgTile * 1.6);
  }
  for (const prop of result.props) dot(prop.point.xTiles, prop.point.yTiles, COLORS.prop, svgTile);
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
  const trunkEdges = result.routes.filter((edge) => edge.kind === 'trunk').length;
  const loopEdges = result.routes.length - trunkEdges;
  console.log(
    `seed ${seed} → ${file}\n` +
      `  attempts ${result.attempts} fallback ${result.usedFallback} failures [${result.failures.join(', ')}]\n` +
      `  nodes ${result.nodes.length} (hub ${countRole(result, 'hub')} minor ${countRole(result, 'minor')}) routes trunk ${trunkEdges} loop ${loopEdges}\n` +
      `  caves ${result.caves.length} (large ${classes.large} medium ${classes.medium} small ${classes.small} rift ${classes.rift})` +
      ` area min ${areas[0] ?? 0} median ${areas[Math.floor((areas.length - 1) / 2)] ?? 0} max ${areas[areas.length - 1] ?? 0}\n` +
      `  floor ${result.counts.floorTiles} deep ${result.counts.deepWaterTiles} shallow ${result.counts.shallowWaterTiles}` +
      ` wall ${result.counts.wallTiles} walkable ${(result.walkableRatio * 100).toFixed(1)}%` +
      ` reachable ${result.reachableTiles}/${result.counts.walkableTiles}` +
      ` (${((result.reachableTiles / Math.max(1, result.counts.walkableTiles)) * 100).toFixed(1)}%)` +
      ` encounters ${result.encounters.length} decor ${result.level.object_placements.length} resource ${result.resourcePoints.length}\n` +
      `  branches ${result.branches.length} tips ${result.branchTips.length} tipContents ${result.tipContents.length}\n` +
      `  exit (${result.exit.xTiles},${result.exit.yTiles}) boss (${result.bossSpawn.xTiles},${result.bossSpawn.yTiles})` +
      ` peach ${result.specialEncounter ? `(${result.specialEncounter.x_tiles},${result.specialEncounter.y_tiles}) ${result.specialEncounter.placement}` : 'none'}` +
      ` props ${result.props.map((prop) => prop.objectId).join('/')}\n` +
      `  hydrology: lakes ${result.hydrology.lakes.length} water ${(result.hydrology.waterRatio * 100).toFixed(1)}%` +
      ` waterways ${result.hydrology.waterways.length} bridges ${result.hydrology.bridges.length} icePoints ${result.hydrology.icePoints.length}\n` +
      `  ecology: moss ${result.surface.counts.moss} sand(应为0) ${result.surface.counts.sand}` +
      ` grass ${result.surface.counts.grass} themes ${result.themes.regions.length} clusters ${result.surface.decorClusters.length}`,
  );
}

function countRole(result: { readonly nodes: readonly { readonly role: string }[] }, role: string): number {
  return result.nodes.filter((node) => node.role === role).length;
}
