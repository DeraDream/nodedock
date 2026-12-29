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

export interface FindFloorOptions {
  /** 与 floors 一一对应：true 表示第 1 页顶部的「置顶热评展示副本」（非真实楼层位置） */
  pinnedMask?: readonly boolean[];
  /** 列表上方是否还有未加载的更早分页（anchorPage > 1） */
  hasPreviousPage?: boolean;
  /** 列表下方是否还有未加载的后续分页 */
  hasNextPage?: boolean;
  /** Do not substitute a different floor for an exact link target. */
  exactOnly?: boolean;
}

/**
 * 目标楼层所在行的下标：
 * 1. 优先在非置顶副本的真实楼层行中精确匹配（楼中楼模式下楼层非单调递增，避免按「第一个 >=」跳错位置）；
 * 2. 若上方仍有未加载的前序页且目标小于当前最小真实楼层，返回 -1（需向前翻页或跳页）；
 * 3. 没有精确匹配时，在非置顶副本行中取楼层号最小的 `>= target` 的那一楼；都没有返回 -1。
 */
export function findRowIndexForFloor(
  floors: readonly number[],
  target: number,
  options?: FindFloorOptions,
): number {
  const pinnedMask = options?.pinnedMask;
  let minRegularFloor = Number.POSITIVE_INFINITY;
  let bestFallbackIndex = -1;
  let bestFallbackFloor = Number.POSITIVE_INFINITY;

  for (let i = 0; i < floors.length; i += 1) {
    if (pinnedMask?.[i]) continue;
    const floor = floors[i];
    if (floor === target) return i;
    if (floor < minRegularFloor) {
      minRegularFloor = floor;
    }
    if (floor >= target && floor < bestFallbackFloor) {
      bestFallbackFloor = floor;
      bestFallbackIndex = i;
    }
  }

  if (options?.hasPreviousPage && target < minRegularFloor) {
    return -1;
  }

  if (!options?.exactOnly && bestFallbackIndex >= 0) {
    return bestFallbackIndex;
  }

  // 兜底：单页无更多分页时，若某楼层仅以置顶项存在则允许精确命中
  if (options?.hasNextPage === false && !options?.hasPreviousPage) {
    return floors.indexOf(target);
  }

  return -1;
}

export type LoadErrorKind = 'rate-limited' | 'challenge' | 'timeout' | 'other';

/**
 * 翻页出错时的类型。频率限制（RATE_LIMITED）和 Cloudflare 验证（CHALLENGE_REQUIRED）
 * 要立即停止所有自动加载，不再重试；网络超时单独识别以便给出准确提示。没有错误返回 null。
 */
export function getLoadErrorKind(error: unknown): LoadErrorKind | null {
  if (!error) return null;
  const code =
    typeof error === 'object' && 'code' in error ? (error as { code?: unknown }).code : undefined;
  if (code === 'RATE_LIMITED') return 'rate-limited';
  if (code === 'CHALLENGE_REQUIRED') return 'challenge';
  const message =
    error instanceof Error
      ? error.message
      : typeof error === 'object' && 'message' in error
        ? String((error as { message?: unknown }).message ?? '')
        : '';
  if (code === 'NETWORK_ERROR' || /超时|timeout|network/i.test(message)) {
    return 'timeout';
  }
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
  | { type: 'fetch-prev' }
  | { type: 'jump-page'; page: number }
  | { type: 'wait'; ms: number }
  | { type: 'give-up'; reason: 'cap' | 'end' | 'error' };

export interface JumpStepInput {
  floors: readonly number[];
  pinnedMask?: readonly boolean[];
  targetFloor: number;
  hasNextPage: boolean;
  hasPreviousPage?: boolean;
  firstLoadedPage?: number;
  lastLoadedPage?: number;
  totalPages?: number;
  commentsPerPage?: number;
  /** 非「只看楼主」模式下允许直接按目标页码一步直达，避免长帖连续请求十几页 */
  allowPageJump?: boolean;
  exactOnly?: boolean;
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

/** 根据当前已加载的楼层，决定下一步：滚动、一步直达目标页、向前/向后翻一页、等一会儿还是放弃。 */
export function planJumpStep(input: JumpStepInput): JumpStep {
  const maxFetches = input.maxFetches ?? MAX_JUMP_PAGE_FETCHES;
  const spacingMs = input.spacingMs ?? JUMP_FETCH_SPACING_MS;
  if (input.targetFloor <= 0) return { type: 'scroll-top' };
  // A missing target cannot be declared absent while its page is still loading.
  if (
    input.isFetching &&
    !input.floors.some((floor, index) => floor === input.targetFloor && !input.pinnedMask?.[index])
  ) {
    return { type: 'idle' };
  }
  const index = findRowIndexForFloor(input.floors, input.targetFloor, {
    pinnedMask: input.pinnedMask,
    hasPreviousPage: input.hasPreviousPage,
    hasNextPage: input.hasNextPage,
    exactOnly: input.exactOnly,
  });
  if (index >= 0) return { type: 'scroll', index };
  // 出错（含频率限制 / 验证）：立刻放弃，不再重试
  if (input.hasError) return { type: 'give-up', reason: 'error' };

  const perPage = Math.max(1, input.commentsPerPage ?? 10);
  const rawTargetPage = Math.max(1, Math.ceil(input.targetFloor / perPage));
  const targetPage =
    input.totalPages && input.totalPages > 0
      ? Math.min(rawTargetPage, input.totalPages)
      : rawTargetPage;
  const firstPage = Math.max(1, input.firstLoadedPage ?? 1);
  const lastPage = Math.max(firstPage, input.lastLoadedPage ?? firstPage);

  let minRegularFloor = Number.POSITIVE_INFINITY;
  for (let i = 0; i < input.floors.length; i += 1) {
    if (input.pinnedMask?.[i]) continue;
    if (input.floors[i] < minRegularFloor) {
      minRegularFloor = input.floors[i];
    }
  }

  // 目标在当前已加载窗口之前（例如从第 12 页往回跳到 #50 楼）
  if (input.hasPreviousPage && input.targetFloor < minRegularFloor) {
    if (input.isFetching) return { type: 'idle' };
    if (input.fetches >= maxFetches) return { type: 'give-up', reason: 'cap' };
    const elapsed = input.now - input.lastFetchAt;
    if (elapsed < spacingMs) return { type: 'wait', ms: spacingMs - elapsed };
    if (input.allowPageJump && targetPage < firstPage - 1) {
      return { type: 'jump-page', page: targetPage };
    }
    return { type: 'fetch-prev' };
  }

  if (!input.hasNextPage) return { type: 'give-up', reason: 'end' };
  if (input.isFetching) return { type: 'idle' };
  if (input.fetches >= maxFetches) return { type: 'give-up', reason: 'cap' };
  const elapsed = input.now - input.lastFetchAt;
  if (elapsed < spacingMs) return { type: 'wait', ms: spacingMs - elapsed };
  if (input.allowPageJump && targetPage > lastPage + 1) {
    return { type: 'jump-page', page: targetPage };
  }
  return { type: 'fetch' };
}

export type RestoreDecision = 'jump' | 'prompt' | 'none';

/**
 * 打开主题时怎么处理上次阅读位置：只看已经加载的真实楼层，不主动翻页。
 * - 已加载到该楼层：直接跳
 * - 还没加载到：只显示「上次读到 #N，点此跳转」，由用户决定
 */
export function decideRestore(
  floors: readonly number[],
  savedFloor: number | null | undefined,
  options?: FindFloorOptions,
): RestoreDecision {
  if (!savedFloor || savedFloor <= 1) return 'none';
  return findRowIndexForFloor(floors, savedFloor, options) >= 0 ? 'jump' : 'prompt';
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
