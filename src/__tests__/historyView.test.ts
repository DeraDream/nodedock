import { historyDayKey, historyDayLabel, restoreHistoryEntry } from '@/utils/historyView';

test('history dates use local calendar days, including across year boundaries', () => {
  const now = new Date(2026, 0, 1, 12);
  expect(historyDayLabel(new Date(2026, 0, 1, 1).getTime(), now)).toBe('今天');
  expect(historyDayLabel(new Date(2025, 11, 31, 23).getTime(), now)).toBe('昨天');
  expect(historyDayLabel(new Date(2025, 11, 29, 23).getTime(), now)).toBe('2025年12月29日');
  expect(historyDayKey(now.getTime())).toBe('2026-1-1');
});

test('undo restores original chronology without overwriting a later visit', () => {
  const newer = { id: 1, viewedAt: 30 };
  const older = { id: 3, viewedAt: 10 };
  const removed = { id: 2, viewedAt: 20 };
  expect(restoreHistoryEntry([newer, older], removed)).toEqual([newer, removed, older]);
  const revisited = { id: 2, viewedAt: 40 };
  expect(restoreHistoryEntry([revisited, newer], removed)).toEqual([revisited, newer]);
});
