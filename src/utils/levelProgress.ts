/**
 * NodeSeek 等级进度：升到 Lv N 需要 N² × 100 个鸡腿，Lv6 为满级。
 * 例：Lv4、1758 鸡腿 → 区间 1600–2500，还差 742，进度约 17.6%。
 */

export const MAX_LEVEL = 6;

export function levelThreshold(level: number): number {
  const n = Math.max(0, Math.floor(level));
  return n * n * 100;
}

/** 只有鸡腿数时按门槛推算等级 */
export function levelFromCoin(coin: number): number {
  if (!Number.isFinite(coin) || coin <= 0) return 0;
  return Math.min(MAX_LEVEL, Math.floor(Math.sqrt(coin / 100)));
}

export interface LevelProgress {
  level: number;
  nextLevel: number | null;
  coin: number;
  start: number;
  target: number;
  /** 距离下一级还差多少鸡腿（满级为 0） */
  remaining: number;
  /** 0–1 */
  fraction: number;
  isMax: boolean;
}

export function computeLevelProgress(rank: number | null | undefined, coin: number): LevelProgress {
  const safeCoin = Number.isFinite(coin) ? Math.max(0, Math.floor(coin)) : 0;
  const level =
    typeof rank === 'number' && Number.isFinite(rank)
      ? Math.min(MAX_LEVEL, Math.max(0, Math.floor(rank)))
      : levelFromCoin(safeCoin);

  if (level >= MAX_LEVEL) {
    const start = levelThreshold(MAX_LEVEL);
    return {
      level,
      nextLevel: null,
      coin: safeCoin,
      start,
      target: start,
      remaining: 0,
      fraction: 1,
      isMax: true,
    };
  }

  const start = levelThreshold(level);
  const target = levelThreshold(level + 1);
  const span = target - start;
  const fraction = span > 0 ? Math.min(1, Math.max(0, (safeCoin - start) / span)) : 0;
  return {
    level,
    nextLevel: level + 1,
    coin: safeCoin,
    start,
    target,
    remaining: Math.max(0, target - safeCoin),
    fraction,
    isMax: false,
  };
}

export function formatLevelProgress(progress: LevelProgress): string {
  if (progress.isMax) return `Lv${progress.level} 已满级`;
  if (progress.remaining <= 0) return `Lv${progress.level} → Lv${progress.nextLevel}，即将升级`;
  return `Lv${progress.level} → Lv${progress.nextLevel}，还差 ${progress.remaining} 🍗`;
}
