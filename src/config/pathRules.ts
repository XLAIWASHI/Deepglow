export const ASSET_PATH_PREFIX = 'assets/';

export const IMAGE_EXTENSIONS = ['.png'] as const;
export const AUDIO_EXTENSIONS = ['.ogg', '.mp3', '.wav'] as const;
export const FONT_EXTENSIONS = ['.woff2', '.woff', '.ttf', '.otf'] as const;

const PATH_SEGMENT = /^[a-z0-9_][a-z0-9_.\-]*$/;

export type PathKind = 'image' | 'audio' | 'font';

function allowedExtensions(kind: PathKind): readonly string[] {
  if (kind === 'audio') return AUDIO_EXTENSIONS;
  if (kind === 'font') return FONT_EXTENSIONS;
  return IMAGE_EXTENSIONS;
}

/** 返回 null 表示路径合法，否则返回具体错误原因。 */
export function validateAssetPath(rawPath: string, kind: PathKind): string | null {
  if (rawPath.length === 0) return '路径为空';
  if (rawPath.startsWith('/')) return '路径不得以 / 开头（BASE_URL 已负责拼接）';
  if (rawPath.startsWith('public/')) return '路径不得包含 public/ 前缀';
  if (rawPath.includes('\\')) return '路径必须使用正斜杠';
  if (rawPath.includes('://')) return '禁止外部 URL';
  if (/^[a-zA-Z]:[\\/]/.test(rawPath)) return '禁止 Windows 盘符绝对路径';
  if (!rawPath.startsWith(ASSET_PATH_PREFIX)) return `路径必须以 ${ASSET_PATH_PREFIX} 开头`;

  const segments = rawPath.split('/');
  for (const segment of segments) {
    if (segment === '' || segment === '.' || segment === '..') {
      return `路径段非法：${segment || '(空)'}`;
    }
    if (!PATH_SEGMENT.test(segment)) return `路径段不是小写 snake/kebab 安全字符：${segment}`;
  }

  const fileName = segments[segments.length - 1] ?? '';
  const dotIndex = fileName.lastIndexOf('.');
  if (dotIndex <= 0) return '文件缺少扩展名';
  const ext = fileName.slice(dotIndex).toLowerCase();
  const allowed: readonly string[] = allowedExtensions(kind);
  if (!allowed.includes(ext)) {
    return `${kind} 路径扩展名必须是 ${allowed.join('/')}，实际为 ${ext}`;
  }
  return null;
}

export function isUnderPublicAssets(rawPath: string): boolean {
  return rawPath.startsWith(ASSET_PATH_PREFIX);
}
