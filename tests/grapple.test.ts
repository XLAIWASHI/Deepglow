import { describe, expect, it } from 'vitest';
import {
  bodyExtentAlong,
  rayCircleEntry,
  resolveGrapple,
  type GrappleBodyBox,
  type GrappleCandidate,
  type GrappleQuery,
} from '../src/systems/interaction/grapple';
import { raycastWalls } from '../src/systems/map/lineOfSight';
import type { WalkabilitySource } from '../src/systems/map/connectivity';

const TILE = 16;
/** 玩家脚点为原点的碰撞体：宽 12、高 8，位于脚点上方。 */
const BODY: GrappleBodyBox = { left: -6, top: -8, width: 12, height: 8 };

function grid(rows: string[]): WalkabilitySource {
  return {
    widthTiles: rows[0]?.length ?? 0,
    heightTiles: rows.length,
    isWalkable: (x, y) => rows[y]?.[x] === '.',
  };
}

function queryFor(rows: string[], body: GrappleBodyBox = BODY): GrappleQuery {
  const source = grid(rows);
  const open = (x: number, y: number) => source.isWalkable(Math.floor(x / TILE), Math.floor(y / TILE));
  return {
    raycast: (start, direction, maxLength) => raycastWalls(source, start, direction, maxLength, TILE),
    isStandable: (foot) => {
      const left = foot.x + body.left;
      const top = foot.y + body.top;
      for (let y = Math.floor(top / TILE); y <= Math.floor((top + body.height - 0.001) / TILE); y += 1) {
        for (let x = Math.floor(left / TILE); x <= Math.floor((left + body.width - 0.001) / TILE); x += 1) {
          if (!source.isWalkable(x, y)) return false;
        }
      }
      return true;
    },
    isItemSpot: (point) => open(point.x, point.y),
  };
}

const ROOM = [
  '############',
  '#..........#',
  '#..........#',
  '#..........#',
  '############',
];
const PLAYER = { x: 24, y: 40 };
const RIGHT = { x: 1, y: 0 };

function overlapsWall(rows: string[], foot: { x: number; y: number }, body: GrappleBodyBox = BODY): boolean {
  return !queryFor(rows, body).isStandable(foot);
}

describe('I19 抓钩：沿射线先命中最近的道具或地形', () => {
  it('命中墙：把玩家拉到墙前、完整碰撞体可站的位置，不进墙', () => {
    const result = resolveGrapple(PLAYER, RIGHT, 300, [], BODY, queryFor(ROOM));
    expect(result.kind).toBe('terrain');
    if (result.kind !== 'terrain') return;
    expect(result.anchorId).toBeNull();
    expect(result.hitPoint.x).toBeCloseTo(11 * TILE, 6);
    expect(result.destination.x).toBeGreaterThan(PLAYER.x);
    expect(result.destination.x + BODY.left + BODY.width).toBeLessThanOrEqual(11 * TILE);
    expect(overlapsWall(ROOM, result.destination)).toBe(false);
  });

  it('命中道具：道具被拉到玩家身前，不与玩家重叠；墙前的道具先于墙被命中', () => {
    const ball: GrappleCandidate = { id: 'ball', x: 120, y: 40, radiusPx: 7, movable: true };
    const result = resolveGrapple(PLAYER, RIGHT, 300, [ball], BODY, queryFor(ROOM));
    expect(result.kind).toBe('item');
    if (result.kind !== 'item') return;
    expect(result.targetId).toBe('ball');
    const gap = Math.hypot(result.destination.x - PLAYER.x, result.destination.y - PLAYER.y);
    expect(gap).toBeGreaterThanOrEqual(BODY.width / 2 + ball.radiusPx);
    expect(result.destination.x).toBeLessThan(ball.x);
  });

  it('多个道具取射线上最近的一个；偏离射线的不算', () => {
    const near: GrappleCandidate = { id: 'near', x: 80, y: 40, radiusPx: 7, movable: true };
    const far: GrappleCandidate = { id: 'far', x: 140, y: 40, radiusPx: 7, movable: true };
    const off: GrappleCandidate = { id: 'off', x: 60, y: 60, radiusPx: 7, movable: true };
    const result = resolveGrapple(PLAYER, RIGHT, 300, [far, off, near], BODY, queryFor(ROOM));
    expect(result.kind === 'item' && result.targetId).toBe('near');
  });

  it('墙后的道具不可命中：射线在墙处截断，改为拉向墙', () => {
    const split = [
      '############',
      '#....#.....#',
      '#....#.....#',
      '#....#.....#',
      '############',
    ];
    const behind: GrappleCandidate = { id: 'behind', x: 120, y: 40, radiusPx: 7, movable: true };
    const result = resolveGrapple(PLAYER, RIGHT, 300, [behind], BODY, queryFor(split));
    expect(result.kind).toBe('terrain');
    if (result.kind !== 'terrain') return;
    expect(result.hitPoint.x).toBeCloseTo(5 * TILE, 6);
    expect(result.destination.x + BODY.left + BODY.width).toBeLessThanOrEqual(5 * TILE);
  });

  it('固定机关当作地形：玩家停在机关外缘前，不与之重叠', () => {
    const launcher: GrappleCandidate = { id: 'launcher', x: 120, y: 40, radiusPx: 7, movable: false };
    const result = resolveGrapple(PLAYER, RIGHT, 300, [launcher], BODY, queryFor(ROOM));
    expect(result.kind).toBe('terrain');
    if (result.kind !== 'terrain') return;
    expect(result.anchorId).toBe('launcher');
    expect(result.destination.x + BODY.left + BODY.width).toBeLessThanOrEqual(launcher.x - launcher.radiusPx);
  });

  it('射程内什么都没有：失败（不扣数由场景保证），指示线画到射程末端', () => {
    const result = resolveGrapple(PLAYER, RIGHT, 48, [], BODY, queryFor(ROOM));
    expect(result).toMatchObject({ kind: 'fail', reason: 'no_target' });
    expect(result.hitPoint.x).toBeCloseTo(PLAYER.x + 48, 6);
  });

  it('通道容不下碰撞体：没有安全落点即失败，不把玩家塞进墙里', () => {
    const tallBody: GrappleBodyBox = { left: -6, top: -20, width: 12, height: 20 };
    const corridor = [
      '############',
      '#..........#',
      '############',
    ];
    const result = resolveGrapple({ x: 24, y: 24 }, RIGHT, 300, [], tallBody, queryFor(corridor, tallBody));
    expect(result).toMatchObject({ kind: 'fail', reason: 'no_safe_spot' });
  });

  it('已经足够近：墙或道具就在身前时不拉动、不把道具反向拉远', () => {
    const atWall = resolveGrapple({ x: 168, y: 40 }, RIGHT, 300, [], BODY, queryFor(ROOM));
    expect(atWall).toMatchObject({ kind: 'fail', reason: 'already_near' });
    const close: GrappleCandidate = { id: 'close', x: PLAYER.x + 12, y: PLAYER.y, radiusPx: 7, movable: true };
    expect(resolveGrapple(PLAYER, RIGHT, 300, [close], BODY, queryFor(ROOM))).toMatchObject({
      kind: 'fail',
      reason: 'already_near',
    });
  });

  it('无效瞄准方向直接失败', () => {
    expect(resolveGrapple(PLAYER, { x: 0, y: 0 }, 300, [], BODY, queryFor(ROOM))).toMatchObject({
      kind: 'fail',
      reason: 'invalid_aim',
    });
  });
});

describe('I19 几何辅助', () => {
  it('射线进圆距离；背后、偏离与起点在圆内', () => {
    expect(rayCircleEntry({ x: 0, y: 0 }, RIGHT, { x: 10, y: 0 }, 3)).toBeCloseTo(7, 9);
    expect(rayCircleEntry({ x: 0, y: 0 }, RIGHT, { x: -10, y: 0 }, 3)).toBeNull();
    expect(rayCircleEntry({ x: 0, y: 0 }, RIGHT, { x: 10, y: 5 }, 3)).toBeNull();
    expect(rayCircleEntry({ x: 0, y: 0 }, RIGHT, { x: 1, y: 0 }, 3)).toBe(0);
  });

  it('碰撞体沿方向的伸出量', () => {
    expect(bodyExtentAlong(BODY, RIGHT)).toBe(6);
    expect(bodyExtentAlong(BODY, { x: 0, y: -1 })).toBe(8);
    expect(bodyExtentAlong(BODY, { x: 0, y: 1 })).toBe(0);
  });
});
