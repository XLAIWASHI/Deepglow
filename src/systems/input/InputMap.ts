import type Phaser from 'phaser';

export interface MoveVector {
  x: number;
  y: number;
}

interface WasdKeys {
  left: { isDown: boolean };
  right: { isDown: boolean };
  up: { isDown: boolean };
  down: { isDown: boolean };
}

const DIAGONAL_SCALE = Math.SQRT1_2;

/** 反向输入抵消；斜向归一化为单位向量，保证斜向速度不高于正向。 */
export function normalizeMoveVector(
  left: boolean,
  right: boolean,
  up: boolean,
  down: boolean,
): MoveVector {
  const x = Number(right) - Number(left);
  const y = Number(down) - Number(up);
  if (x === 0 && y === 0) return { x: 0, y: 0 };
  if (x !== 0 && y !== 0) {
    return { x: x * DIAGONAL_SCALE, y: y * DIAGONAL_SCALE };
  }
  return { x, y };
}

/** 只读 WASD 持续按下状态；不在这里处理数值或动画。 */
export class InputMap {
  private readonly keys: WasdKeys;

  constructor(scene: Phaser.Scene) {
    const keyboard = scene.input.keyboard;
    if (!keyboard) throw new Error('键盘输入未启用');
    this.keys = keyboard.addKeys({
      left: 'A',
      right: 'D',
      up: 'W',
      down: 'S',
    }) as WasdKeys;
  }

  read(): MoveVector {
    return normalizeMoveVector(
      this.keys.left.isDown,
      this.keys.right.isDown,
      this.keys.up.isDown,
      this.keys.down.isDown,
    );
  }
}
