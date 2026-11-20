export const SCHEMA_VERSION = 2;

export type Certainty = 'confirmed' | 'suggested' | 'tbd';

export interface Anchor {
  x: number;
  y: number;
}

export interface FrameSize {
  width: number;
  height: number;
}

/**
 * 所有条目共享的设计溯源字段。certainty / tbd_refs / notes 是 ASSET_CONFIG_SCHEMA 的扩展，
 * 登记在 实现差异清单.md。
 */
export interface DesignProvenance {
  certainty: Certainty;
  tbd_refs: string[];
  notes: string;
}

export interface ConfigFile<TEntry> {
  schema_version: number;
  entries: TEntry[];
}

export type IssueLevel = 'error' | 'warning';

export interface ValidationIssue {
  level: IssueLevel;
  file: string;
  path: string;
  message: string;
}

export const SNAKE_CASE_PATTERN = /^[a-z0-9]+(_[a-z0-9]+)*$/;

/** P01–P20 来自 xlsx 待确认项；D 前缀是实现期临时占位。 */
export const TBD_REF_PATTERN = /^(P0[1-9]|P1[0-9]|P20|D\d{2,})$/;

export function isSnakeCase(value: string): boolean {
  return SNAKE_CASE_PATTERN.test(value);
}

export function isTbdRef(value: string): boolean {
  return TBD_REF_PATTERN.test(value);
}
