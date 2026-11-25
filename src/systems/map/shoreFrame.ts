export const SHORE_DIRECTION_BITS = {
  n: 1,
  e: 2,
  s: 4,
  w: 8,
  ne: 16,
  se: 32,
  sw: 64,
  nw: 128,
} as const;

export type ShoreDirection = keyof typeof SHORE_DIRECTION_BITS;

export const SHORE_FRAME_DIRECTIONS: readonly ShoreDirection[] = [
  'nw', 'n', 'ne', 'w', 'e', 'sw', 's', 'se',
];

const FRAME_CONTOURS: readonly (readonly ShoreDirection[])[] = [
  ['n', 'nw', 'w'],
  ['n', 'ne', 'nw'],
  ['n', 'ne', 'e'],
  ['w', 'nw', 'sw'],
  [],
  ['e', 'ne', 'se'],
  ['s', 'sw', 'w'],
  ['s', 'se', 'sw'],
  ['s', 'se', 'e'],
];

function directionMask(directions: readonly ShoreDirection[]): number {
  return directions.reduce((mask, direction) => mask | SHORE_DIRECTION_BITS[direction], 0);
}

const CONTOUR_MASKS = FRAME_CONTOURS.map(directionMask);

export function shoreMaskFor(neighbours: Partial<Record<ShoreDirection, boolean>>): number {
  let mask = 0;
  for (const direction of SHORE_FRAME_DIRECTIONS) {
    if (neighbours[direction] === true) {
      mask |= SHORE_DIRECTION_BITS[direction];
    }
  }
  return mask;
}

export function shoreFrameForMask(waterMask: number): number {
  const mask = waterMask & 0xff;
  if (mask === 0) return 4;
  let bestFrame = 4;
  let bestScore = 0;
  for (let frame = 0; frame < CONTOUR_MASKS.length; frame += 1) {
    const contour = CONTOUR_MASKS[frame] ?? 0;
    if (contour === 0) continue;
    const cardinals = contour & 0x0f;
    if ((cardinals & mask) !== cardinals) continue;
    let covered = 0;
    for (const direction of FRAME_CONTOURS[frame] ?? []) {
      if ((mask & SHORE_DIRECTION_BITS[direction]) !== 0) covered += 1;
    }
    if (covered > bestScore) {
      bestScore = covered;
      bestFrame = frame;
    }
  }
  return bestFrame;
}
