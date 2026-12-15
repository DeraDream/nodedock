import {
  containsUsableNodeSeekHtml,
  extractCsrfTokenFromHtml,
  isCloudflareChallengeHtml,
  isTrustedNodeSeekUrl,
} from '@/api/client';

import { loadFixture } from './helpers/loadFixture';

describe('Cloudflare 质询识别', () => {
  it('识别英文托管质询页（_cf_chl_opt / challenge-platform / Just a moment）', () => {
    expect(isCloudflareChallengeHtml(loadFixture('cloudflare-challenge.html'))).toBe(true);
  });

  it('识别中文「请稍候」质询页', () => {
    expect(isCloudflareChallengeHtml(loadFixture('cloudflare-challenge-zh.html'))).toBe(true);
  });

  it('cf-mitigated: challenge 响应头直接判定为质询', () => {
    expect(isCloudflareChallengeHtml('<html><body></body></html>', 'challenge')).toBe(true);
    expect(isCloudflareChallengeHtml('<html><body></body></html>', 'Challenge')).toBe(true);
    expect(isCloudflareChallengeHtml('<html><body></body></html>', null)).toBe(false);
  });

  it('正常的 NodeSeek 页面即使带有质询相关脚本也不算质询', () => {
    const list = loadFixture('post-list.html');
    expect(isCloudflareChallengeHtml(list)).toBe(false);
    expect(isCloudflareChallengeHtml(list, 'challenge')).toBe(false);
    const withBeacon = list.replace(
      '</body>',
      '<script src="/cdn-cgi/challenge-platform/scripts/jsd/main.js"></script></body>',
    );
    expect(isCloudflareChallengeHtml(withBeacon)).toBe(false);
  });

  it('受限帖子页面不是质询页', () => {
    expect(isCloudflareChallengeHtml(loadFixture('post-restricted.html'))).toBe(false);
  });
});

describe('页面可用性判断', () => {
  it('containsUsableNodeSeekHtml 识别列表、帖子与 temp-script', () => {
    expect(containsUsableNodeSeekHtml(loadFixture('post-list.html'))).toBe(true);
    expect(containsUsableNodeSeekHtml(loadFixture('post-page-1.html'))).toBe(true);
    expect(containsUsableNodeSeekHtml(loadFixture('cloudflare-challenge.html'))).toBe(false);
  });
});

describe('CSRF token 提取', () => {
  it('优先读取 meta，属性顺序不限', () => {
    expect(extractCsrfTokenFromHtml('<meta name="csrf-token" content="abc">')).toBe('abc');
    expect(extractCsrfTokenFromHtml('<meta content="xyz" name="csrf-token">')).toBe('xyz');
  });

  it('没有 meta 时读取脚本里的 csrfToken', () => {
    expect(extractCsrfTokenFromHtml(loadFixture('post-page-1.html'))).toBe('csrf-post-token');
  });

  it('找不到时返回 null', () => {
    expect(extractCsrfTokenFromHtml('<html></html>')).toBeNull();
  });
});

describe('受信任域名', () => {
  it('只信任 nodeseek.com 及其子域', () => {
    expect(isTrustedNodeSeekUrl('https://www.nodeseek.com/post-1-1')).toBe(true);
    expect(isTrustedNodeSeekUrl('https://rss.nodeseek.com/')).toBe(true);
    expect(isTrustedNodeSeekUrl('https://nodeseek.com.evil.example/')).toBe(false);
    expect(isTrustedNodeSeekUrl('not a url')).toBe(false);
  });
});
