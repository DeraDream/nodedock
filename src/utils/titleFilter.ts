/**
 * 标题正则屏蔽：规则在设置里按账号保存，这里负责校验和预编译。
 * 规则只在列表变化时编译一次，渲染时只做 test()，无效规则直接跳过。
 */

export const MAX_TITLE_FILTER_RULES = 100;
export const MAX_TITLE_FILTER_PATTERN_LENGTH = 200;

export interface TitleFilterRule {
  pattern: string;
  createdAt: number;
}

export interface CompiledTitleFilter {
  /** 编译成功的规则数。 */
  activeCount: number;
  /** 无效（语法错误或过长）的规则原文。 */
  invalidPatterns: string[];
  test: (title?: string | null) => boolean;
}

/** 校验一条规则；返回错误信息，合法时返回 null。 */
export function validateTitleFilterPattern(pattern: string): string | null {
  const trimmed = pattern.trim();
  if (!trimmed) return '规则不能为空';
  if (trimmed.length > MAX_TITLE_FILTER_PATTERN_LENGTH) {
    return `规则不能超过 ${MAX_TITLE_FILTER_PATTERN_LENGTH} 个字符`;
  }
  try {
    new RegExp(trimmed, 'iu');
    return null;
  } catch (err) {
    return err instanceof Error ? `正则无效：${err.message}` : '正则无效';
  }
}

export function sanitizeTitleFilterRules(raw: unknown): TitleFilterRule[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: TitleFilterRule[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const candidate = item as Partial<TitleFilterRule>;
    const pattern = typeof candidate.pattern === 'string' ? candidate.pattern.trim() : '';
    if (!pattern || seen.has(pattern)) continue;
    seen.add(pattern);
    out.push({
      pattern,
      createdAt: typeof candidate.createdAt === 'number' ? candidate.createdAt : 0,
    });
    if (out.length >= MAX_TITLE_FILTER_RULES) break;
  }
  return out;
}

const NEVER: CompiledTitleFilter = {
  activeCount: 0,
  invalidPatterns: [],
  test: () => false,
};

export function compileTitleFilters(rules: readonly TitleFilterRule[]): CompiledTitleFilter {
  if (rules.length === 0) return NEVER;
  const regexes: RegExp[] = [];
  const invalidPatterns: string[] = [];
  for (const rule of rules) {
    if (validateTitleFilterPattern(rule.pattern) !== null) {
      invalidPatterns.push(rule.pattern);
      continue;
    }
    // 不带 g 标志，test() 不会受 lastIndex 影响
    regexes.push(new RegExp(rule.pattern.trim(), 'iu'));
  }
  if (regexes.length === 0) {
    return { ...NEVER, invalidPatterns };
  }
  return {
    activeCount: regexes.length,
    invalidPatterns,
    test: (title) => {
      if (!title) return false;
      for (const re of regexes) {
        if (re.test(title)) return true;
      }
      return false;
    },
  };
}
