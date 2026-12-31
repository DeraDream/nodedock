export const MAX_LEVEL = 6;

export function levelThreshold(level: number): number {
  const n = Math.max(0, Math.floor(level));
  return n * n * 100;
}

export function levelFromCoin(coin: number, extended = false): number {
  if (!Number.isFinite(coin) || coin <= 0) return 0;
  const level = Math.floor(Math.sqrt(coin / 100));
  return extended ? level : Math.min(MAX_LEVEL, level);
}

/** 鸡腿数优先；缺失时使用已有等级，不能凭 rank 推算续算等级。 */
export function displayLevel(
  rank: number | null | undefined,
  coin: number | null | undefined,
  extended = false,
): number | undefined {
  if (typeof coin === 'number' && Number.isFinite(coin) && coin >= 0)
    return levelFromCoin(coin, extended);
  if (typeof rank === 'number' && Number.isFinite(rank) && rank >= 0)
    return Math.min(MAX_LEVEL, Math.floor(rank));
  return undefined;
}

export interface LevelProgress {
  level: number;
  nextLevel: number | null;
  coin: number;
  start: number;
  target: number;
  remaining: number;
  fraction: number;
  isMax: boolean;
}

export function computeLevelProgress(
  rank: number | null | undefined,
  coin: number,
  extended = false,
): LevelProgress {
  const safeCoin = Number.isFinite(coin) ? Math.max(0, Math.floor(coin)) : 0;
  const level = displayLevel(rank, safeCoin, extended)!;
  const isMax = !extended && level >= MAX_LEVEL;
  const start = levelThreshold(level);
  const target = isMax ? start : levelThreshold(level + 1);
  return {
    level,
    nextLevel: isMax ? null : level + 1,
    coin: safeCoin,
    start,
    target,
    remaining: isMax ? 0 : Math.max(0, target - safeCoin),
    fraction: isMax ? 1 : Math.min(1, Math.max(0, (safeCoin - start) / (target - start))),
    isMax,
  };
}

export function formatLevelProgress(progress: LevelProgress): string {
  const suffix = progress.level >= 7 ? '（续算）' : '';
  if (progress.isMax) return `Lv${progress.level} 已满级`;
  return `Lv${progress.level}${suffix} → Lv${progress.nextLevel}${progress.nextLevel! >= 7 ? '（续算）' : ''}，还差 ${progress.remaining} 🍗`;
}
