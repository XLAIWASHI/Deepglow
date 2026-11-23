/** DEV 或精确 `?debug=1`：验收钩子与 D23 沙盒补给只在这两种环境生效。 */
export function isDebugEnabled(): boolean {
  if (import.meta.env.DEV) return true;
  return new URLSearchParams(window.location.search).get('debug') === '1';
}