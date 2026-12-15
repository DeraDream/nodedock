import {
  sanitizeReadingPositions,
  upsertMaxSeenFloor,
  upsertReadingPosition,
} from '@/store/readingPosition';
import {
  computeNewReplyCount,
  findDividerFloor,
  getReadingDivider,
  maxVisibleFloor,
} from '@/utils/readingProgress';

describe('新回复数计算', () => {
  it('当前回复数大于上次看到的最大楼层时，差值就是新回复数', () => {
    expect(computeNewReplyCount(20, 25)).toBe(5);
    expect(computeNewReplyCount(20, 21)).toBe(1);
  });

  it('没有新回复、回复被删减、不知道上次位置时为 0', () => {
    expect(computeNewReplyCount(20, 20)).toBe(0);
    expect(computeNewReplyCount(20, 18)).toBe(0);
    expect(computeNewReplyCount(null, 50)).toBe(0);
    expect(computeNewReplyCount(undefined, 50)).toBe(0);
    expect(computeNewReplyCount(0, 50)).toBe(0);
  });
});

describe('分界线位置', () => {
  it('插在第一条楼层大于上次最大楼层的回复之前', () => {
    expect(findDividerFloor([1, 2, 3, 4, 5], 3)).toBe(4);
    expect(findDividerFloor([18, 19, 20, 21, 22], 20)).toBe(21);
  });

  it('楼层有空缺时取下一个存在的楼层', () => {
    expect(findDividerFloor([1, 2, 5, 6], 3)).toBe(5);
  });

  it('新回复还没加载到时没有位置，但仍给出新回复数和跳转目标', () => {
    expect(findDividerFloor([1, 2, 3], 3)).toBeNull();
    expect(
      getReadingDivider({ maxSeenFloor: 3, totalReplies: 30, floors: [1, 2, 3], opOnly: false }),
    ).toEqual({ count: 27, dividerFloor: null, firstNewFloor: 4 });
  });

  it('已加载时返回分界线楼层', () => {
    expect(
      getReadingDivider({
        maxSeenFloor: 10,
        totalReplies: 13,
        floors: [9, 10, 11, 12, 13],
        opOnly: false,
      }),
    ).toEqual({ count: 3, dividerFloor: 11, firstNewFloor: 11 });
  });
});

describe('第一次打开、旧格式数据、只看楼主', () => {
  const floors = [1, 2, 3, 4, 5];

  it('第一次打开（没有记录）不显示分界线', () => {
    expect(
      getReadingDivider({ maxSeenFloor: null, totalReplies: 5, floors, opOnly: false }),
    ).toBeNull();
  });

  it('只看楼主模式下不显示分界线', () => {
    expect(
      getReadingDivider({ maxSeenFloor: 2, totalReplies: 5, floors, opOnly: true }),
    ).toBeNull();
    expect(
      getReadingDivider({ maxSeenFloor: 2, totalReplies: 5, floors, opOnly: false }),
    ).not.toBeNull();
  });

  it('没有新回复时不显示', () => {
    expect(
      getReadingDivider({ maxSeenFloor: 5, totalReplies: 5, floors, opOnly: false }),
    ).toBeNull();
  });

  it('旧格式数据（只有楼层号）照常读取，没有 maxFloor，不显示分界线', () => {
    const map = sanitizeReadingPositions({ 7: { floor: 12, updatedAt: 100 } });
    expect(map).toEqual({ 7: { floor: 12, updatedAt: 100 } });
    expect(map['7'].maxFloor).toBeUndefined();
    expect(
      getReadingDivider({
        maxSeenFloor: map['7'].maxFloor,
        totalReplies: 40,
        floors,
        opOnly: false,
      }),
    ).toBeNull();
  });
});

describe('阅读位置存储：maxFloor 与旧格式兼容', () => {
  it('新格式读取：保留 maxFloor；只有 maxFloor 的记录（从头读）不会丢失', () => {
    expect(
      sanitizeReadingPositions({
        1: { floor: 5, updatedAt: 1, maxFloor: 9 },
        2: { floor: 0, updatedAt: 2, maxFloor: 4 },
        3: { floor: 0, updatedAt: 3 },
        4: { floor: 6, updatedAt: 4, maxFloor: 'x' },
      }),
    ).toEqual({
      1: { floor: 5, updatedAt: 1, maxFloor: 9 },
      2: { floor: 0, updatedAt: 2, maxFloor: 4 },
      4: { floor: 6, updatedAt: 4 },
    });
  });

  it('更新阅读位置时保留 maxFloor；回到顶部只清掉 floor，不丢 maxFloor', () => {
    const start = { 1: { floor: 5, updatedAt: 1, maxFloor: 9 } };
    expect(upsertReadingPosition(start, 1, 7, 50)).toEqual({
      1: { floor: 7, updatedAt: 50, maxFloor: 9 },
    });
    expect(upsertReadingPosition(start, 1, 0, 60)).toEqual({
      1: { floor: 0, updatedAt: 60, maxFloor: 9 },
    });
    // 没有 maxFloor 的旧记录仍然是删除
    expect(upsertReadingPosition({ 2: { floor: 5, updatedAt: 1 } }, 2, 0, 60)).toEqual({});
  });

  it('记录最大楼层：只增不减，保留已有楼层，旧记录升级时不丢 floor', () => {
    let map = upsertMaxSeenFloor({ 1: { floor: 5, updatedAt: 1 } }, 1, 12, 100);
    expect(map).toEqual({ 1: { floor: 5, updatedAt: 100, maxFloor: 12 } });
    const same = upsertMaxSeenFloor(map, 1, 8, 200);
    expect(same).toBe(map);
    map = upsertMaxSeenFloor(map, 1, 20, 300);
    expect(map['1'].maxFloor).toBe(20);
    expect(upsertMaxSeenFloor({}, 9, 3, 1)).toEqual({ 9: { floor: 0, updatedAt: 1, maxFloor: 3 } });
  });
});

describe('maxVisibleFloor', () => {
  it('取屏幕上可见楼层的最大值', () => {
    expect(maxVisibleFloor([3, 8, 5])).toBe(8);
    expect(maxVisibleFloor([])).toBeNull();
    expect(maxVisibleFloor([0, -1])).toBeNull();
  });
});
