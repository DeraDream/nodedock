/**
 * 帖内查找：在已加载的主楼和回复里找关键词，返回命中的楼层（主楼为 0）。
 * 正文由原生 Markdown 组件整体渲染，拿不到词在屏幕上的位置，所以按楼层定位。
 */

export interface SearchableFloor {
  floor: number;
  /** Markdown 原文或 HTML，都会先转成纯文本 */
  text: string;
  /** 作者名也参与匹配，方便查「某人说了什么」 */
  author?: string;
}

export interface FloorMatch {
  floor: number;
  /** 命中次数 */
  count: number;
  /** 第一处命中附近的摘录 */
  excerpt: string;
}

export function toPlainText(input: string): string {
  return input
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(
      /^:::+\s*(?:tabs|tab-item|tab|details|spoiler|info|note|tip|success|warning|warn|important|danger|error|caution|center|quote)?\b/gim,
      ' ',
    )
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[*_~`>#]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function countOccurrences(haystack: string, needle: string): number {
  let count = 0;
  let from = 0;
  while (true) {
    const idx = haystack.indexOf(needle, from);
    if (idx < 0) return count;
    count += 1;
    from = idx + needle.length;
  }
}

export function findInFloors(floors: readonly SearchableFloor[], query: string): FloorMatch[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [];
  const out: FloorMatch[] = [];
  for (const item of floors) {
    const plain = toPlainText(item.text);
    const lower = plain.toLowerCase();
    let count = countOccurrences(lower, needle);
    if (item.author && item.author.toLowerCase().includes(needle)) count += 1;
    if (count === 0) continue;
    const idx = lower.indexOf(needle);
    const start = Math.max(0, idx - 12);
    const excerpt =
      idx >= 0
        ? `${start > 0 ? '…' : ''}${plain.slice(start, idx + needle.length + 24)}`
        : plain.slice(0, 36);
    out.push({ floor: item.floor, count, excerpt });
  }
  return out.sort((a, b) => a.floor - b.floor);
}
