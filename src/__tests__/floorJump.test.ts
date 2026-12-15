import {
  decideRestore,
  findRowIndexForFloor,
  isOpOnlyAutoLoadCapped,
  JUMP_FETCH_SPACING_MS,
  MAX_JUMP_PAGE_FETCHES,
  OP_ONLY_MAX_AUTO_FETCHES,
  OP_ONLY_MIN_ROWS,
  planJumpStep,
  shouldAutoFetchOpOnly,
  type JumpStepInput,
} from '@/utils/floorJump';

const base: JumpStepInput = {
  floors: [1, 2, 3, 4, 5],
  targetFloor: 30,
  hasNextPage: true,
  isFetching: false,
  hasError: false,
  fetches: 0,
  now: 10_000,
  lastFetchAt: 0,
};

describe('请求上限常量', () => {
  it('跳转最多 10 页、间隔 700ms；只看楼主自动加载最多 5 页', () => {
    expect(MAX_JUMP_PAGE_FETCHES).toBe(10);
    expect(JUMP_FETCH_SPACING_MS).toBe(700);
    expect(OP_ONLY_MAX_AUTO_FETCHES).toBe(5);
  });
});

describe('planJumpStep', () => {
  it('已加载就直接滚动，不请求', () => {
    expect(planJumpStep({ ...base, targetFloor: 3 })).toEqual({ type: 'scroll', index: 2 });
    // 目标楼层被隐藏 / 不存在时落到下一个可见楼层
    expect(planJumpStep({ ...base, floors: [1, 2, 5], targetFloor: 3 })).toEqual({
      type: 'scroll',
      index: 2,
    });
    expect(planJumpStep({ ...base, targetFloor: 0 })).toEqual({ type: 'scroll-top' });
  });

  it('没加载到就翻页，翻页中不重复请求', () => {
    expect(planJumpStep(base)).toEqual({ type: 'fetch' });
    expect(planJumpStep({ ...base, isFetching: true })).toEqual({ type: 'idle' });
  });

  it('相邻请求至少间隔 700ms', () => {
    expect(planJumpStep({ ...base, lastFetchAt: 9_500 })).toEqual({ type: 'wait', ms: 200 });
    expect(planJumpStep({ ...base, lastFetchAt: 9_300 })).toEqual({ type: 'fetch' });
  });

  it('达到页数上限后停止（用户再次跳转才继续）', () => {
    expect(planJumpStep({ ...base, fetches: MAX_JUMP_PAGE_FETCHES - 1 })).toEqual({
      type: 'fetch',
    });
    expect(planJumpStep({ ...base, fetches: MAX_JUMP_PAGE_FETCHES })).toEqual({
      type: 'give-up',
      reason: 'cap',
    });
  });

  it('没有更多页或出错就放弃', () => {
    expect(planJumpStep({ ...base, hasNextPage: false })).toEqual({
      type: 'give-up',
      reason: 'end',
    });
    expect(planJumpStep({ ...base, hasError: true })).toEqual({ type: 'give-up', reason: 'end' });
  });

  it('模拟一次跳转：最多请求 10 次，每次间隔足够', () => {
    let now = 100_000;
    let lastFetchAt = 0;
    let fetches = 0;
    let requests = 0;
    for (let i = 0; i < 100; i += 1) {
      const step = planJumpStep({ ...base, now, lastFetchAt, fetches });
      if (step.type === 'fetch') {
        requests += 1;
        fetches += 1;
        lastFetchAt = now;
      } else if (step.type === 'wait') {
        now += step.ms;
      } else {
        break;
      }
    }
    expect(requests).toBe(MAX_JUMP_PAGE_FETCHES);
  });
});

describe('恢复阅读位置只看已加载的楼层', () => {
  it('找到就跳，没找到只提示，不自动翻页', () => {
    expect(findRowIndexForFloor([1, 2, 3], 3)).toBe(2);
    expect(findRowIndexForFloor([1, 2, 3], 4)).toBe(-1);
    expect(decideRestore([1, 2, 3, 4, 5], 4)).toBe('jump');
    expect(decideRestore([1, 2, 3, 4, 5], 120)).toBe('prompt');
    expect(decideRestore([1, 2, 3], 1)).toBe('none');
    expect(decideRestore([1, 2, 3], 0)).toBe('none');
    expect(decideRestore([1, 2, 3], null)).toBe('none');
  });
});

describe('只看楼主自动加载', () => {
  const input = {
    opOnly: true,
    hasNextPage: true,
    isFetching: false,
    hasError: false,
    rowCount: 3,
    autoFetches: 0,
  };

  it('最多自动加载 5 页', () => {
    expect(shouldAutoFetchOpOnly(input)).toBe(true);
    expect(shouldAutoFetchOpOnly({ ...input, autoFetches: OP_ONLY_MAX_AUTO_FETCHES - 1 })).toBe(
      true,
    );
    expect(shouldAutoFetchOpOnly({ ...input, autoFetches: OP_ONLY_MAX_AUTO_FETCHES })).toBe(false);
  });

  it('够一屏、没有更多页、出错、没开启时不自动加载', () => {
    expect(shouldAutoFetchOpOnly({ ...input, rowCount: OP_ONLY_MIN_ROWS })).toBe(false);
    expect(shouldAutoFetchOpOnly({ ...input, hasNextPage: false })).toBe(false);
    expect(shouldAutoFetchOpOnly({ ...input, hasError: true })).toBe(false);
    expect(shouldAutoFetchOpOnly({ ...input, isFetching: true })).toBe(false);
    expect(shouldAutoFetchOpOnly({ ...input, opOnly: false })).toBe(false);
  });

  it('额度用完且仍不够一屏时显示「加载更多」', () => {
    expect(isOpOnlyAutoLoadCapped({ ...input, autoFetches: OP_ONLY_MAX_AUTO_FETCHES })).toBe(true);
    expect(isOpOnlyAutoLoadCapped({ ...input, autoFetches: 2 })).toBe(false);
    expect(
      isOpOnlyAutoLoadCapped({
        ...input,
        autoFetches: OP_ONLY_MAX_AUTO_FETCHES,
        hasNextPage: false,
      }),
    ).toBe(false);
    expect(
      isOpOnlyAutoLoadCapped({
        ...input,
        autoFetches: OP_ONLY_MAX_AUTO_FETCHES,
        rowCount: OP_ONLY_MIN_ROWS,
      }),
    ).toBe(false);
  });
});
