/**
 * 1.2 第 6 步：地形外观版本。默认瓦片 v2（用户 2026-11-27 21:31 批准）；`?tiles=v1` 回退 1.1 地形选帧与光影参数，
 * 用于对照截图和用户确认前的保底（用户确认后再删 v1 路径）。纯逻辑，不依赖 Phaser。
 */
export type TilesMode = 'v1' | 'v2';

export function tilesModeOf(search: string): TilesMode {
  const value = new URLSearchParams(search).get('tiles');
  return value !== null && value.trim().toLowerCase() === 'v1' ? 'v1' : 'v2';
}
