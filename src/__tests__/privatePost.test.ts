import { configureApiClient, registerWebViewTextFetcher, requestWeb } from '@/api/client';
import { parseNodeSeekPostPageHtml } from '@/api/parsers';
import { invalidatePostPageCache, web } from '@/api/web';

import { loadFixture } from './helpers/loadFixture';

jest.mock('@/utils/cookieBridge', () => ({
  syncWebViewCookies: jest.fn(),
  getNativeCookieHeader: jest.fn(),
}));

const message = '本帖已经被用户设为私有，您没有阅读权限';
const html = `<div id="nsk-body"><h1>${message}</h1></div>`;
const path = '/post-1155444-1';

const originalXHR = globalThis.XMLHttpRequest;

function mockResponse(status: number, responseText: string) {
  const send = jest.fn(function (this: { onload: () => void }) {
    this.onload();
  });
  globalThis.XMLHttpRequest = class {
    status = status;
    responseText = responseText;
    open = jest.fn();
    setRequestHeader = jest.fn();
    getResponseHeader = () => null;
    send = send;
  } as unknown as typeof XMLHttpRequest;
  return send;
}

afterEach(() => {
  registerWebViewTextFetcher(null);
  configureApiClient({ webSession: null });
  invalidatePostPageCache();
  globalThis.XMLHttpRequest = originalXHR;
});

it.each([403, 404, 200])('私有帖 HTTP %i：详情、首屏回复和操作状态只请求一次', async (status) => {
  const send = mockResponse(status, html);
  const [detail, replies, actions] = await Promise.all([
    web.topics.detail(1155444),
    web.topics.replies(1155444, 1),
    web.topics.actionState(1155444),
  ]);
  expect(send).toHaveBeenCalledTimes(1);
  expect(detail).toMatchObject({
    id: 1155444,
    isPrivate: true,
    isRestricted: true,
    content: message,
  });
  expect(replies).toMatchObject({ items: [], hasMore: false });
  expect(actions.mainCommentId).toBeUndefined();
});

it('私有页附带 Cloudflare 统计脚本时不触发验证', async () => {
  mockResponse(
    404,
    '<h1>本帖已经被用户设为私有，<br>您没有阅读权限</h1>' +
      '<script src="/cdn-cgi/challenge-platform/scripts/jsd/main.js"></script>',
  );
  expect((await web.topics.detail(1155444)).isPrivate).toBe(true);
});

it('不把普通帖引用的权限文案当成私有页', () => {
  const quoted = loadFixture('post-page-1.html').replace('正文第一段', message);
  expect(parseNodeSeekPostPageHtml(quoted, 500001).detail.isRestricted).toBe(false);
});

it.each([403, 404])('普通 HTTP %i 错误不冒充私有帖', async (status) => {
  mockResponse(status, '<h1>请求失败</h1>');
  await expect(requestWeb(path)).rejects.toMatchObject({ status, code: 'API_ERROR' });
});

it('只在帖子详情 GET 请求中接收私有页', async () => {
  mockResponse(404, html);
  await expect(requestWeb('/')).rejects.toMatchObject({ code: 'API_ERROR' });
  await expect(requestWeb(path, { method: 'POST' })).rejects.toMatchObject({ code: 'API_ERROR' });
});

it('切换账号时不复用其他账号的帖子可见状态', async () => {
  mockResponse(404, html);
  expect((await web.topics.detail(500001)).isPrivate).toBe(true);
  configureApiClient({ webSession: { username: 'alice', loggedInAt: Date.now() } });
  mockResponse(200, loadFixture('post-page-1.html'));
  expect((await web.topics.detail(500001)).isRestricted).toBe(false);
});

it('强制刷新时会将禁用缓存传给 WebView 兜底', async () => {
  mockResponse(403, loadFixture('cloudflare-challenge.html'));
  const fetcher = jest.fn(async () => ({ status: 404, text: html, url: path }));
  registerWebViewTextFetcher(fetcher);
  await requestWeb(path, { noCache: true });
  expect(fetcher).toHaveBeenCalledWith(
    expect.any(String),
    expect.any(String),
    expect.any(Number),
    true,
  );
});

it('原生遇到 Cloudflare 质询时，WebView 返回的私有帖 404 也可识别', async () => {
  mockResponse(403, loadFixture('cloudflare-challenge.html'));
  const fetcher = jest.fn(async () => ({ status: 404, text: html, url: path }));
  registerWebViewTextFetcher(fetcher);
  expect((await web.topics.detail(1155444)).isPrivate).toBe(true);
  expect(fetcher).toHaveBeenCalledTimes(1);
});
