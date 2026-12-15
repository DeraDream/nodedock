import {
  isDraftEmpty,
  MAX_REPLY_DRAFTS,
  REPLY_DRAFT_TTL_MS,
  sanitizeReplyDrafts,
  sanitizeTopicDraft,
  upsertReplyDraft,
} from '@/store/drafts';
import { sanitizeReadingPositions, upsertReadingPosition } from '@/store/readingPosition';
import { parseFloorInput, parseNodeSeekTopicLink } from '@/utils/nodeseekLinks';
import {
  compileTitleFilters,
  sanitizeTitleFilterRules,
  validateTitleFilterPattern,
} from '@/utils/titleFilter';

describe('标题正则屏蔽', () => {
  it('校验规则', () => {
    expect(validateTitleFilterPattern('抽奖|开奖')).toBeNull();
    expect(validateTitleFilterPattern('  ')).toBe('规则不能为空');
    expect(validateTitleFilterPattern('(未闭合')).toMatch(/^正则无效/);
    expect(validateTitleFilterPattern('a'.repeat(201))).toMatch(/200/);
  });

  it('预编译后跳过无效规则，忽略大小写', () => {
    const filter = compileTitleFilters([
      { pattern: 'giveaway', createdAt: 1 },
      { pattern: '[坏的', createdAt: 2 },
      { pattern: '^出.*VPS', createdAt: 3 },
    ]);
    expect(filter.activeCount).toBe(2);
    expect(filter.invalidPatterns).toEqual(['[坏的']);
    expect(filter.test('GiveAway 活动')).toBe(true);
    expect(filter.test('出一台 vps')).toBe(true);
    expect(filter.test('求购 VPS')).toBe(false);
    expect(filter.test(undefined)).toBe(false);
  });

  it('多次调用 test 结果稳定（没有 lastIndex 副作用）', () => {
    const filter = compileTitleFilters([{ pattern: 'abc', createdAt: 0 }]);
    expect([filter.test('abc'), filter.test('abc'), filter.test('abc')]).toEqual([
      true,
      true,
      true,
    ]);
  });

  it('没有规则时永不屏蔽', () => {
    expect(compileTitleFilters([]).test('任何标题')).toBe(false);
  });

  it('清洗存储数据：去重、去空', () => {
    expect(
      sanitizeTitleFilterRules([
        { pattern: ' a ', createdAt: 1 },
        { pattern: 'a', createdAt: 2 },
        { pattern: '' },
        null,
        'x',
      ]),
    ).toEqual([{ pattern: 'a', createdAt: 1 }]);
    expect(sanitizeTitleFilterRules('oops')).toEqual([]);
  });
});

describe('帖子链接识别', () => {
  it.each([
    ['https://www.nodeseek.com/post-123-1', 123, undefined],
    ['看看 nodeseek.com/post-456-2#15 这个', 456, 15],
    ['https://nodeseek.com/t/789', 789, undefined],
  ])('%s', (text, id, floor) => {
    const link = parseNodeSeekTopicLink(text);
    expect(link?.topicId).toBe(id);
    expect(link?.floor).toBe(floor);
  });

  it('不识别其它站点', () => {
    expect(parseNodeSeekTopicLink('https://example.com/post-1-1')).toBeNull();
    expect(parseNodeSeekTopicLink('https://notnodeseek.com.evil/post-1-1')).toBeNull();
    expect(parseNodeSeekTopicLink('')).toBeNull();
  });

  it('解析楼层输入', () => {
    expect(parseFloorInput('12')).toBe(12);
    expect(parseFloorInput(' #8 ')).toBe(8);
    expect(parseFloorInput('abc')).toBeNull();
    expect(parseFloorInput('-1')).toBeNull();
  });
});

describe('阅读位置', () => {
  it('写入、删除并按最近时间裁剪', () => {
    let map = upsertReadingPosition({}, 1, 10, 100, 2);
    map = upsertReadingPosition(map, 2, 20, 200, 2);
    map = upsertReadingPosition(map, 3, 30, 300, 2);
    expect(Object.keys(map).sort()).toEqual(['2', '3']);
    map = upsertReadingPosition(map, 3, 0, 400, 2);
    expect(map).toEqual({ 2: { floor: 20, updatedAt: 200 } });
  });

  it('清洗存储数据', () => {
    expect(
      sanitizeReadingPositions({ 1: { floor: 5, updatedAt: 1 }, x: { floor: 1 }, 2: { floor: 0 } }),
    ).toEqual({ 1: { floor: 5, updatedAt: 1 } });
    expect(sanitizeReadingPositions(null)).toEqual({});
  });
});

describe('草稿', () => {
  it('空草稿视为不存在', () => {
    expect(isDraftEmpty({ title: ' ', content: '\n' })).toBe(true);
    expect(sanitizeTopicDraft({ title: '', content: '' })).toBeNull();
    expect(sanitizeTopicDraft({ title: '标题', syntax: 'weird' })).toMatchObject({
      title: '标题',
      content: '',
      syntax: 'markdown',
    });
  });

  it('回复草稿：空文本删除、超过上限裁剪、过期丢弃', () => {
    let map = upsertReplyDraft({}, 1, '你好', 10);
    expect(map['1'].text).toBe('你好');
    map = upsertReplyDraft(map, 1, '   ', 20);
    expect(map).toEqual({});

    let many = {};
    for (let i = 0; i < MAX_REPLY_DRAFTS + 5; i += 1) {
      many = upsertReplyDraft(many, i + 1, `草稿${i}`, i);
    }
    expect(Object.keys(many)).toHaveLength(MAX_REPLY_DRAFTS);
    expect(Object.keys(many)).not.toContain('1');

    const now = REPLY_DRAFT_TTL_MS + 1000;
    expect(
      sanitizeReplyDrafts(
        { 1: { text: '旧', updatedAt: 0 }, 2: { text: '新', updatedAt: now } },
        now,
      ),
    ).toEqual({ 2: { text: '新', updatedAt: now } });
  });
});
