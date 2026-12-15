import {
  buildTopicLinkParams,
  getSearchTopicLinkTarget,
  parseFloorParam,
} from '@/utils/searchTopicLink';

describe('getSearchTopicLinkTarget', () => {
  it('帖子链接：返回主题，文字为「打开帖子 #123」', () => {
    expect(getSearchTopicLinkTarget('https://www.nodeseek.com/post-123-1')).toEqual({
      topicId: 123,
      floor: undefined,
      label: '打开帖子 #123',
    });
    expect(getSearchTopicLinkTarget('  nodeseek.com/post-456-2  ')?.topicId).toBe(456);
  });

  it('带楼层链接：返回楼层，文字为「打开帖子 #123 的 #45 楼」', () => {
    expect(getSearchTopicLinkTarget('https://www.nodeseek.com/post-123-1#45')).toEqual({
      topicId: 123,
      floor: 45,
      label: '打开帖子 #123 的 #45 楼',
    });
  });

  it('普通文字：返回 null', () => {
    expect(getSearchTopicLinkTarget('nodeseek')).toBeNull();
    expect(getSearchTopicLinkTarget('123')).toBeNull();
    expect(getSearchTopicLinkTarget('')).toBeNull();
    expect(getSearchTopicLinkTarget('看看 https://www.nodeseek.com/post-123-1')).toBeNull();
  });

  it('非 NodeSeek 链接：返回 null', () => {
    expect(getSearchTopicLinkTarget('https://www.v2ex.com/t/123')).toBeNull();
    expect(getSearchTopicLinkTarget('https://example.com/post-123-1')).toBeNull();
    expect(getSearchTopicLinkTarget('https://nodeseek.com.example.com/post-123-1')).toBeNull();
  });
});

describe('buildTopicLinkParams / parseFloorParam', () => {
  it('带楼层时附上 floor 参数', () => {
    expect(buildTopicLinkParams({ topicId: 123, label: '' })).toEqual({ id: '123' });
    expect(buildTopicLinkParams({ topicId: 123, floor: 45, label: '' })).toEqual({
      id: '123',
      floor: '45',
    });
  });

  it('解析 floor 参数，无效时返回 null', () => {
    expect(parseFloorParam('45')).toBe(45);
    expect(parseFloorParam(undefined)).toBeNull();
    expect(parseFloorParam('0')).toBeNull();
    expect(parseFloorParam('abc')).toBeNull();
  });
});
