/**
 * 从主楼 Markdown 提取标题目录（# ~ ######），跳过代码块；
 * 没有 Markdown 原文时退回解析 HTML 的 <h1>~<h6>。
 */

export interface OutlineHeading {
  level: number;
  text: string;
}

const MAX_HEADINGS = 40;

function cleanHeadingText(raw: string): string {
  return raw
    .replace(/<[^>]+>/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[*_`~]+/g, '')
    .replace(/\s+#+\s*$/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractMarkdownOutline(markdown: string): OutlineHeading[] {
  const out: OutlineHeading[] = [];
  let inFence = false;
  let fenceMarker = '';
  for (const line of markdown.split(/\r?\n/)) {
    const fence = line.match(/^\s{0,3}(`{3,}|~{3,})/);
    if (fence) {
      if (!inFence) {
        inFence = true;
        fenceMarker = fence[1][0];
      } else if (fence[1][0] === fenceMarker) {
        inFence = false;
      }
      continue;
    }
    if (inFence) continue;
    const heading = line.match(/^\s{0,3}(#{1,6})\s+(.+)$/);
    if (!heading) continue;
    const text = cleanHeadingText(heading[2]);
    if (!text) continue;
    out.push({ level: heading[1].length, text });
    if (out.length >= MAX_HEADINGS) break;
  }
  return out;
}

export function extractHtmlOutline(html: string): OutlineHeading[] {
  const out: OutlineHeading[] = [];
  const re = /<h([1-6])[^>]*>([\s\S]*?)<\/h\1>/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(html)) && out.length < MAX_HEADINGS) {
    const text = cleanHeadingText(match[2]);
    if (text) out.push({ level: Number(match[1]), text });
  }
  return out;
}

export function extractOutline(markdown?: string | null, html?: string | null): OutlineHeading[] {
  const fromMarkdown = markdown ? extractMarkdownOutline(markdown) : [];
  if (fromMarkdown.length > 0) return fromMarkdown;
  return html ? extractHtmlOutline(html) : [];
}

/** 菜单里显示的缩进标签：按最浅一级为基准，每深一级加两个全角空格。 */
export function formatOutlineLabel(heading: OutlineHeading, minLevel: number): string {
  const depth = Math.max(0, heading.level - minLevel);
  return `${'\u3000\u3000'.repeat(Math.min(depth, 3))}${heading.text}`;
}
