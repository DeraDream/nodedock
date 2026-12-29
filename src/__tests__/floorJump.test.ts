import { parseNodeSeekPostPageHtml } from '@/api/parsers';
import { computeActiveReadingFloor } from '@/components/topic-detail/useReadingPosition';
import {
  decideRestore,
  findRowIndexForFloor,
  fetchDelayMs,
  getLoadErrorKind,
  isOpOnlyAutoLoadCapped,
  JUMP_FETCH_SPACING_MS,
  MAX_JUMP_PAGE_FETCHES,
  OP_ONLY_FETCH_SPACING_MS,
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
  it('自动加载间隔不少于 600ms', () => {
    expect(JUMP_FETCH_SPACING_MS).toBeGreaterThanOrEqual(600);
    expect(OP_ONLY_FETCH_SPACING_MS).toBeGreaterThanOrEqual(600);
  });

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

  it('等待刷新后再判断目标楼层，精确链接不跳到其他楼层', () => {
    expect(
      planJumpStep({
        ...base,
        floors: [8, 9],
        targetFloor: 10,
        hasNextPage: false,
        isFetching: true,
        exactOnly: true,
      }),
    ).toEqual({ type: 'idle' });
    expect(
      planJumpStep({
        ...base,
        floors: [8, 9, 10],
        targetFloor: 10,
        hasNextPage: false,
        exactOnly: true,
      }),
    ).toEqual({ type: 'scroll', index: 2 });
    expect(
      planJumpStep({
        ...base,
        floors: [8, 9, 11],
        targetFloor: 10,
        hasNextPage: false,
        exactOnly: true,
      }),
    ).toEqual({ type: 'give-up', reason: 'end' });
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
    expect(planJumpStep({ ...base, hasError: true })).toEqual({ type: 'give-up', reason: 'error' });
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
    // 楼中楼模式下楼层非单调递增时优先精确匹配，不误跳到前面楼层号更大的子回复
    expect(findRowIndexForFloor([1, 8, 2, 5, 3], 5)).toBe(3);
    expect(decideRestore([1, 2, 3, 4, 5], 4)).toBe('jump');
    expect(decideRestore([1, 2, 3, 4, 5], 120)).toBe('prompt');
    expect(decideRestore([1, 2, 3], 1)).toBe('none');
    expect(decideRestore([1, 2, 3], 0)).toBe('none');
    expect(decideRestore([1, 2, 3], null)).toBe('none');
  });
});

describe('computeActiveReadingFloor（按导航栏下沿实际坐标计算当前阅读楼层）', () => {
  const floors = [1, 2, 3, 4, 5];
  // 每层高 100pt：index 0 -> [0, 100), index 1 -> [100, 200), index 2 -> [200, 300)...
  const pos = (i: number) => i * 100;
  const size = () => 100;

  it('主楼仍在导航栏下方时返回 0（视为从头阅读）', () => {
    expect(
      computeActiveReadingFloor({
        scrolledY: 0,
        headerHeight: 400,
        floors,
        startIndex: 0,
        endIndex: 4,
        positionAtIndex: pos,
        sizeAtIndex: size,
      }),
    ).toBe(0);
    expect(
      computeActiveReadingFloor({
        scrolledY: 350,
        headerHeight: 400,
        floors,
        startIndex: 0,
        endIndex: 4,
        positionAtIndex: pos,
        sizeAtIndex: size,
      }),
    ).toBe(0);
  });

  it('排除藏在半透明导航栏后面的上一楼，精准返回导航栏下沿正在读的楼层', () => {
    // 主楼高 400pt，滚到 scrolledY = 600pt 时，导航栏正下沿恰好是 index 2（#3 楼，起点 400 + 200 = 600）
    // 此时 #2 楼（400 + 100..200）已完全藏在导航栏后面，不应误记为 #2
    expect(
      computeActiveReadingFloor({
        scrolledY: 600,
        headerHeight: 400,
        floors,
        startIndex: 0,
        endIndex: 4,
        positionAtIndex: pos,
        sizeAtIndex: size,
      }),
    ).toBe(3);

    // #3 楼只剩最后 15pt 露在导航栏下方（小于 24pt 阈值）时，算作正在读下一楼 #4
    expect(
      computeActiveReadingFloor({
        scrolledY: 685,
        headerHeight: 400,
        floors,
        startIndex: 1,
        endIndex: 4,
        positionAtIndex: pos,
        sizeAtIndex: size,
      }),
    ).toBe(4);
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

describe('出错时立即停止（频率限制 / 验证）', () => {
  it('getLoadErrorKind 区分错误类型', () => {
    expect(getLoadErrorKind(null)).toBeNull();
    expect(getLoadErrorKind(undefined)).toBeNull();
    expect(getLoadErrorKind({ code: 'RATE_LIMITED' })).toBe('rate-limited');
    expect(getLoadErrorKind({ code: 'CHALLENGE_REQUIRED' })).toBe('challenge');
    expect(getLoadErrorKind({ code: 'NETWORK_ERROR', message: '请求超时（18s）' })).toBe('timeout');
    expect(getLoadErrorKind(new Error('boom'))).toBe('other');
  });

  it('出错后不再发请求，即使间隔已满足、还有下一页、没达到上限', () => {
    const step = planJumpStep({ ...base, hasError: true, fetches: 1, lastFetchAt: 0 });
    expect(step).toEqual({ type: 'give-up', reason: 'error' });
  });

  it('出错时如果目标楼层已经加载，仍然可以滚动过去', () => {
    expect(planJumpStep({ ...base, hasError: true, targetFloor: 3 })).toEqual({
      type: 'scroll',
      index: 2,
    });
  });
});

describe('fetchDelayMs', () => {
  it('第一次请求立即执行，之后按间隔等待', () => {
    expect(fetchDelayMs(1000, 0, 700)).toBe(0);
    expect(fetchDelayMs(1000, 800, 700)).toBe(500);
    expect(fetchDelayMs(1600, 800, 700)).toBe(0);
  });
});

describe('长帖目标页一步直达与双向翻页（例如 post-1146932-12 #114 楼）', () => {
  it('从第 1 页跳 #114 楼时直接定位到第 12 页（1 次请求，不逐页连爬 12 页）', () => {
    const step = planJumpStep({
      ...base,
      floors: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
      targetFloor: 114,
      firstLoadedPage: 1,
      lastLoadedPage: 1,
      totalPages: 15,
      commentsPerPage: 10,
      allowPageJump: true,
    });
    expect(step).toEqual({ type: 'jump-page', page: 12 });
  });

  it('相邻下一页（#15 楼在第 2 页）直接向后续接，不丢弃第 1 页上下文', () => {
    const step = planJumpStep({
      ...base,
      floors: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
      targetFloor: 15,
      firstLoadedPage: 1,
      lastLoadedPage: 1,
      totalPages: 15,
      commentsPerPage: 10,
      allowPageJump: true,
    });
    expect(step).toEqual({ type: 'fetch' });
  });

  it('锚定在第 12 页（#111~#120）向前跳 #108 楼拉上一页，跳 #25 楼一步直达第 3 页', () => {
    const page12Floors = [111, 112, 113, 114, 115, 116, 117, 118, 119, 120];
    expect(
      planJumpStep({
        ...base,
        floors: page12Floors,
        targetFloor: 108,
        hasPreviousPage: true,
        firstLoadedPage: 12,
        lastLoadedPage: 12,
        totalPages: 15,
        commentsPerPage: 10,
        allowPageJump: true,
      }),
    ).toEqual({ type: 'fetch-prev' });

    expect(
      planJumpStep({
        ...base,
        floors: page12Floors,
        targetFloor: 25,
        hasPreviousPage: true,
        firstLoadedPage: 12,
        lastLoadedPage: 12,
        totalPages: 15,
        commentsPerPage: 10,
        allowPageJump: true,
      }),
    ).toEqual({ type: 'jump-page', page: 3 });
  });
});

describe('置顶评论副本隔离（修复重复 Key 大块空白与高楼层置顶误匹配）', () => {
  it('第 1 页顶部置顶 #120 楼副本不会干扰跳 #114 楼或阅读进度恢复', () => {
    const floors = [120, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    const pinnedMask = [true, false, false, false, false, false, false, false, false, false, false];
    expect(findRowIndexForFloor(floors, 114, { pinnedMask, hasNextPage: true })).toBe(-1);
    expect(decideRestore(floors, 120, { pinnedMask, hasNextPage: true })).toBe('prompt');
    expect(
      planJumpStep({
        ...base,
        floors,
        pinnedMask,
        targetFloor: 114,
        firstLoadedPage: 1,
        lastLoadedPage: 1,
        totalPages: 15,
        commentsPerPage: 10,
        allowPageJump: true,
      }),
    ).toEqual({ type: 'jump-page', page: 12 });
  });

  it('parseNodeSeekPostPageHtml 准确标记第 1 页置顶热评副本，避免与原楼层 commentId 冲突', () => {
    const tempPayload = {
      commmentPerPage: 10,
      postData: {
        postId: 1146932,
        postPage: 1,
        postPageCount: 12,
        title: '测试置顶评论长帖',
        comments: [
          { commentId: 100, floorIndex: 0, markdown: '主楼正文', poster: { uid: 1, name: 'op' } },
          {
            commentId: 15229060,
            floorIndex: 3,
            pined: true,
            markdown: '置顶展示副本',
            poster: { uid: 2, name: 'alice' },
          },
          { commentId: 101, floorIndex: 1, markdown: '1楼', poster: { uid: 3, name: 'bob' } },
          { commentId: 102, floorIndex: 2, markdown: '2楼', poster: { uid: 4, name: 'carol' } },
          {
            commentId: 15229060,
            floorIndex: 3,
            pined: true,
            markdown: '真实3楼位置',
            poster: { uid: 2, name: 'alice' },
          },
        ],
      },
    };
    const html = `<html><body><script id="temp-script">${JSON.stringify(tempPayload)}</script></body></html>`;
    const parsed = parseNodeSeekPostPageHtml(html, 1146932, 1);
    expect(parsed.repliesPage.items).toHaveLength(4);
    expect(parsed.repliesPage.items[0].id).toBe(15229060);
    expect(parsed.repliesPage.items[0].isPinnedCopy).toBe(true);
    expect(parsed.repliesPage.items[3].id).toBe(15229060);
    expect(parsed.repliesPage.items[3].isPinnedCopy).toBeUndefined();
  });

  it('parseNodeSeekPostPageHtml 独立解析主楼与回复的「点赞」与「加鸡腿」状态，避免点赞后误锁死加鸡腿', () => {
    const tempPayload = {
      commmentPerPage: 10,
      postData: {
        postId: 2001,
        postPage: 1,
        postPageCount: 1,
        title: '点赞与鸡腿独立测试',
        comments: [
          {
            commentId: 900,
            floorIndex: 0,
            markdown: '主楼',
            upvoted: true,
            liked: false,
            upvoteCount: 3,
            likeCount: 1,
            poster: { uid: 1, name: 'op' },
          },
          {
            commentId: 901,
            floorIndex: 1,
            markdown: '1楼只点了赞',
            upvoted: true,
            liked: false,
            upvoteCount: 2,
            likeCount: 0,
            poster: { uid: 2, name: 'alice' },
          },
          {
            commentId: 902,
            floorIndex: 2,
            markdown: '2楼只加了鸡腿',
            upvoted: false,
            liked: true,
            upvoteCount: 0,
            likeCount: 1,
            poster: { uid: 3, name: 'bob' },
          },
        ],
      },
    };
    const html = `<html><body><script id="temp-script">${JSON.stringify(tempPayload)}</script></body></html>`;
    const parsed = parseNodeSeekPostPageHtml(html, 2001, 1);

    expect(parsed.actionState.isThanked).toBe(true);
    expect(parsed.actionState.isUpvoted).toBe(true);
    expect(parsed.actionState.isChickenLegged).toBe(false);
    expect(parsed.actionState.upvotedReplyIds).toEqual([901]);
    expect(parsed.actionState.chickenLeggedReplyIds).toEqual([902]);

    expect(parsed.repliesPage.items[0].isLiked).toBe(true);
    expect(parsed.repliesPage.items[0].isChickenLegged).toBe(false);
    expect(parsed.repliesPage.items[1].isLiked).toBe(false);
    expect(parsed.repliesPage.items[1].isChickenLegged).toBe(true);
  });
});
