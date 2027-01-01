import { NodeSeekApiError } from '@/api/client';
import { invalidatePostPageCache, isLotteryTopicTitle, rememberMemberUid, web } from '@/api/web';
import {
  fetchNodeSeekJsonViaWebView,
  isNodeSeekWebActionHostMounted,
} from '@/services/nodeseekWebActionBridge';

import { loadFixture } from './helpers/loadFixture';

const mockRequestWeb = jest.fn<Promise<string>, [string, unknown?]>();
const mockRequestRss = jest.fn<Promise<string>, unknown[]>();
const mockRequestJson = jest.fn<Promise<unknown>, [string, unknown?]>();
let mockHasWebSession = false;

jest.mock('@/api/client', () => {
  const actual = jest.requireActual('@/api/client');
  return {
    ...actual,
    requestWeb: (path: string, options?: unknown) => mockRequestWeb(path, options),
    requestNodeSeekJson: (path: string, options?: unknown) => mockRequestJson(path, options),
    requestNodeSeekRss: (...args: unknown[]) => mockRequestRss(...args),
    hasWebSession: () => mockHasWebSession,
  };
});

jest.mock('@/services/nodeseekWebActionBridge', () => ({
  editNodeSeekContentViaWebView: jest.fn(),
  fetchNodeSeekJsonViaWebView: jest.fn(),
  isNodeSeekWebActionHostMounted: jest.fn(() => false),
  submitCommentViaWebView: jest.fn(),
  submitNewDiscussionViaWebView: jest.fn(),
}));

const challengeError = () => new NodeSeekApiError('站点触发了安全验证', 403, 'CHALLENGE_REQUIRED');

beforeEach(() => {
  mockRequestWeb.mockReset();
  mockRequestRss.mockReset();
  mockRequestJson.mockReset();
  jest.mocked(fetchNodeSeekJsonViaWebView).mockReset();
  jest.mocked(isNodeSeekWebActionHostMounted).mockReturnValue(false);
  mockHasWebSession = false;
  rememberMemberUid('12345', 12345);
});

describe('isLotteryTopicTitle', () => {
  it.each(['周末抽奖送鸡腿', '回复抽 3 个', '抽 5 位送会员', 'Giveaway: VPS', '评论抽红包'])(
    '识别抽奖帖：%s',
    (title) => {
      expect(isLotteryTopicTitle(title)).toBe(true);
    },
  );

  it.each(['VPS 推荐', '抽象的问题', '', null])('普通标题不误判：%s', (title) => {
    expect(isLotteryTopicTitle(title)).toBe(false);
  });
});

describe('web.topics.list', () => {
  it('解析网页列表', async () => {
    mockRequestWeb.mockResolvedValueOnce(loadFixture('post-list.html'));
    const result = await web.topics.list(null, 1);
    expect(result.source).toBe('web');
    expect(result.items.map((t) => t.id)).toEqual([500001, 500002]);
  });

  it('第 1 页遇到 Cloudflare 质询时抛错，不使用 RSS', async () => {
    mockRequestWeb.mockRejectedValueOnce(challengeError());
    await expect(web.topics.list('trade', 1)).rejects.toMatchObject({ code: 'CHALLENGE_REQUIRED' });
    expect(mockRequestRss).not.toHaveBeenCalled();
  });

  it('第一页解析不到列表时提示失败，不使用 RSS', async () => {
    mockRequestWeb.mockResolvedValueOnce('<html></html>');
    await expect(web.topics.list(null, 1)).rejects.toMatchObject({ code: 'API_ERROR' });
    expect(mockRequestRss).not.toHaveBeenCalled();
  });

  it('第 2 页遇到质询时直接抛错，不回退', async () => {
    mockRequestWeb.mockRejectedValueOnce(challengeError());
    await expect(web.topics.list(null, 2)).rejects.toMatchObject({ code: 'CHALLENGE_REQUIRED' });
    expect(mockRequestRss).not.toHaveBeenCalled();
  });
});

describe('web.topics.detail / replies', () => {
  it('同一页的详情与回复共用一次请求', async () => {
    mockRequestWeb.mockResolvedValue(loadFixture('post-page-1.html'));
    const [detail, replies] = await Promise.all([
      web.topics.detail(500001),
      web.topics.replies(500001, 1),
    ]);
    expect(mockRequestWeb).toHaveBeenCalledTimes(1);
    expect(mockRequestWeb.mock.calls[0][0]).toBe('/post-500001-1');
    expect(detail.title).toBe('VPS 推荐 & 测评');
    expect(replies.items).toHaveLength(2);
  });

  it('取消主楼请求不会中断共用的评论页请求', async () => {
    invalidatePostPageCache(500001);
    let resolvePage!: (html: string) => void;
    let requestSignal: AbortSignal | undefined;
    mockRequestWeb.mockImplementationOnce((_path, options) => {
      requestSignal = (options as { signal?: AbortSignal } | undefined)?.signal;
      return new Promise<string>((resolve, reject) => {
        resolvePage = resolve;
        requestSignal?.addEventListener('abort', () => {
          const error = new Error('aborted');
          error.name = 'AbortError';
          reject(error);
        });
      });
    });
    const controller = new AbortController();
    const detail = web.topics.detail(500001, controller.signal);
    const replies = web.topics.replies(500001, 1);
    const cancelled = expect(detail).rejects.toMatchObject({ name: 'AbortError' });
    controller.abort();
    await cancelled;
    expect(requestSignal?.aborted).toBe(false);
    resolvePage(loadFixture('post-page-1.html'));
    expect((await replies).items).toHaveLength(2);
    expect(mockRequestWeb).toHaveBeenCalledTimes(1);
    invalidatePostPageCache();
  });

  it('所有调用方取消后终止请求，之后可重新请求', async () => {
    invalidatePostPageCache(500001);
    let requestSignal: AbortSignal | undefined;
    mockRequestWeb.mockImplementationOnce((_path, options) => {
      requestSignal = (options as { signal?: AbortSignal } | undefined)?.signal;
      return new Promise<string>((_resolve, reject) => {
        requestSignal?.addEventListener('abort', () => {
          const error = new Error('aborted');
          error.name = 'AbortError';
          reject(error);
        });
      });
    });
    const controller = new AbortController();
    const detail = web.topics.detail(500001, controller.signal);
    const cancelled = expect(detail).rejects.toMatchObject({ name: 'AbortError' });
    controller.abort();
    await cancelled;
    expect(requestSignal?.aborted).toBe(true);
    mockRequestWeb.mockResolvedValueOnce(loadFixture('post-page-1.html'));
    expect((await web.topics.detail(500001)).id).toBe(500001);
    expect(mockRequestWeb).toHaveBeenCalledTimes(2);
    invalidatePostPageCache();
  });

  it('强制刷新遇到质询时不使用旧 RSS 摘要冒充详情', async () => {
    invalidatePostPageCache(500004);
    mockRequestWeb.mockRejectedValueOnce(challengeError());
    await expect(web.topics.detail(500004)).rejects.toMatchObject({ code: 'CHALLENGE_REQUIRED' });
    expect(mockRequestRss).not.toHaveBeenCalled();
    invalidatePostPageCache();
  });

  it('游客遇到质询时不使用 RSS 兜底主题摘要', async () => {
    invalidatePostPageCache(500004);
    mockRequestWeb.mockRejectedValueOnce(challengeError());
    await expect(web.topics.detail(500004)).rejects.toMatchObject({ code: 'CHALLENGE_REQUIRED' });
    expect(mockRequestRss).not.toHaveBeenCalled();
  });
});

describe('known member UID', () => {
  it('fetches a profile by explicit UID without a username lookup', async () => {
    mockRequestWeb.mockRejectedValue(new Error('unavailable'));
    mockRequestJson.mockResolvedValue({
      success: true,
      detail: { member_id: 44153, member_name: 'Blinker', rank: 3, coin: 1154 },
    });

    const member = await web.members.get('44153', {
      identifierType: 'uid',
      includeProfileDetail: true,
    });
    expect(member).toMatchObject({ id: 44153, username: 'Blinker', rank: 3, coin: 1154 });
    expect(mockRequestWeb).toHaveBeenCalledWith('/space/44153', expect.anything());
    expect(mockRequestJson).toHaveBeenCalledTimes(1);
    expect(mockRequestJson).toHaveBeenCalledWith(
      '/api/account/getInfo/44153?readme=1',
      expect.anything(),
    );
  });

  it('uses the UID from a connection without searching for the username', async () => {
    rememberMemberUid('Blinker', 44153);
    mockRequestWeb.mockRejectedValue(new Error('unavailable'));
    mockRequestJson.mockResolvedValue({
      success: true,
      detail: { member_id: 44153, member_name: 'Blinker', rank: 3, coin: 88 },
    });

    const member = await web.members.get('Blinker', { includeProfileDetail: true });
    expect(member).toMatchObject({ id: 44153, username: 'Blinker', rank: 3, coin: 88 });
    expect(mockRequestWeb).toHaveBeenCalledWith('/space/44153', expect.anything());
    expect(mockRequestJson).toHaveBeenCalledWith(
      '/api/account/getInfo/44153?readme=1',
      expect.anything(),
    );
  });
});

describe('numeric usernames', () => {
  it('resolves the exact username to its UID for profile, topics and replies', async () => {
    mockRequestWeb.mockRejectedValue(new Error('unavailable'));
    mockRequestJson.mockImplementation(async (path) => {
      if (path === '/api/account/find/114514')
        return { success: true, memberList: [{ member_id: 702, member_name: '114514' }] };
      if (path === '/api/account/getInfo/702?readme=1')
        return {
          success: true,
          detail: { member_id: 702, member_name: '114514', nPost: 369, nComment: 6067, roles: [] },
        };
      if (path === '/api/content/list-discussions?uid=702&page=1')
        return { success: true, discussions: [] };
      if (path === '/api/content/list-comments?uid=702&page=1')
        return { success: true, comments: [] };
      throw new Error(`unexpected ${path}`);
    });
    const member = await web.members.get('114514', { includeProfileDetail: true });
    expect(member).toMatchObject({ id: 702, username: '114514', nPost: 369, nComment: 6067 });
    await web.topics.byUsername('114514');
    await web.members.replies('114514');
    expect(mockRequestJson.mock.calls.map(([path]) => path)).not.toContain(
      '/api/account/getInfo/114514?readme=1',
    );
    expect(mockRequestJson).toHaveBeenCalledWith(
      '/api/content/list-comments?uid=702&page=1',
      expect.anything(),
    );
  });

  it('does not guess a UID when an all-digit username cannot be resolved', async () => {
    mockRequestWeb.mockRejectedValue(new Error('unavailable'));
    mockRequestJson.mockResolvedValue({ success: true, memberList: [] });
    const member = await web.members.get('9988776655', { includeProfileDetail: true });
    expect(member.id).toBe(0);
    expect(mockRequestJson.mock.calls.map(([path]) => path)).not.toContain(
      '/api/account/getInfo/9988776655?readme=1',
    );
  });
});

describe('web.topics.byUsername', () => {
  it('keeps pagination available after a short non-empty page, until an empty page', async () => {
    mockRequestJson
      .mockResolvedValueOnce({
        success: true,
        discussions: Array.from({ length: 15 }, (_, i) => ({
          post_id: i + 1,
          title: `主题 ${i + 1}`,
        })),
      })
      .mockResolvedValueOnce({ success: true, discussions: [{ post_id: 16, title: '较早主题' }] })
      .mockResolvedValueOnce({ success: true, discussions: [] });
    const first = await web.topics.byUsername('12345', 1);
    const second = await web.topics.byUsername('12345', 2);
    const last = await web.topics.byUsername('12345', 3);
    expect(first.items).toHaveLength(15);
    expect(first.hasMore).toBe(true);
    expect(second.hasMore).toBe(true);
    expect(last.hasMore).toBe(false);
    expect(mockRequestJson).toHaveBeenNthCalledWith(
      2,
      '/api/content/list-discussions?uid=12345&page=2',
      expect.anything(),
    );
  });

  it('reports API failures and malformed payloads instead of showing an empty list', async () => {
    mockRequestJson.mockResolvedValueOnce({ success: false, message: '请先登录' });
    await expect(web.topics.byUsername('12345')).rejects.toThrow('请先登录');
    mockRequestJson.mockResolvedValueOnce({ success: true });
    await expect(web.topics.byUsername('12345')).rejects.toThrow('用户主题数据格式异常');
  });
});

describe('web.members replies and favorites', () => {
  it('keeps reply pages with 15 records, including a floor-zero main post', async () => {
    mockRequestJson
      .mockResolvedValueOnce({
        success: true,
        comments: Array.from({ length: 15 }, (_, i) => ({
          post_id: 100,
          title: 'topic',
          floor_id: i,
          text: `reply ${i}`,
        })),
      })
      .mockResolvedValueOnce({ success: true, comments: [] });
    const first = await web.members.replies('12345', 1);
    const last = await web.members.replies('12345', 2);
    expect(first.items).toHaveLength(15);
    expect(first.items[0]).toMatchObject({ id: '100_0', floor: 0 });
    expect(first.hasMore).toBe(true);
    expect(last.hasMore).toBe(false);
    expect(mockRequestJson).toHaveBeenNthCalledWith(
      2,
      '/api/content/list-comments?uid=12345&page=2',
      expect.anything(),
    );
  });

  it('returns the 15 / 7 collection pages without treating page 1 as the end', async () => {
    mockRequestJson
      .mockResolvedValueOnce({
        success: true,
        collections: Array.from({ length: 15 }, (_, i) => ({ post_id: i + 1, title: 'topic' })),
      })
      .mockResolvedValueOnce({
        success: true,
        collections: Array.from({ length: 7 }, (_, i) => ({ post_id: i + 16, title: 'topic' })),
      });
    const first = await web.members.favoriteTopics(1);
    const second = await web.members.favoriteTopics(2);
    expect(first.items).toHaveLength(15);
    expect(first.items[0]).toMatchObject({ repliesUnknown: true });
    expect(first.hasMore).toBe(true);
    expect(second.items).toHaveLength(7);
    expect(second.hasMore).toBe(true);
    expect(mockRequestJson).toHaveBeenNthCalledWith(
      2,
      '/api/statistics/list-collection?page=2',
      expect.anything(),
    );
  });

  it('reports failed or malformed replies and favorites instead of marking them complete', async () => {
    mockRequestJson.mockResolvedValueOnce({ success: false, message: '用户回复不可见' });
    await expect(web.members.replies('12345')).rejects.toThrow('用户回复不可见');
    mockRequestJson.mockResolvedValueOnce({ success: true });
    await expect(web.members.favoriteTopics()).rejects.toThrow('收藏数据格式异常');
  });
});

describe('web.topics.dislike', () => {
  it('posts the main comment ID and returns optional server counts', async () => {
    mockRequestWeb.mockResolvedValue(loadFixture('post-page-1.html'));
    mockRequestJson.mockResolvedValueOnce({ success: true, current: 8, coin: 42 });
    const result = await web.topics.dislike(880001, 'csrf');
    expect(mockRequestJson).toHaveBeenCalledWith(
      '/api/statistics/dislike',
      expect.objectContaining({
        method: 'POST',
        csrfTokenOverride: 'csrf',
        body: { commentId: 9000001, action: 'add' },
      }),
    );
    expect(result).toEqual({ current: 8, coin: 42 });
  });

  it('uses the authenticated WebView bridge when available', async () => {
    mockRequestWeb.mockResolvedValue(loadFixture('post-page-1.html'));
    jest.mocked(isNodeSeekWebActionHostMounted).mockReturnValue(true);
    jest.mocked(fetchNodeSeekJsonViaWebView).mockResolvedValueOnce({ success: true, current: 2 });
    await expect(web.topics.dislike(880004)).resolves.toEqual({ current: 2, coin: undefined });
    expect(fetchNodeSeekJsonViaWebView).toHaveBeenCalledWith(
      expect.objectContaining({
        apiPath: '/api/statistics/dislike',
        method: 'POST',
        body: { commentId: 9000001, action: 'add' },
      }),
    );
    expect(mockRequestJson).not.toHaveBeenCalled();
  });

  it('does not treat unsuccessful or missing responses as success', async () => {
    mockRequestWeb.mockResolvedValue(loadFixture('post-page-1.html'));
    mockRequestJson.mockResolvedValueOnce({ success: false, message: '不能反对' });
    await expect(web.topics.dislike(880002, 'csrf')).rejects.toThrow('不能反对');
    mockRequestJson.mockResolvedValueOnce({});
    await expect(web.topics.dislike(880002, 'csrf')).rejects.toThrow('反对操作失败');
  });

  it('allows success with missing optional response fields', async () => {
    mockRequestWeb.mockResolvedValue(loadFixture('post-page-1.html'));
    mockRequestJson.mockResolvedValueOnce({ success: true });
    await expect(web.topics.dislike(880003, 'csrf')).resolves.toEqual({
      current: undefined,
      coin: undefined,
    });
  });
});

describe('web topic reactions', () => {
  it.each([false, true])(
    'requires explicit success for topic and reply reactions (WebView: %s)',
    async (bridge) => {
      mockRequestWeb.mockResolvedValue(loadFixture('post-page-1.html'));
      jest.mocked(isNodeSeekWebActionHostMounted).mockReturnValue(bridge);
      const response = bridge ? jest.mocked(fetchNodeSeekJsonViaWebView) : mockRequestJson;
      response.mockResolvedValueOnce({
        success: false,
        message: '该评论创建于7天前，无法进行点赞操作',
      });
      await expect(web.topics.thank(880010, 'csrf', 'upvote')).rejects.toThrow('该评论创建于7天前');
      response.mockResolvedValueOnce({});
      await expect(web.topics.thankReply(880010, 9000002, 'csrf', 'upvote')).rejects.toThrow(
        '未收到服务器成功确认',
      );
      response.mockResolvedValueOnce({ success: true });
      await expect(
        web.topics.thankReply(880010, 9000002, 'csrf', 'upvote'),
      ).resolves.toBeUndefined();
    },
  );
});

describe('web.search.topics', () => {
  it('频道与分页参数随搜索请求发送，全部频道不带 category', async () => {
    mockRequestWeb.mockResolvedValue(loadFixture('post-list.html'));
    await web.search.topics('jps', 1, 'sumup', undefined, 'info');
    expect(mockRequestWeb.mock.calls[0][0]).toBe('/search?q=jps&category=info');
    await web.search.topics('jps', 2, 'sumup', undefined, 'info');
    expect(mockRequestWeb.mock.calls[1][0]).toBe('/search?q=jps&category=info&page=2');
    await web.search.topics('jps');
    expect(mockRequestWeb.mock.calls[2][0]).toBe('/search?q=jps');
  });
  it('空关键词不发请求', async () => {
    const result = await web.search.topics('   ');
    expect(result.items).toEqual([]);
    expect(mockRequestWeb).not.toHaveBeenCalled();
  });

  it('官网提示搜索词太短时展示对应错误', async () => {
    mockRequestWeb.mockResolvedValueOnce('<html><body>搜索词太短 😭</body></html>');
    await expect(web.search.topics('a')).rejects.toMatchObject({
      message: '搜索词太短',
      status: 404,
    });
  });

  it('官网返回空搜索结果时不视为错误', async () => {
    mockRequestWeb.mockResolvedValueOnce(
      '<html><body>未找到有效帖子，请更换搜索词后重试</body></html>',
    );
    await expect(web.search.topics('asdas')).resolves.toMatchObject({ items: [], hasMore: false });
  });

  it('其他 404 仍然原样报错', async () => {
    const error = new NodeSeekApiError('请求失败 (404)', 404, 'API_ERROR');
    mockRequestWeb.mockRejectedValueOnce(error);
    await expect(web.search.topics('asdas')).rejects.toBe(error);
  });

  it('质询时不在 RSS 中搜索', async () => {
    mockRequestWeb.mockRejectedValueOnce(challengeError());
    await expect(web.search.topics('vps')).rejects.toMatchObject({ code: 'CHALLENGE_REQUIRED' });
    expect(mockRequestRss).not.toHaveBeenCalled();
  });
});
