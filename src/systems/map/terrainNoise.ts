import type { TerrainNoiseConfig } from './mapConfig';

function hash2(x: number, y: number, seed: number): number {
  let value = seed ^ Math.imul(x, 0x45d9f3b) ^ Math.imul(y, 0x119de1f3);
  value = Math.imul(value ^ (value >>> 16), 0x45d9f3b);
  value = Math.imul(value ^ (value >>> 16), 0x45d9f3b);
  return ((value ^ (value >>> 16)) >>> 0) / 4294967295;
}

function smoothstep(value: number): number {
  return value * value * (3 - 2 * value);
}

function valueNoise(x: number, y: number, seed: number): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const tx = smoothstep(x - x0);
  const ty = smoothstep(y - y0);
  const top = hash2(x0, y0, seed) * (1 - tx) + hash2(x0 + 1, y0, seed) * tx;
  const bottom = hash2(x0, y0 + 1, seed) * (1 - tx) + hash2(x0 + 1, y0 + 1, seed) * tx;
  return top * (1 - ty) + bottom * ty;
}

/** 稳定的二维分形值噪声，输出归一化到 0..1，不读取 Math.random。 */
export function sampleFbm(
  xTiles: number,
  yTiles: number,
  scale: number,
  seed: number,
  octaves: number,
  persistence: number,
): number {
  let amplitude = 1;
  let amplitudeSum = 0;
  let total = 0;
  let frequency = Math.max(0.0001, scale);
  for (let octave = 0; octave < octaves; octave += 1) {
    total += valueNoise(xTiles * frequency, yTiles * frequency, seed + octave * 0x9e37) * amplitude;
    amplitudeSum += amplitude;
    amplitude *= persistence;
    frequency *= 2;
  }
  return amplitudeSum > 0 ? total / amplitudeSum : 0;
}

export function sampleTerrainNoise(
  xTiles: number,
  yTiles: number,
  scale: number,
  seed: number,
  config: TerrainNoiseConfig,
): number {
  return sampleFbm(xTiles, yTiles, scale, seed, config.octaves, config.persistence);
}
