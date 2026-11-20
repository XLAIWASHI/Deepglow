import { describe, expect, it } from 'vitest';
import { normalizeMoveVector } from '../src/systems/input/InputMap';

const DIAGONAL = Math.SQRT1_2;

describe('normalizeMoveVector', () => {
  it('无输入返回零向量', () => {
    expect(normalizeMoveVector(false, false, false, false)).toEqual({ x: 0, y: 0 });
  });

  it('四向输入为单位向量', () => {
    expect(normalizeMoveVector(true, false, false, false)).toEqual({ x: -1, y: 0 });
    expect(normalizeMoveVector(false, true, false, false)).toEqual({ x: 1, y: 0 });
    expect(normalizeMoveVector(false, false, true, false)).toEqual({ x: 0, y: -1 });
    expect(normalizeMoveVector(false, false, false, true)).toEqual({ x: 0, y: 1 });
  });

  it('反向同时按下互相抵消', () => {
    expect(normalizeMoveVector(true, true, false, false)).toEqual({ x: 0, y: 0 });
    expect(normalizeMoveVector(false, false, true, true)).toEqual({ x: 0, y: 0 });
    expect(normalizeMoveVector(true, true, true, true)).toEqual({ x: 0, y: 0 });
  });

  it('斜向归一化，模长与正向一致', () => {
    const diagonals = [
      normalizeMoveVector(true, false, true, false),
      normalizeMoveVector(false, true, true, false),
      normalizeMoveVector(true, false, false, true),
      normalizeMoveVector(false, true, false, true),
    ];
    for (const vector of diagonals) {
      expect(Math.abs(vector.x)).toBeCloseTo(DIAGONAL, 12);
      expect(Math.abs(vector.y)).toBeCloseTo(DIAGONAL, 12);
      expect(Math.hypot(vector.x, vector.y)).toBeCloseTo(1, 12);
    }
    expect(diagonals[0]).toEqual({ x: -DIAGONAL, y: -DIAGONAL });
    expect(diagonals[3]).toEqual({ x: DIAGONAL, y: DIAGONAL });
  });
});
