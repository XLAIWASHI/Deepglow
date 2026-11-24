import type { Anchor, ConfigFile, DesignProvenance, FrameSize } from './common';

export type AssetKind = 'image' | 'spritesheet' | 'audio' | 'font';

export interface AnimationDef {
  id: string;
  frames: number[];
  frame_rate: number;
  /** -1 表示无限循环。 */
  repeat: number;
}

export interface SheetDef {
  frame_count: number;
  margin_px: number;
  spacing_px: number;
}

interface AssetEntryBase extends DesignProvenance {
  id: string;
}

interface AnchoredAssetBase extends AssetEntryBase {
  anchor: Anchor;
  frame_size: FrameSize;
}

export interface ImageAssetEntry extends AnchoredAssetBase {
  kind: 'image';
  path: string;
}

export interface SpriteSheetAssetEntry extends AnchoredAssetBase {
  kind: 'spritesheet';
  path: string;
  sheet: SheetDef;
  animations: AnimationDef[];
}

export interface AudioAssetEntry extends AssetEntryBase {
  kind: 'audio';
  paths: string[];
}

export interface FontAssetEntry extends AssetEntryBase {
  kind: 'font';
  path: string;
  family: string;
}

export type AssetEntry =
  | ImageAssetEntry
  | SpriteSheetAssetEntry
  | AudioAssetEntry
  | FontAssetEntry;

export type AssetFile = ConfigFile<AssetEntry>;

export type AssetsFileName =
  | 'player'
  | 'enemies'
  | 'bosses'
  | 'items'
  | 'objects'
  | 'terrain'
  | 'effects'
  | 'audio'
  | 'fonts'
  | 'backgrounds'
  | 'ui';
