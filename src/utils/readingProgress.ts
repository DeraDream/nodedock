/**
 * 「再进帖子直达新回复」的纯逻辑（便于测试）。
 * 约定：楼层从 1 开始，帖子当前的最高楼层号 = 回复总数。
 * 「上次看到的最大楼层」maxSeenFloor 为 null / undefined 表示不知道（第一次打开，或旧格式数据）。
 */

/** 新回复数：当前回复总数超过上次看到的最大楼层的部分；不知道上次位置时为 0。 */
export function computeNewReplyCount(
  maxSeenFloor: number | null | undefined,
  totalReplies: number,
): number {
  if (!maxSeenFloor || maxSeenFloor <= 0) return 0;
  if (!Number.isFinite(totalReplies)) return 0;
  return Math.max(0, Math.floor(totalReplies) - Math.floor(maxSeenFloor));
}

/** 已加载的楼层里，第一条新回复（楼层 > maxSeenFloor）的楼层；还没加载到返回 null。 */
export function findDividerFloor(
  floors: readonly number[],
  maxSeenFloor: number | null | undefined,
): number | null {
  if (!maxSeenFloor || maxSeenFloor <= 0) return null;
  let found: number | null = null;
  for (const floor of floors) {
    if (floor > maxSeenFloor && (found === null || floor < found)) found = floor;
  }
  return found;
}

export interface ReadingDivider {
  /** 新回复条数。 */
  count: number;
  /** 分界线要插在哪一楼之前；还没加载到时为 null（先显示提示，点了再加载）。 */
  dividerFloor: number | null;
  /** 跳转目标：第一条新回复的楼层。 */
  firstNewFloor: number;
}

export interface ReadingDividerInput {
  maxSeenFloor: number | null | undefined;
  totalReplies: number;
  floors: readonly number[];
  /** 只看楼主时不显示分界线（看不全，数字没有意义）。 */
  opOnly: boolean;
}

export function getReadingDivider(input: ReadingDividerInput): ReadingDivider | null {
  if (input.opOnly) return null;
  const count = computeNewReplyCount(input.maxSeenFloor, input.totalReplies);
  if (count <= 0 || !input.maxSeenFloor) return null;
  return {
    count,
    dividerFloor: findDividerFloor(input.floors, input.maxSeenFloor),
    firstNewFloor: Math.floor(input.maxSeenFloor) + 1,
  };
}

/** 屏幕上可见楼层里最大的一个；没有可见楼层返回 null。 */
export function maxVisibleFloor(floors: readonly number[]): number | null {
  let max: number | null = null;
  for (const floor of floors) {
    if (Number.isFinite(floor) && floor > 0 && (max === null || floor > max)) max = floor;
  }
  return max;
}
