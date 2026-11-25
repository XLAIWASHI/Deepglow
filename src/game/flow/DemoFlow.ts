export type DemoMode = 'title' | 'tutorial' | 'layer_one' | 'settlement';

/** Demo 场景流程的纯状态机；场景装载、Boss 死亡与输入仍由调用方负责。 */
export class DemoFlow {
  mode: DemoMode = 'title';
  seed: number;

  constructor(seed?: number) {
    // 0 仅表示标题尚无活动种子；正式开始前调用方必须显式传种子。
    this.seed = seed ?? 0;
  }

  startTutorial(seed: number): void {
    if (this.mode !== 'title') return;
    this.mode = 'tutorial';
    this.seed = seed;
  }

  skipTutorial(): void {
    if (this.mode !== 'tutorial') return;
    this.mode = 'layer_one';
  }

  startLayerOne(seed: number): void {
    if (this.mode !== 'title' && this.mode !== 'tutorial') return;
    this.mode = 'layer_one';
    this.seed = seed;
  }

  completeTutorial(seed: number): void {
    if (this.mode !== 'tutorial') return;
    this.mode = 'layer_one';
    this.seed = seed;
  }

  restart(newSeed: number): void {
    if (this.mode !== 'tutorial' && this.mode !== 'layer_one') return;
    this.seed = newSeed;
  }

  /** 调用方必须已确认 Boss 死亡；本状态机不自行推断战斗结果。 */
  openSettlement(): void {
    if (this.mode !== 'layer_one') return;
    this.mode = 'settlement';
  }

  returnToTitle(): void {
    this.mode = 'title';
  }

  snapshot(): { mode: DemoMode; seed: number } {
    return { mode: this.mode, seed: this.seed };
  }
}
