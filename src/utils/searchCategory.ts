import { NODESEEK_CATEGORIES } from '@/api/config';

/** 与官网搜索提供的频道一致；空字符串表示全部。 */
const SEARCH_CATEGORY_NAMES = [
  'daily',
  'tech',
  'info',
  'review',
  'trade',
  'carpool',
  'dev',
  'photo-share',
  'expose',
  'inside',
] as const;
export const SEARCH_CATEGORIES = [
  { key: '', label: '全部' },
  ...SEARCH_CATEGORY_NAMES.map((name) => ({
    key: name,
    label: NODESEEK_CATEGORIES.find((item) => item.name === name)?.title ?? name,
  })),
];

export interface SearchHistoryItem {
  term: string;
  category: string;
}

export function normalizeSearchCategory(value: unknown): string {
  return typeof value === 'string' && SEARCH_CATEGORIES.some((item) => item.key === value)
    ? value
    : '';
}

export function parseSearchHistory(value: unknown, limit = 12): SearchHistoryItem[] {
  if (!Array.isArray(value)) return [];
  const items: SearchHistoryItem[] = [];
  for (const raw of value) {
    const term =
      typeof raw === 'string' ? raw.trim() : typeof raw?.term === 'string' ? raw.term.trim() : '';
    const category = typeof raw === 'string' ? '' : normalizeSearchCategory(raw?.category);
    if (term && !items.some((item) => item.term === term && item.category === category))
      items.push({ term, category });
    if (items.length >= limit) break;
  }
  return items;
}
