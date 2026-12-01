import { describe, expect, it } from 'vitest';
import { EnemyNavigator } from '../src/systems/combat/enemyNavigation';
import type { WalkabilitySource } from '../src/systems/map/connectivity';

function gridWithWall(): WalkabilitySource {
  const walls = new Set(['2,1', '2,2', '2,3']);
  return {
    widthTiles: 5,
    heightTiles: 5,
    isWalkable: (x, y) => x >= 0 && y >= 0 && x < 5 && y < 5 && !walls.has(`${x},${y}`),
  };
}

const center = (x: number, y: number) => ({ x: (x + 0.5) * 16, y: (y + 0.5) * 16 });

describe('正式敌人导航缓存', () => {
  it('直线可见时直接返回玩家位置', () => {
    const navigator = new EnemyNavigator(gridWithWall());
    expect(navigator.update(0, center(0, 0), center(4, 0), 100)).toEqual({
      target: center(4, 0), direct: true, repathed: false, pathTileCount: 0,
    });
  });

  it('墙后目标沿 A* 绕行，缓存命中不重复寻路', () => {
    const navigator = new EnemyNavigator(gridWithWall(), { repathIntervalMs: 500 });
    const first = navigator.update(0, center(0, 2), center(4, 2), 100);
    expect(first.direct).toBe(false);
    expect(first.repathed).toBe(true);
    expect(first.pathTileCount).toBeGreaterThan(5);
    expect(first.target).not.toBeNull();

    const cached = navigator.update(100, first.target ?? center(0, 2), center(4, 2), 100);
    expect(cached.repathed).toBe(false);
    expect(cached.pathTileCount).toBe(first.pathTileCount);

    const refreshed = navigator.update(600, first.target ?? center(0, 2), center(4, 2), 100);
    expect(refreshed.repathed).toBe(true);
  });

  it('贴墙脚点落在墙格时仍按相邻地面寻路', () => {
    const navigator = new EnemyNavigator(gridWithWall());
    const result = navigator.update(0, { x: 40, y: 16 }, center(4, 2), 100);
    expect(result.direct).toBe(false);
    expect(result.repathed).toBe(true);
    expect(result.target).not.toBeNull();
    expect(result.pathTileCount).toBeGreaterThan(1);
  });

  it('I09：寻路失败结果在重算间隔内缓存，不逐帧重复搜索', () => {
    const corridor: WalkabilitySource = {
      widthTiles: 3,
      heightTiles: 1,
      isWalkable: (x, y) => y === 0 && (x === 0 || x === 2),
    };
    const navigator = new EnemyNavigator(corridor, { repathIntervalMs: 450 });
    const enemy = { x: 8, y: 8 };
    const player = { x: 40, y: 8 };
    expect(navigator.update(0, enemy, player, 100)).toMatchObject({ target: null, repathed: true });
    expect(navigator.update(16, enemy, player, 100)).toMatchObject({ target: null, repathed: false });
    expect(navigator.update(32, enemy, player, 100)).toMatchObject({ target: null, repathed: false });
    expect(navigator.update(460, enemy, player, 100)).toMatchObject({ target: null, repathed: true });
    navigator.reset();
    expect(navigator.update(470, enemy, player, 100).repathed).toBe(true);
  });

  it('离开索敌范围清空路径，不可达目标不输出路点', () => {
    const navigator = new EnemyNavigator(gridWithWall());
    expect(navigator.update(0, center(0, 2), center(4, 2), 10).target).toBeNull();
    const isolated = new EnemyNavigator({
      widthTiles: 5,
      heightTiles: 3,
      isWalkable: (x, y) => x === 0 && y === 1,
    });
    expect(isolated.update(1, center(0, 1), center(4, 1), 100).target).toBeNull();
  });
});
