/**
 * 双栏「选中帖子」的纯逻辑：
 * - 选中状态用「页面标识（owner）」区分，例如 search、history、node:daily、member:alice；
 * - 从双栏折叠成单栏：右侧正打开着的帖子要自动进入单栏帖子页；
 * - 从单栏展开成双栏：当前就在帖子页时，退回列表页并让右栏继续显示这个帖子。
 */

export interface SplitSelection {
  topicId: number;
  /** 打开后要定位到的楼层；没有时为 null。 */
  floor: number | null;
  /** Distinguishes repeated user opens of the same selection. */
  requestId?: number;
}

export type SplitSelectionMap = Readonly<Record<string, SplitSelection>>;

export function isValidTopicId(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

/** 两个选择是否完全相同（用来避免无意义的更新）。 */
export function isSameSelection(
  a: SplitSelection | undefined,
  b: SplitSelection | undefined,
): boolean {
  if (!a || !b) return a === b;
  return a.topicId === b.topicId && a.floor === b.floor && a.requestId === b.requestId;
}

export function withSelection(
  map: SplitSelectionMap,
  owner: string,
  selection: SplitSelection,
): SplitSelectionMap {
  if (!isValidTopicId(selection.topicId)) return map;
  if (isSameSelection(map[owner], selection)) return map;
  return { ...map, [owner]: selection };
}

export function withoutSelection(map: SplitSelectionMap, owner: string): SplitSelectionMap {
  if (!(owner in map)) return map;
  const next = { ...map };
  delete next[owner];
  return next;
}

/** 列表条目是否是当前选中的帖子（通知、回复等条目用它们对应的帖子 ID 来比较）。 */
export function isTopicSelected(
  selectedTopicId: number | null | undefined,
  itemTopicId: number | null | undefined,
): boolean {
  return isValidTopicId(selectedTopicId) && selectedTopicId === itemTopicId;
}

export type OwnerTransitionAction =
  | { type: 'none' }
  /** 折叠后，把右栏正打开的帖子推成单栏帖子页。 */
  | { type: 'open-topic-page'; selection: SplitSelection }
  /** 折叠时这个页面不在最前面：不弹出新页面，只丢掉选择。 */
  | { type: 'clear' };

/**
 * 列表页在窗口宽度变化时怎么处理选择：
 * 只有「双栏 → 单栏」这一刻需要动作；其余情况什么都不做。
 */
export function decideOwnerTransition(input: {
  wasSplit: boolean;
  isSplit: boolean;
  isFocused: boolean;
  selection: SplitSelection | null;
}): OwnerTransitionAction {
  if (!input.wasSplit || input.isSplit) return { type: 'none' };
  if (!input.selection) return { type: 'none' };
  if (!input.isFocused) return { type: 'clear' };
  return { type: 'open-topic-page', selection: input.selection };
}

/**
 * 帖子页（单栏推入的 /topic/[id]）在窗口展开成双栏时，是否应该退回列表页：
 * 必须是展开后的双栏、页面在最前面、知道是从哪个列表页打开的、那个列表页还在、能返回。
 */
export function shouldReturnToSplitOwner(input: {
  isSplit: boolean;
  isFocused: boolean;
  owner: string | null | undefined;
  ownerMounted: boolean;
  canGoBack: boolean;
  topicId: number;
}): boolean {
  return (
    input.isSplit &&
    input.isFocused &&
    Boolean(input.owner) &&
    input.ownerMounted &&
    input.canGoBack &&
    isValidTopicId(input.topicId)
  );
}

/** 单栏打开帖子时的路由参数；带上 src，展开成双栏时才知道要回到哪个列表页。 */
export function buildSplitTopicParams(
  selection: SplitSelection,
  owner: string,
): { id: string; floor?: string; src: string } {
  const params: { id: string; floor?: string; src: string } = {
    id: String(selection.topicId),
    src: owner,
  };
  if (selection.floor !== null && Number.isSafeInteger(selection.floor) && selection.floor >= 0) {
    params.floor = String(selection.floor);
  }
  return params;
}

/** 读取路由里的 src 参数（只接受非空字符串）。 */
export function parseSplitOwnerParam(value: string | string[] | undefined): string | null {
  const raw = Array.isArray(value) ? value[0] : value;
  return typeof raw === 'string' && raw.trim() ? raw.trim() : null;
}
