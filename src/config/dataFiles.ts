export const ASSETS_FILE_NAMES = [
  'player',
  'enemies',
  'bosses',
  'items',
  'objects',
  'terrain',
  'effects',
  'audio',
  'fonts',
  'backgrounds',
  'ui',
] as const;

export const GAMEPLAY_FILE_NAMES = [
  'player',
  'items',
  'weapons',
  'enemies',
  'bosses',
  'objects',
  'terrain',
  'forms',
  'rewards',
] as const;

export const INTERACTION_FILE_NAMES = ['attributes', 'states', 'rules', 'globals'] as const;

export const LEVEL_FILE_NAMES = ['cave', 'ocean', 'map_config'] as const;

export type AssetsFileName = (typeof ASSETS_FILE_NAMES)[number];
export type GameplayFileName = (typeof GAMEPLAY_FILE_NAMES)[number];
export type InteractionFileName = (typeof INTERACTION_FILE_NAMES)[number];
export type LevelFileName = (typeof LEVEL_FILE_NAMES)[number];

export interface DataFileManifest {
  group: 'assets' | 'gameplay' | 'interaction' | 'levels';
  name: string;
  relativePath: string;
}

function manifest(
  group: 'assets' | 'gameplay' | 'interaction' | 'levels',
  names: readonly string[],
): DataFileManifest[] {
  return names.map((name) => ({
    group,
    name,
    relativePath: `src/data/${group}/${name}.json`,
  }));
}

export const DATA_FILE_MANIFEST: readonly DataFileManifest[] = [
  ...manifest('assets', ASSETS_FILE_NAMES),
  ...manifest('gameplay', GAMEPLAY_FILE_NAMES),
  ...manifest('interaction', INTERACTION_FILE_NAMES),
  ...manifest('levels', LEVEL_FILE_NAMES),
];
