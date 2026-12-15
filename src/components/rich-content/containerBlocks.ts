export interface RichTabItem {
  title: string;
  content: string;
}

export type RichContainerBlock =
  | { type: 'markdown'; id: string; content: string }
  | { type: 'tabs'; id: string; items: RichTabItem[] }
  | { type: 'details'; id: string; title: string; content: string };

const FENCE_LINE_REGEX = /^\s{0,3}(`{3,}|~{3,})(.*)$/;
const TABS_OPEN_REGEX = /^\s*(:{3,})\s*tabs(?:\s+.*)?$/i;
const TAB_ITEM_OPEN_REGEX = /^\s*(:{3,})\s*tab(?:-item)?\s+(.+?)\s*$/i;
const DETAILS_OPEN_REGEX = /^\s*(:{3,})\s*details(?:\s+(.*?))?\s*$/i;
const COLON_CLOSE_REGEX = /^\s*(:{3,})\s*$/;
const HTML_DETAILS_OPEN_REGEX = /^\s*<details\b[^>]*>\s*$/i;
const HTML_DETAILS_CLOSE_REGEX = /^\s*<\/details>\s*$/i;
const HTML_SUMMARY_LINE_REGEX = /^\s*<summary\b[^>]*>([\s\S]*?)<\/summary>\s*$/i;

function unquoteTitle(raw: string): string {
  const trimmed = raw.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'") && trimmed.length >= 2)
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function nextNonEmptyLine(lines: readonly string[], fromIndex: number): string | null {
  for (let i = fromIndex; i < lines.length; i += 1) {
    if (lines[i].trim()) return lines[i];
  }
  return null;
}

/**
 * 解析 NodeSeek 的 `markdown-it-container` 扩展块：
 * - `:::: tabs` + `::: tab-item 标题`（NodeQuality / VPS 测评常用多标签页切换）
 * - `:::details 标题` / `<details><summary>标题</summary>...</details>`（折叠详情块）
 * 代码围栏（``` / ~~~）内部的冒号原样保留，绝不误拆。
 */
export function parseNodeSeekContainerBlocks(rawSource: string): RichContainerBlock[] {
  if (!rawSource) return [];
  if (!rawSource.includes(':::') && !/<details\b/i.test(rawSource)) {
    return [{ type: 'markdown', id: 'md-0', content: rawSource }];
  }

  const lines = rawSource.replace(/\r\n/g, '\n').split('\n');
  const blocks: RichContainerBlock[] = [];
  let mdBuffer: string[] = [];

  const flushMarkdown = () => {
    if (mdBuffer.length === 0) return;
    const joined = mdBuffer.join('\n').trim();
    mdBuffer = [];
    if (joined) {
      blocks.push({ type: 'markdown', id: `md-${blocks.length}`, content: joined });
    }
  };

  let fenceChar: '`' | '~' | null = null;
  let fenceLen = 0;

  const updateFence = (line: string): boolean => {
    if (fenceChar) {
      const closeMatch = line.match(/^\s{0,3}(`{3,}|~{3,})\s*$/);
      if (closeMatch && closeMatch[1][0] === fenceChar && closeMatch[1].length >= fenceLen) {
        fenceChar = null;
        fenceLen = 0;
      }
      return true;
    }
    const openMatch = line.match(FENCE_LINE_REGEX);
    if (openMatch && !(openMatch[1][0] === '`' && openMatch[2].includes('`'))) {
      fenceChar = openMatch[1][0] as '`' | '~';
      fenceLen = openMatch[1].length;
      return true;
    }
    return false;
  };

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];

    if (updateFence(line)) {
      mdBuffer.push(line);
      i += 1;
      continue;
    }

    // 1. :::: tabs 容器
    const tabsOpen = line.match(TABS_OPEN_REGEX);
    if (tabsOpen) {
      const outerColons = tabsOpen[1].length;
      flushMarkdown();
      i += 1;

      const items: RichTabItem[] = [];
      let currentTitle: string | null = null;
      let currentLines: string[] = [];
      let innerFenceChar: '`' | '~' | null = null;
      let innerFenceLen = 0;

      const pushCurrentTab = () => {
        if (currentTitle !== null) {
          items.push({
            title: currentTitle,
            content: currentLines.join('\n').trim(),
          });
          currentTitle = null;
          currentLines = [];
        }
      };

      while (i < lines.length) {
        const inner = lines[i];

        if (innerFenceChar) {
          currentLines.push(inner);
          const closeFence = inner.match(/^\s{0,3}(`{3,}|~{3,})\s*$/);
          if (
            closeFence &&
            closeFence[1][0] === innerFenceChar &&
            closeFence[1].length >= innerFenceLen
          ) {
            innerFenceChar = null;
            innerFenceLen = 0;
          }
          i += 1;
          continue;
        }

        const openFence = inner.match(FENCE_LINE_REGEX);
        if (openFence && !(openFence[1][0] === '`' && openFence[2].includes('`'))) {
          innerFenceChar = openFence[1][0] as '`' | '~';
          innerFenceLen = openFence[1].length;
          currentLines.push(inner);
          i += 1;
          continue;
        }

        const tabOpen = inner.match(TAB_ITEM_OPEN_REGEX);
        if (tabOpen) {
          pushCurrentTab();
          currentTitle = unquoteTitle(tabOpen[2]) || `标签 ${items.length + 1}`;
          i += 1;
          continue;
        }

        const closeMatch = inner.match(COLON_CLOSE_REGEX);
        if (closeMatch) {
          const closeLen = closeMatch[1].length;
          if (outerColons >= 4) {
            if (closeLen >= outerColons) {
              pushCurrentTab();
              i += 1;
              break;
            }
            // 内层 ::: 闭合当前 tab-item
            pushCurrentTab();
            i += 1;
            continue;
          } else {
            // 外层只写了 3 个冒号 ::: tabs 时，偷看下一个非空行是否仍是 ::: tab-item
            pushCurrentTab();
            i += 1;
            const peek = nextNonEmptyLine(lines, i);
            if (peek && TAB_ITEM_OPEN_REGEX.test(peek)) {
              continue;
            }
            break;
          }
        }

        if (currentTitle !== null) {
          currentLines.push(inner);
        } else if (inner.trim()) {
          // 容错：tabs 内部在第一个 tab-item 之前出现散落文字，归入默认标签
          currentTitle = '概览';
          currentLines.push(inner);
        }
        i += 1;
      }

      pushCurrentTab();
      if (items.length > 0) {
        blocks.push({ type: 'tabs', id: `tabs-${blocks.length}`, items });
      }
      continue;
    }

    // 2. :::details 折叠块
    const detailsOpen = line.match(DETAILS_OPEN_REGEX);
    if (detailsOpen) {
      const outerColons = detailsOpen[1].length;
      const title = unquoteTitle(detailsOpen[2] ?? '') || '点击展开详情';
      flushMarkdown();
      i += 1;

      const bodyLines: string[] = [];
      let innerFenceChar: '`' | '~' | null = null;
      let innerFenceLen = 0;

      while (i < lines.length) {
        const inner = lines[i];
        if (innerFenceChar) {
          bodyLines.push(inner);
          const closeFence = inner.match(/^\s{0,3}(`{3,}|~{3,})\s*$/);
          if (
            closeFence &&
            closeFence[1][0] === innerFenceChar &&
            closeFence[1].length >= innerFenceLen
          ) {
            innerFenceChar = null;
            innerFenceLen = 0;
          }
          i += 1;
          continue;
        }
        const openFence = inner.match(FENCE_LINE_REGEX);
        if (openFence && !(openFence[1][0] === '`' && openFence[2].includes('`'))) {
          innerFenceChar = openFence[1][0] as '`' | '~';
          innerFenceLen = openFence[1].length;
          bodyLines.push(inner);
          i += 1;
          continue;
        }
        const closeMatch = inner.match(COLON_CLOSE_REGEX);
        if (closeMatch && closeMatch[1].length >= outerColons) {
          i += 1;
          break;
        }
        bodyLines.push(inner);
        i += 1;
      }

      blocks.push({
        type: 'details',
        id: `details-${blocks.length}`,
        title,
        content: bodyLines.join('\n').trim(),
      });
      continue;
    }

    // 3. HTML <details><summary>...</summary>...</details>
    if (HTML_DETAILS_OPEN_REGEX.test(line)) {
      flushMarkdown();
      i += 1;
      let title = '点击展开详情';
      const bodyLines: string[] = [];
      if (i < lines.length) {
        const sumMatch = lines[i].match(HTML_SUMMARY_LINE_REGEX);
        if (sumMatch) {
          title = sumMatch[1].replace(/<[^>]+>/g, '').trim() || title;
          i += 1;
        }
      }
      while (i < lines.length && !HTML_DETAILS_CLOSE_REGEX.test(lines[i])) {
        bodyLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length && HTML_DETAILS_CLOSE_REGEX.test(lines[i])) {
        i += 1;
      }
      blocks.push({
        type: 'details',
        id: `details-${blocks.length}`,
        title,
        content: bodyLines.join('\n').trim(),
      });
      continue;
    }

    mdBuffer.push(line);
    i += 1;
  }

  flushMarkdown();
  return blocks;
}
