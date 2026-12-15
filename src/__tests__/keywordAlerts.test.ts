import {
  buildKeywordNotification,
  findMatchedKeyword,
  isNodeInScope,
  isTopicExcluded,
  MAX_KEYWORD_LENGTH,
  MAX_KEYWORDS,
  mergeNotifiedIds,
  needsKeywordGapFill,
  sanitizeIdList,
  sanitizeKeywords,
  sanitizeNodeScope,
  selectKeywordMatches,
  shouldRunKeywordCheck,
  splitTitleByKeywords,
  validateKeyword,
  type ExclusionRules,
  type KeywordTopic,
} from '@/utils/keywordAlerts';

const noRules: ExclusionRules = {
  blockedUsers: new Set(),
  hiddenTopicIds: new Set(),
  isTitleBlocked: () => false,
};

function topic(id: number, title: string, extra: Partial<KeywordTopic> = {}): KeywordTopic {
  return { id, title, node: { name: 'daily' }, member: { username: 'someone' }, ...extra };
}

describe('findMatchedKeyword', () => {
  it('不区分大小写，按包含匹配', () => {
    expect(findMatchedKeyword('出一台 MacBook Pro', ['macbook'])).toBe('macbook');
    expect(findMatchedKeyword('出一台 macbook pro', ['MacBook'])).toBe('MacBook');
    expect(findMatchedKeyword('出一台 iPhone', ['mac'])).toBeNull();
  });

  it('空关键词和纯空白关键词被忽略', () => {
    expect(findMatchedKeyword('任何标题', [''])).toBeNull();
    expect(findMatchedKeyword('任何标题', ['   '])).toBeNull();
    expect(findMatchedKeyword('', ['a'])).toBeNull();
    expect(findMatchedKeyword(null, ['a'])).toBeNull();
  });

  it('正则特殊字符按普通文字匹配', () => {
    expect(findMatchedKeyword('价格 (100) 元', ['(100)'])).toBe('(100)');
    expect(findMatchedKeyword('a.b 测试', ['a.b'])).toBe('a.b');
    expect(findMatchedKeyword('axb 测试', ['a.b'])).toBeNull();
    expect(findMatchedKeyword('C++ 入门', ['c++'])).toBe('c++');
    expect(findMatchedKeyword('随便', ['.*'])).toBeNull();
    expect(findMatchedKeyword('[急] 求购', ['[急]'])).toBe('[急]');
  });

  it('返回第一个命中的关键词', () => {
    expect(findMatchedKeyword('出 VPS 和 NAS', ['nas', 'vps'])).toBe('nas');
  });
});

describe('关键词校验与清洗', () => {
  it('validateKeyword 检查空、长度、数量、重复', () => {
    expect(validateKeyword('  ', [])).toBe('关键词不能为空');
    expect(validateKeyword('a'.repeat(MAX_KEYWORD_LENGTH), [])).toBeNull();
    expect(validateKeyword('a'.repeat(MAX_KEYWORD_LENGTH + 1), [])).toContain('30');
    const full = Array.from({ length: MAX_KEYWORDS }, (_, i) => 'k' + i);
    expect(validateKeyword('new', full)).toContain('30');
    expect(validateKeyword('NAS', ['nas'])).toBe('这个关键词已经添加过了');
    expect(validateKeyword(' ok ', ['nas'])).toBeNull();
  });

  it('sanitizeKeywords 去空、去重、限长、限数量', () => {
    expect(sanitizeKeywords('x')).toEqual([]);
    expect(sanitizeKeywords([' a ', 'A', '', 5, 'b', 'b'.repeat(31)])).toEqual(['a', 'b']);
    const many = Array.from({ length: 50 }, (_, i) => 'k' + i);
    expect(sanitizeKeywords(many)).toHaveLength(MAX_KEYWORDS);
  });

  it('sanitizeNodeScope / sanitizeIdList', () => {
    expect(sanitizeNodeScope([' Daily ', 'daily', '', 3])).toEqual(['daily']);
    expect(sanitizeNodeScope(null)).toEqual([]);
    expect(sanitizeIdList([1, 'x', -2, 0, 1.5, 7])).toEqual([1, 7]);
  });
});

describe('版块范围', () => {
  it('范围为空表示全部', () => {
    expect(isNodeInScope('daily', [])).toBe(true);
    expect(isNodeInScope(undefined, [])).toBe(true);
  });
  it('有范围时只放行范围内的版块，没有版块信息的不放行', () => {
    expect(isNodeInScope('Daily', ['daily', 'tech'])).toBe(true);
    expect(isNodeInScope('trade', ['daily', 'tech'])).toBe(false);
    expect(isNodeInScope(undefined, ['daily'])).toBe(false);
  });
});

describe('isTopicExcluded', () => {
  it('屏蔽用户（不区分大小写）、隐藏帖子、标题规则', () => {
    const rules: ExclusionRules = {
      blockedUsers: new Set(['spammer']),
      hiddenTopicIds: new Set([5]),
      isTitleBlocked: (title) => title.includes('广告'),
    };
    expect(isTopicExcluded(topic(1, 'x', { member: { username: 'Spammer' } }), rules)).toBe(true);
    expect(isTopicExcluded(topic(5, 'x'), rules)).toBe(true);
    expect(isTopicExcluded(topic(6, '全是广告'), rules)).toBe(true);
    expect(isTopicExcluded(topic(7, '正常'), rules)).toBe(false);
    expect(isTopicExcluded(topic(8, '正常', { member: null }), rules)).toBe(false);
  });
});

describe('selectKeywordMatches', () => {
  const base = {
    keywords: ['nas'],
    nodeScope: [] as string[],
    notifiedIds: [] as number[],
    rules: noRules,
  };

  it('第一次运行只记录基线，不通知', () => {
    const result = selectKeywordMatches({
      ...base,
      lastMaxId: null,
      topics: [topic(30, '出 NAS'), topic(20, '收 NAS')],
    });
    expect(result.isBaseline).toBe(true);
    expect(result.matches).toEqual([]);
    expect(result.newMaxId).toBe(30);
  });

  it('基线时列表为空则 newMaxId 为 0（不记录）', () => {
    const result = selectKeywordMatches({ ...base, lastMaxId: null, topics: [] });
    expect(result).toEqual({ isBaseline: true, newMaxId: 0, matches: [] });
  });

  it('只通知 ID 大于基线的命中帖子，最新的在前', () => {
    const result = selectKeywordMatches({
      ...base,
      lastMaxId: 20,
      topics: [topic(30, 'NAS 一'), topic(25, '无关'), topic(28, 'nas 二'), topic(20, 'NAS 旧')],
    });
    expect(result.isBaseline).toBe(false);
    expect(result.newMaxId).toBe(30);
    expect(result.matches.map((m) => m.topic.id)).toEqual([30, 28]);
  });

  it('没有新帖时 newMaxId 保持不变', () => {
    const result = selectKeywordMatches({ ...base, lastMaxId: 50, topics: [topic(40, 'NAS')] });
    expect(result.newMaxId).toBe(50);
    expect(result.matches).toEqual([]);
  });

  it('置顶帖不提醒', () => {
    const result = selectKeywordMatches({
      ...base,
      lastMaxId: 1,
      topics: [topic(99, 'NAS 置顶', { isPinned: true }), topic(10, 'NAS')],
    });
    expect(result.matches.map((m) => m.topic.id)).toEqual([10]);
  });

  it('已经通知过的、列表里重复的帖子不重复提醒', () => {
    const result = selectKeywordMatches({
      ...base,
      lastMaxId: 1,
      notifiedIds: [10],
      topics: [topic(10, 'NAS'), topic(11, 'NAS'), topic(11, 'NAS')],
    });
    expect(result.matches.map((m) => m.topic.id)).toEqual([11]);
  });

  it('屏蔽过滤：屏蔽用户、隐藏帖子、标题规则命中的都不提醒', () => {
    const result = selectKeywordMatches({
      ...base,
      lastMaxId: 1,
      rules: {
        blockedUsers: new Set(['bad']),
        hiddenTopicIds: new Set([12]),
        isTitleBlocked: (t) => t.includes('代购'),
      },
      topics: [
        topic(10, 'NAS', { member: { username: 'BAD' } }),
        topic(11, 'NAS 代购'),
        topic(12, 'NAS 隐藏'),
        topic(13, 'NAS 正常'),
      ],
    });
    expect(result.matches.map((m) => m.topic.id)).toEqual([13]);
    // 被过滤的帖子也算「已检查过」
    expect(result.newMaxId).toBe(13);
  });

  it('版块范围过滤', () => {
    const result = selectKeywordMatches({
      ...base,
      lastMaxId: 1,
      nodeScope: ['tech'],
      topics: [
        topic(10, 'NAS', { node: { name: 'daily' } }),
        topic(11, 'NAS', { node: { name: 'Tech' } }),
        topic(12, 'NAS', { node: null }),
      ],
    });
    expect(result.matches.map((m) => m.topic.id)).toEqual([11]);
  });
});

describe('buildKeywordNotification', () => {
  it('没有命中返回 null', () => {
    expect(buildKeywordNotification([])).toBeNull();
  });

  it('命中 1 条：标题带关键词，正文是帖子标题，路由到该帖', () => {
    const content = buildKeywordNotification([{ topic: topic(42, '出一台 NAS'), keyword: 'nas' }]);
    expect(content).toEqual({
      title: '关键词提醒：nas',
      body: '出一台 NAS',
      topicId: 42,
      route: '/topic/42',
    });
  });

  it('命中多条：标题写条数，正文最多列 3 个标题，路由到第一条', () => {
    const matches = [50, 49, 48, 47].map((id) => ({ topic: topic(id, '标题' + id), keyword: 'k' }));
    const content = buildKeywordNotification(matches);
    expect(content?.title).toBe('4 条新帖命中关键词');
    expect(content?.body).toBe('标题50\n标题49\n标题48');
    expect(content?.route).toBe('/topic/50');
  });
});

describe('shouldRunKeywordCheck / mergeNotifiedIds', () => {
  it('间隔不足 5 分钟不检查，够了才检查', () => {
    const now = 10_000_000;
    expect(shouldRunKeywordCheck(now, null)).toBe(true);
    expect(shouldRunKeywordCheck(now, 0)).toBe(true);
    expect(shouldRunKeywordCheck(now, now - 4 * 60 * 1000)).toBe(false);
    expect(shouldRunKeywordCheck(now, now - 5 * 60 * 1000)).toBe(true);
    expect(shouldRunKeywordCheck(now, now + 1000)).toBe(true);
  });

  it('mergeNotifiedIds 去重并只保留最近的 max 个', () => {
    expect(mergeNotifiedIds([1, 2, 3], [3, 4], 10)).toEqual([1, 2, 3, 4]);
    expect(mergeNotifiedIds([1, 2, 3], [4, 5], 3)).toEqual([3, 4, 5]);
  });
});

describe('splitTitleByKeywords', () => {
  it('没有关键词或没有命中时返回整段', () => {
    expect(splitTitleByKeywords('出 NAS', [])).toEqual([{ text: '出 NAS', hit: false }]);
    expect(splitTitleByKeywords('出 NAS', ['vps', ''])).toEqual([{ text: '出 NAS', hit: false }]);
  });

  it('不区分大小写，保留标题原文的大小写', () => {
    expect(splitTitleByKeywords('出 NAS 和 nas', ['Nas'])).toEqual([
      { text: '出 ', hit: false },
      { text: 'NAS', hit: true },
      { text: ' 和 ', hit: false },
      { text: 'nas', hit: true },
    ]);
  });

  it('重叠的命中合并，特殊字符按普通文字', () => {
    expect(splitTitleByKeywords('abcd', ['ab', 'bc'])).toEqual([
      { text: 'abcd'.slice(0, 3), hit: true },
      { text: 'd', hit: false },
    ]);
    expect(splitTitleByKeywords('价格(1)', ['(1)'])).toEqual([
      { text: '价格', hit: false },
      { text: '(1)', hit: true },
    ]);
  });
});

describe('needsKeywordGapFill', () => {
  const t = (id: number, isPinned = false) => ({ id, title: 't', isPinned });

  it('第一次运行或列表为空时不补拉', () => {
    expect(needsKeywordGapFill([t(5)], null)).toBe(false);
    expect(needsKeywordGapFill([], 3)).toBe(false);
  });

  it('全部比上次新（没接上）时补拉，出现旧帖就不补', () => {
    expect(needsKeywordGapFill([t(6), t(5)], 3)).toBe(true);
    expect(needsKeywordGapFill([t(6), t(3)], 3)).toBe(false);
  });

  it('置顶帖不参与判断', () => {
    expect(needsKeywordGapFill([t(1, true), t(6)], 3)).toBe(true);
    expect(needsKeywordGapFill([t(9, true)], 3)).toBe(false);
  });
});
