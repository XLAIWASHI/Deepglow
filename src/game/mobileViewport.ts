import { isTouchMode } from '../systems/input/mobileInput';

/**
 * 移动端视口守卫：只允许横屏游玩。
 * 竖屏时用 DOM 覆盖层提示旋转，避免把 16:9 画布压成手机竖屏的小条；
 * PC 不安装任何覆盖层，键鼠布局与行为不变。
 */
export function installMobileViewportGuard(): () => void {
  if (!isTouchMode() || typeof document === 'undefined') return () => undefined;
  document.documentElement.classList.add('touch-mode');

  const guard = document.createElement('div');
  guard.id = 'rotate-guard';
  const phone = document.createElement('div');
  phone.className = 'rotate-phone';
  const title = document.createElement('p');
  title.className = 'rotate-title';
  title.textContent = '请横屏游玩';
  const hint = document.createElement('p');
  hint.className = 'rotate-hint';
  hint.textContent = '横屏后：左侧摇杆移动 · 右半屏点按/拖动瞄准，松手攻击';
  guard.append(phone, title, hint);
  document.body.append(guard);

  const update = (): void => {
    guard.hidden = window.innerWidth >= window.innerHeight;
  };
  update();
  window.addEventListener('resize', update);
  window.addEventListener('orientationchange', update);
  window.visualViewport?.addEventListener('resize', update);

  return () => {
    window.removeEventListener('resize', update);
    window.removeEventListener('orientationchange', update);
    window.visualViewport?.removeEventListener('resize', update);
    guard.remove();
    document.documentElement.classList.remove('touch-mode');
  };
}
