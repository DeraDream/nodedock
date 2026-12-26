export function restoreHistoryEntry<T extends { id: number; viewedAt: number }>(
  items: readonly T[],
  restored: T,
  limit = 200,
): T[] {
  if (items.some((item) => item.id === restored.id)) return [...items];
  const result = [...items];
  const index = result.findIndex((item) => item.viewedAt < restored.viewedAt);
  result.splice(index < 0 ? result.length : index, 0, restored);
  return result.slice(0, limit);
}

export function historyDayKey(timestamp: number): string {
  const date = new Date(timestamp);
  return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
}

export function historyDayLabel(timestamp: number, now = new Date()): string {
  const date = new Date(timestamp);
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (historyDayKey(timestamp) === historyDayKey(now.getTime())) return '今天';
  if (historyDayKey(timestamp) === historyDayKey(yesterday.getTime())) return '昨天';
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`;
}
