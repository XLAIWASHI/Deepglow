/** DEV 或精确 `?debug=1`：验收钩子与 D23 沙盒补给只在这两种环境生效。 */
/**
 * I29：开发验收用的地图点位/节点标签只在显式 `?debug=1` 时绘制（设计 1.1 §9「不得进入正常发布游玩」）。
 * 与 isDebugEnabled 不同，DEV 服务器默认也不画，因此本地 dev 打开就是正常发布画面；验收钩子仍按 isDebugEnabled 暴露。
 */
export function debugOverlayRequested(search: string): boolean {
  return new URLSearchParams(search).get('debug') === '1';
}

export function isDebugOverlayEnabled(): boolean {
  return typeof window !== 'undefined' && debugOverlayRequested(window.location.search);
}

export function isDebugEnabled(): boolean {
  if (import.meta.env.DEV) return true;
  return new URLSearchParams(window.location.search).get('debug') === '1';
}