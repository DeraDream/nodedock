/**
 * 跳到楼层 / 恢复阅读位置 / 只看楼主 的翻页策略（纯函数，便于测试）。
 * 目标：不要因为一次跳转或自动加载连续请求几十页，触发站点限流或 Cloudflare 验证。
 */

/** 一次跳转（用户跳楼层、点「上次读到」提示）最多连续加载的页数。再点一次会继续。 */
export const MAX_JUMP_PAGE_FETCHES = 10;
/** 跳转时两次翻页请求之间的最小间隔。 */
export const JUMP_FETCH_SPACING_MS = 700;
/** 只看楼主时，筛选结果少于该数量会自动继续加载下一页。 */
export const OP_ONLY_MIN_ROWS = 20;
/** 只看楼主时，不用点击就自动连续加载的最多页数；超过后显示「加载更多」。 */
export const OP_ONLY_MAX_AUTO_FETCHES = 5;

/** 已加载的楼层里第一个 >= 目标楼层的下标，没有返回 -1。 */
export function findRowIndexForFloor(floors: readonly number[], target: number): number {
  return floors.findIndex((floor) => floor >= target);
}

export type JumpStep =
  | { type: 'scroll-top' }
  | { type: 'scroll'; index: number }
  | { type: 'idle' }
  | { type: 'fetch' }
  | { type: 'wait'; ms: number }
  | { type: 'give-up'; reason: 'cap' | 'end' };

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
  if (!input.hasNextPage || input.hasError) return { type: 'give-up', reason: 'end' };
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
