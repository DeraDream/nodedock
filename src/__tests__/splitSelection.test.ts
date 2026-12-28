import {
  buildSplitTopicParams,
  decideOwnerTransition,
  isSameSelection,
  isTopicSelected,
  isValidTopicId,
  parseSplitOwnerParam,
  shouldReturnToSplitOwner,
  withSelection,
  withoutSelection,
  type SplitSelection,
} from '@/utils/splitSelection';

const sel = (topicId: number, floor: number | null = null): SplitSelection => ({ topicId, floor });

describe('选中状态的增删', () => {
  it('withSelection 只改对应页面，内容相同时返回原对象', () => {
    const a = withSelection({}, 'search', sel(5));
    expect(a).toEqual({ search: sel(5) });
    expect(withSelection(a, 'search', sel(5))).toBe(a);
    expect(withSelection(a, 'history', sel(7, 3))).toEqual({ search: sel(5), history: sel(7, 3) });
  });

  it('双栏再次点击同一帖子或同一楼层时产生新的打开请求', () => {
    const first = withSelection({}, 'notifications', { topicId: 5, floor: 10, requestId: 1 });
    const second = withSelection(first, 'notifications', { topicId: 5, floor: 10, requestId: 2 });
    expect(second).not.toBe(first);
    expect(second.notifications.requestId).toBe(2);
  });

  it('无效的帖子 ID 不会被记录', () => {
    const empty = {};
    expect(withSelection(empty, 'search', sel(0))).toBe(empty);
    expect(withSelection(empty, 'search', sel(Number.NaN))).toBe(empty);
  });

  it('withoutSelection 删除对应页面；不存在时返回原对象', () => {
    const map = { search: sel(5), history: sel(6) };
    expect(withoutSelection(map, 'search')).toEqual({ history: sel(6) });
    expect(withoutSelection(map, 'x')).toBe(map);
  });

  it('isSameSelection / isValidTopicId', () => {
    expect(isSameSelection(sel(1), sel(1))).toBe(true);
    expect(isSameSelection(sel(1), sel(1, 2))).toBe(false);
    expect(isSameSelection(undefined, undefined)).toBe(true);
    expect(isSameSelection(sel(1), undefined)).toBe(false);
    expect(isValidTopicId(12)).toBe(true);
    expect(isValidTopicId(-1)).toBe(false);
    expect(isValidTopicId('3')).toBe(false);
  });
});

describe('isTopicSelected（列表条目 → 是否高亮）', () => {
  it('帖子 ID 相同才高亮；没有选中或条目没有帖子 ID（如私信）不高亮', () => {
    expect(isTopicSelected(5, 5)).toBe(true);
    expect(isTopicSelected(5, 6)).toBe(false);
    expect(isTopicSelected(null, 5)).toBe(false);
    expect(isTopicSelected(5, undefined)).toBe(false);
    expect(isTopicSelected(undefined, undefined)).toBe(false);
  });
});

describe('decideOwnerTransition（双栏 → 单栏）', () => {
  const base = { wasSplit: true, isSplit: false, isFocused: true, selection: sel(9, 4) };

  it('折叠且页面在最前面、右栏有帖子：推入单栏帖子页', () => {
    expect(decideOwnerTransition(base)).toEqual({
      type: 'open-topic-page',
      selection: sel(9, 4),
    });
  });

  it('折叠但页面不在最前面：只清掉选择', () => {
    expect(decideOwnerTransition({ ...base, isFocused: false })).toEqual({ type: 'clear' });
  });

  it('右栏没有帖子、仍是双栏、或从单栏变双栏：什么都不做', () => {
    expect(decideOwnerTransition({ ...base, selection: null })).toEqual({ type: 'none' });
    expect(decideOwnerTransition({ ...base, isSplit: true })).toEqual({ type: 'none' });
    expect(decideOwnerTransition({ ...base, wasSplit: false, isSplit: true })).toEqual({
      type: 'none',
    });
    expect(decideOwnerTransition({ ...base, wasSplit: false })).toEqual({ type: 'none' });
  });
});

describe('shouldReturnToSplitOwner（单栏 → 双栏）', () => {
  const base = {
    isSplit: true,
    isFocused: true,
    owner: 'history',
    ownerMounted: true,
    canGoBack: true,
    topicId: 12,
  };

  it('全部条件满足时退回列表页', () => {
    expect(shouldReturnToSplitOwner(base)).toBe(true);
  });

  it('任何一个条件不满足都不退回（帖子页保持全屏）', () => {
    expect(shouldReturnToSplitOwner({ ...base, isSplit: false })).toBe(false);
    expect(shouldReturnToSplitOwner({ ...base, isFocused: false })).toBe(false);
    expect(shouldReturnToSplitOwner({ ...base, owner: null })).toBe(false);
    expect(shouldReturnToSplitOwner({ ...base, owner: '' })).toBe(false);
    expect(shouldReturnToSplitOwner({ ...base, ownerMounted: false })).toBe(false);
    expect(shouldReturnToSplitOwner({ ...base, canGoBack: false })).toBe(false);
    expect(shouldReturnToSplitOwner({ ...base, topicId: 0 })).toBe(false);
  });
});

describe('路由参数', () => {
  it('buildSplitTopicParams 带上 src，楼层有效时带 floor', () => {
    expect(buildSplitTopicParams(sel(5), 'search')).toEqual({ id: '5', src: 'search' });
    expect(buildSplitTopicParams(sel(5, 12), 'node:daily')).toEqual({
      id: '5',
      floor: '12',
      src: 'node:daily',
    });
    expect(buildSplitTopicParams(sel(5, 0), 'x')).toEqual({ id: '5', floor: '0', src: 'x' });
  });

  it('parseSplitOwnerParam 只接受非空字符串', () => {
    expect(parseSplitOwnerParam('history')).toBe('history');
    expect(parseSplitOwnerParam(['a', 'b'])).toBe('a');
    expect(parseSplitOwnerParam('  ')).toBeNull();
    expect(parseSplitOwnerParam(undefined)).toBeNull();
  });
});
