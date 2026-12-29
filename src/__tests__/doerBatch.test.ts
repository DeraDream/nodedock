import { createAttemptLimiter } from '@/services/cloudflareSilentVerify';
import { planCacheEviction } from '@/services/imageCacheLimit';
import { exportFileName, guessImageExtension } from '@/services/imageSaving';
import { addReadLater, removeReadLater, sanitizeReadLater } from '@/store/readLater';
import { resolveDeepLink } from '@/utils/deepLinks';
import { countFeedUpdates, formatFeedUpdateLabel } from '@/utils/feedUpdates';
import {
  extractHtmlOutline,
  extractMarkdownOutline,
  extractOutline,
  formatOutlineLabel,
} from '@/utils/markdownOutline';
import { findInFloors, toPlainText } from '@/utils/topicSearch';
import { isOfflineState } from '@/components/OfflineBanner';

jest.mock('expo-file-system', () => ({ Directory: jest.fn(), File: jest.fn(), Paths: {} }));
jest.mock('expo-image', () => ({ Image: { getCachePathAsync: jest.fn() } }));
jest.mock('expo-media-library', () => ({
  Asset: { create: jest.fn() },
  requestPermissionsAsync: jest.fn(),
}));
jest.mock('@/store/AuthProvider', () => ({ useAuth: () => ({ accountKey: 'test' }) }));
jest.mock('@/store/devicePrefs', () => ({
  getDevicePrefs: () => ({ silentChallengeVerify: true, imageCacheLimitMB: 0 }),
  loadDevicePrefs: () => Promise.resolve({ silentChallengeVerify: true, imageCacheLimitMB: 0 }),
}));

describe('深链 / 分享扩展', () => {
  it('分享过来的 NodeSeek 链接转成主题页', () => {
    const shared = encodeURIComponent('https://www.nodeseek.com/post-12345-1');
    expect(resolveDeepLink(`nodedock://open?url=${shared}`)).toBe('/topic/12345');
    expect(resolveDeepLink(`/open?url=${shared}`)).toBe('/topic/12345');
  });

  it('不认识的链接返回 null，交给路由原样处理', () => {
    expect(resolveDeepLink('nodedock://open?url=https%3A%2F%2Fexample.com')).toBeNull();
    expect(resolveDeepLink('https://www.nodeseek.com/post-1-1')).toBeNull();
    expect(resolveDeepLink('nodedock://unknown')).toBeNull();
    expect(resolveDeepLink('')).toBeNull();
  });

  it('主题深链支持网页式页码，显式楼层优先', () => {
    expect(resolveDeepLink('nodedock://topic/12345-1')).toBe('/topic/12345');
    expect(resolveDeepLink('/topic/12345-2')).toBe('/topic/12345?floor=11');
    expect(resolveDeepLink('nodedock://topic/12345-2?floor=17')).toBe('/topic/12345?floor=17');
  });

  it('只处理关联域名上的 HTTPS 主题链接', () => {
    expect(resolveDeepLink('https://go.yforward7.top/topic/1153680')).toBe('/topic/1153680');
    expect(resolveDeepLink('https://go.yforward7.top/topic/42?floor=17')).toBe(
      '/topic/42?floor=17',
    );
    expect(resolveDeepLink('https://go.yforward7.top.example.com/topic/42')).toBeNull();
    expect(resolveDeepLink('http://go.yforward7.top/topic/42')).toBeNull();
    expect(resolveDeepLink('https://go.yforward7.top/create-topic')).toBeNull();
  });

  it('快捷指令路径', () => {
    expect(resolveDeepLink('nodedock://topic/42')).toBe('/topic/42');
    expect(resolveDeepLink('nodedock://topic/abc')).toBeNull();
    expect(resolveDeepLink('nodedock://search?q=%E7%94%B2%E9%AA%A8%E6%96%87')).toBe(
      `/search?q=${encodeURIComponent('甲骨文')}`,
    );
    expect(resolveDeepLink('nodedock://search')).toBe('/search');
    expect(resolveDeepLink('nodedock://create-topic')).toBe('/create-topic');
    expect(resolveDeepLink('NODEDOCK://read-later')).toBe('/read-later');
  });

  it('搜索词截断到 100 字', () => {
    const long = 'a'.repeat(300);
    expect(resolveDeepLink(`nodedock://search?q=${long}`)).toBe(`/search?q=${'a'.repeat(100)}`);
  });
});

describe('稍后阅读', () => {
  const topic = (id: number, title = `t${id}`) => ({ id, title, replies: 1, created: 1 });

  it('加入时去重并移到最前，超出上限截断', () => {
    let list = addReadLater([], topic(1), 100);
    list = addReadLater(list, topic(2), 200);
    list = addReadLater(list, topic(1, '新标题'), 300);
    expect(list.map((item) => item.id)).toEqual([1, 2]);
    expect(list[0]).toMatchObject({ title: '新标题', addedAt: 300 });
    expect(addReadLater(list, topic(3), 400, 2).map((item) => item.id)).toEqual([3, 1]);
  });

  it('移除和清洗', () => {
    const list = addReadLater(addReadLater([], topic(1), 1), topic(2), 2);
    expect(removeReadLater(list, 2).map((item) => item.id)).toEqual([1]);
    expect(
      sanitizeReadLater([
        { id: 5, title: ' 有效 ', addedAt: 9 },
        { id: 5, title: '重复' },
        { id: -1, title: '无效 id' },
        { id: 6, title: '' },
        'garbage',
      ]),
    ).toEqual([expect.objectContaining({ id: 5, title: '有效', addedAt: 9, replies: 0 })]);
    expect(sanitizeReadLater(null)).toEqual([]);
  });
});

describe('静默验证限频', () => {
  it('最小间隔和每小时上限', () => {
    const limiter = createAttemptLimiter({
      minIntervalMs: 1000,
      maxPerWindow: 2,
      windowMs: 10_000,
    });
    expect(limiter.canAttempt(0)).toBe(true);
    limiter.record(0);
    expect(limiter.canAttempt(500)).toBe(false);
    expect(limiter.canAttempt(1500)).toBe(true);
    limiter.record(1500);
    expect(limiter.canAttempt(5000)).toBe(false);
    expect(limiter.canAttempt(10_001)).toBe(true);
    limiter.reset();
    expect(limiter.canAttempt(10_002)).toBe(true);
  });
});

describe('图片缓存上限', () => {
  const files = [
    { uri: 'a', size: 400, modifiedAt: 3 },
    { uri: 'b', size: 300, modifiedAt: 1 },
    { uri: 'c', size: 300, modifiedAt: 2 },
  ];

  it('未超出或不限时不删除', () => {
    expect(planCacheEviction(files, 0).toDelete).toEqual([]);
    expect(planCacheEviction(files, 2000).toDelete).toEqual([]);
  });

  it('超出时从最旧开始删到上限的 90%', () => {
    const plan = planCacheEviction(files, 800);
    expect(plan.totalBytes).toBe(1000);
    expect(plan.toDelete.map((file) => file.uri)).toEqual(['b']);
    expect(plan.freedBytes).toBe(300);
    expect(planCacheEviction(files, 500).toDelete.map((file) => file.uri)).toEqual(['b', 'c']);
  });
});

describe('图片保存文件名', () => {
  it('推断扩展名', () => {
    expect(guessImageExtension('https://x.com/a/b.PNG?x=1')).toBe('png');
    expect(guessImageExtension('https://x.com/a/b.jpeg')).toBe('jpg');
    expect(guessImageExtension('https://x.com/a/b')).toBe('jpg');
    expect(guessImageExtension('data:image/webp;base64,AAAA')).toBe('webp');
    expect(guessImageExtension('data:image/svg+xml;base64,AAAA')).toBe('svg');
  });

  it('同一地址得到稳定的文件名', () => {
    const a = exportFileName('https://x.com/a.gif');
    expect(a).toBe(exportFileName('https://x.com/a.gif'));
    expect(a).toMatch(/^img-[0-9a-f]+\.gif$/);
    expect(a).not.toBe(exportFileName('https://x.com/b.gif'));
  });
});

describe('帖内查找', () => {
  it('转纯文本', () => {
    expect(toPlainText('**粗体** [链接](https://a.com) <b>x</b>&amp;y')).toBe('粗体 链接 x &y');
  });

  it('按楼层返回命中，作者名也参与匹配', () => {
    const matches = findInFloors(
      [
        { floor: 2, text: 'VPS 便宜 vps', author: 'bob' },
        { floor: 0, text: '# 标题\n出 VPS', author: 'alice' },
        { floor: 1, text: '无关', author: 'vpsfan' },
        { floor: 3, text: '没有', author: 'carol' },
      ],
      ' vps ',
    );
    expect(matches.map((m) => [m.floor, m.count])).toEqual([
      [0, 1],
      [1, 1],
      [2, 2],
    ]);
    expect(matches[0].excerpt).toContain('VPS');
    expect(findInFloors([{ floor: 0, text: 'abc' }], '  ')).toEqual([]);
  });
});

describe('目录', () => {
  it('Markdown 标题，跳过代码块', () => {
    const md = ['# 一', '正文', '```', '# 不是标题', '```', '### **三** ##', '#没有空格'].join(
      '\n',
    );
    expect(extractMarkdownOutline(md)).toEqual([
      { level: 1, text: '一' },
      { level: 3, text: '三' },
    ]);
  });

  it('HTML 退回和缩进', () => {
    const html = '<h2 id="a">甲<a href="#">#</a></h2><p>x</p><h3>乙</h3>';
    expect(extractHtmlOutline(html)).toEqual([
      { level: 2, text: '甲#' },
      { level: 3, text: '乙' },
    ]);
    expect(extractOutline('没有标题', html)).toHaveLength(2);
    expect(extractOutline(null, null)).toEqual([]);
    expect(formatOutlineLabel({ level: 3, text: '乙' }, 2)).toBe('\u3000\u3000乙');
  });
});

describe('新内容提示', () => {
  it('统计新帖和新回复，忽略置顶', () => {
    const current = [
      { id: 1, replies: 3 },
      { id: 2, replies: 5 },
      { id: 9, replies: 1, isPinned: true },
    ];
    const fresh = [
      { id: 3, replies: 0 },
      { id: 1, replies: 4 },
      { id: 2, replies: 5 },
      { id: 9, replies: 8, isPinned: true },
      { id: 10, replies: 0, isPinned: true },
    ];
    const count = countFeedUpdates(current, fresh);
    expect(count).toEqual({ newTopics: 1, newReplies: 1, total: 2 });
    expect(formatFeedUpdateLabel(count)).toBe('1 个新帖 · 1 个帖子有新回复');
    expect(formatFeedUpdateLabel({ newTopics: 2, newReplies: 0, total: 2 })).toBe('2 个新帖');
  });

  it('离线判断只认明确断网', () => {
    expect(isOfflineState({ isConnected: false })).toBe(true);
    expect(isOfflineState({ isConnected: true, isInternetReachable: false })).toBe(true);
    expect(isOfflineState({ isConnected: true, isInternetReachable: null })).toBe(false);
    expect(isOfflineState({})).toBe(false);
  });
});
