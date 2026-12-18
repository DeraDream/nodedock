/**
 * 跳到楼层 / 恢复阅读位置 / 只看楼主 的翻页策略（纯函数，便于测试）。
 * 目标：不要因为一次跳转或自动加载连续请求几十页，触发站点限流或 Cloudflare 验证。
 */

/** 一次跳转（用户跳楼层、点「上次读到」提示）最多连续加载的页数。再点一次会继续。 */
export const MAX_JUMP_PAGE_FETCHES = 10;
/** 跳转时两次翻页请求之间的最小间隔（要求至少 600ms）。 */
export const JUMP_FETCH_SPACING_MS = 700;
/** 只看楼主自动加载时，两次翻页请求之间的最小间隔（要求至少 600ms）。 */
export const OP_ONLY_FETCH_SPACING_MS = 700;
/** 只看楼主时，筛选结果少于该数量会自动继续加载下一页。 */
export const OP_ONLY_MIN_ROWS = 20;
/** 只看楼主时，不用点击就自动连续加载的最多页数；超过后显示「加载更多」。 */
export const OP_ONLY_MAX_AUTO_FETCHES = 5;

/**
 * 目标楼层所在行的下标：优先精确匹配（楼中楼模式下楼层不是递增排列，按「第一个 >=」会跳错位置），
 * 没有精确匹配时取第一个 >= 目标的楼层；都没有返回 -1。
 */
export function findRowIndexForFloor(floors: readonly number[], target: number): number {
  const exact = floors.indexOf(target);
  if (exact >= 0) return exact;
  return floors.findIndex((floor) => floor >= target);
}

export type LoadErrorKind = 'rate-limited' | 'challenge' | 'other';

/**
 * 翻页出错时的类型。频率限制（RATE_LIMITED）和 Cloudflare 验证（CHALLENGE_REQUIRED）
 * 要立即停止所有自动加载，不再重试；其他错误同样停止，但提示不同。没有错误返回 null。
 */
export function getLoadErrorKind(error: unknown): LoadErrorKind | null {
  if (!error) return null;
  const code =
    typeof error === 'object' && 'code' in error ? (error as { code?: unknown }).code : undefined;
  if (code === 'RATE_LIMITED') return 'rate-limited';
  if (code === 'CHALLENGE_REQUIRED') return 'challenge';
  return 'other';
}

/** 距离下一次允许请求还要等多少毫秒（0 表示可以立即请求）。 */
export function fetchDelayMs(now: number, lastFetchAt: number, spacingMs: number): number {
  if (!lastFetchAt) return 0;
  return Math.max(0, spacingMs - (now - lastFetchAt));
}

export type JumpStep =
  | { type: 'scroll-top' }
  | { type: 'scroll'; index: number }
  | { type: 'idle' }
  | { type: 'fetch' }
  | { type: 'wait'; ms: number }
  | { type: 'give-up'; reason: 'cap' | 'end' | 'error' };

export interface JumpStepInput {
  floors: readonly number[];
  targetFloor: number;
  hasNextPage: boolean;
  isFetching: boolean;
  hasError: boolean;
  /** 这次跳转已经发出的翻页请求数 */
  fetches: number;
  maxFetches?: number;
  now: number;
  /** 上一次翻页请求发出的时间（没有为 0） */
  lastFetchAt: number;
  spacingMs?: number;
}

/** 根据当前已加载的楼层，决定下一步：滚动、再加载一页、等一会儿还是放弃。 */
export function planJumpStep(input: JumpStepInput): JumpStep {
  const maxFetches = input.maxFetches ?? MAX_JUMP_PAGE_FETCHES;
  const spacingMs = input.spacingMs ?? JUMP_FETCH_SPACING_MS;
  if (input.targetFloor <= 0) return { type: 'scroll-top' };
  const index = findRowIndexForFloor(input.floors, input.targetFloor);
  if (index >= 0) return { type: 'scroll', index };
  // 出错（含频率限制 / 验证）：立刻放弃，不再重试
  if (input.hasError) return { type: 'give-up', reason: 'error' };
  if (!input.hasNextPage) return { type: 'give-up', reason: 'end' };
  if (input.isFetching) return { type: 'idle' };
  if (input.fetches >= maxFetches) return { type: 'give-up', reason: 'cap' };
  const elapsed = input.now - input.lastFetchAt;
  if (elapsed < spacingMs) return { type: 'wait', ms: spacingMs - elapsed };
  return { type: 'fetch' };
}

export type RestoreDecision = 'jump' | 'prompt' | 'none';

/**
 * 打开主题时怎么处理上次阅读位置：只看已经加载的楼层，不主动翻页。
 * - 已加载到该楼层：直接跳
 * - 还没加载到：只显示「上次读到 #N，点此跳转」，由用户决定
 */
export function decideRestore(
  floors: readonly number[],
  savedFloor: number | null | undefined,
): RestoreDecision {
  if (!savedFloor || savedFloor <= 1) return 'none';
  return findRowIndexForFloor(floors, savedFloor) >= 0 ? 'jump' : 'prompt';
}

export interface OpOnlyAutoFetchInput {
  opOnly: boolean;
  hasNextPage: boolean;
  isFetching: boolean;
  hasError: boolean;
  rowCount: number;
  autoFetches: number;
}

export function shouldAutoFetchOpOnly(input: OpOnlyAutoFetchInput): boolean {
  if (!input.opOnly || !input.hasNextPage || input.isFetching || input.hasError) return false;
  if (input.rowCount >= OP_ONLY_MIN_ROWS) return false;
  return input.autoFetches < OP_ONLY_MAX_AUTO_FETCHES;
}

/** 自动加载已用完额度、结果仍然不够一屏：这时应该显示「加载更多」而不是继续自动加载。 */
export function isOpOnlyAutoLoadCapped(input: OpOnlyAutoFetchInput): boolean {
  return (
    input.opOnly &&
    input.hasNextPage &&
    !input.hasError &&
    input.rowCount < OP_ONLY_MIN_ROWS &&
    input.autoFetches >= OP_ONLY_MAX_AUTO_FETCHES
  );
}
