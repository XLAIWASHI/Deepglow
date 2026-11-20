/** 素材 URL = Vite base + assets JSON 的相对 path；base 补尾斜杠、path 去前导斜杠，避免双斜杠。 */
export function assetUrl(path: string, base: string = import.meta.env.BASE_URL): string {
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  const normalizedPath = path.replace(/^\/+/, '');
  return `${normalizedBase}${normalizedPath}`;
}
