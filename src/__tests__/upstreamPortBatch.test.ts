import { QueryClient } from '@tanstack/react-query';

import type { Reply } from '@/api';
import {
  dispatchNotificationNavigation,
  hasActiveRootModal,
} from '@/services/notificationNavigation';
import {
  buildHomeSnapshot,
  HOME_SNAPSHOT_MAX_AGE_MS,
  parseHomeSnapshot,
  seedHomeSnapshotToQueryClient,
  trimTopicForSnapshot,
} from '@/utils/homeSnapshotCache';
import {
  MAX_NODE_HISTORY_ITEMS,
  mergeNodeHistoryLists,
  parseRawNodeHistory,
  sanitizeNodeHistory,
  upsertNodeHistory,
} from '@/utils/nodeHistory';
import {
  buildRefreshFeedback,
  didRefreshSucceed,
  extractQueryDataIds,
  extractRefreshItemIds,
} from '@/utils/refreshResult';
import {
  applyReplyInputEdit,
  collectReplyMentionCandidates,
  deletedReplyMention,
  filterMentionCandidates,
  formatMentionFloors,
  formatReplyMentionSpacing,
  getMentionDisplaySnippet,
  insertMentionsIntoText,
  removeReplyMention,
  replyMentionRanges,
} from '@/utils/replyMentions';

describe('homeSnapshotCache', () => {
  it('trims topic fields, preserves isPinned, and strips HTML entities from rendered preview', () => {
    const trimmed = trimTopicForSnapshot({
      id: 101,
      title: '  NodeDock 冷启动测试  ',
      contentRendered: '<p>第一行 &amp; 第二行<br/>第三行</p>',
      replies: 12,
      created: 1_700_000_000,
      isPinned: true,
      member: { username: 'alice', isPro: true },
      node: { name: 'review', title: '测评' },
    });

    expect(trimmed).toEqual({
      id: 101,
      title: 'NodeDock 冷启动测试',
      content: '第一行 & 第二行 第三行',
      replies: 12,
      created: 1_700_000_000,
      isPinned: true,
      member: { username: 'alice', isPro: true },
      node: { name: 'review', title: '测评' },
    });
  });

  it('builds, parses, validates TTL, and seeds QueryClient only for matching account scope', () => {
    const now = 1_750_000_000_000;
    const scope = { accountKey: 'web:42', isAuthenticated: true, webUsername: 'alice' };
    const snapshot = buildHomeSnapshot({
      scope,
      defaultTabKey: 'all',
      feedPage: {
        items: [{ id: 1, title: '主题一', replies: 3, created: 100 }],
        page: 1,
        hasMore: true,
        source: 'web',
      },
      trendingPage: {
        items: [{ id: 2, title: '热帖二', replies: 20, created: 200 }],
        page: 1,
        hasMore: false,
        source: 'web',
      },
      now,
    });

    expect(snapshot).not.toBeNull();
    const serialized = JSON.stringify(snapshot);
    expect(parseHomeSnapshot(serialized, now + 1000)).toEqual(snapshot);
    expect(parseHomeSnapshot(serialized, now + HOME_SNAPSHOT_MAX_AGE_MS + 1)).toBeNull();

    const queryClient = new QueryClient();
    const keys = {
      trendingKey: ['topics', 'trending', 10] as const,
      feedKey: (feedKey: string, s: { isAuthenticated: boolean; accountKey: string }) =>
        ['topics', 'feed', feedKey, s.isAuthenticated ? 'auth' : 'guest', s.accountKey] as const,
    };

    // Different account must not be seeded
    expect(
      seedHomeSnapshotToQueryClient(
        queryClient,
        snapshot!,
        { accountKey: 'guest', isAuthenticated: false },
        keys,
      ),
    ).toEqual({ seededFeed: false, seededTrending: false });

    // Matching account seeds both trending and default feed tab
    expect(seedHomeSnapshotToQueryClient(queryClient, snapshot!, scope, keys)).toEqual({
      seededFeed: true,
      seededTrending: true,
    });
    queryClient.clear();
  });
});

describe('notificationNavigation', () => {
  it('detects active root modals above (drawer) and dismisses before pushing target route', () => {
    const modalRootState = {
      index: 1,
      routes: [{ name: '(drawer)' }, { name: 'create-topic' }],
    };
    expect(hasActiveRootModal(modalRootState)).toBe(true);
    expect(hasActiveRootModal({ index: 0, routes: [{ name: '(drawer)' }] })).toBe(false);

    const calls: string[] = [];
    let scheduledFn: (() => void) | null = null;
    let scheduledDelay = 0;

    const handled = dispatchNotificationNavigation(
      { route: '/topic/12345' },
      {
        rootState: modalRootState,
        dismissDelayMs: 360,
        navigator: {
          dismissAll: () => calls.push('dismissAll'),
          navigate: (r) => calls.push(`navigate:${r}`),
          push: (r) => calls.push(`push:${r}`),
        },
        schedule: (fn, delay) => {
          scheduledFn = fn;
          scheduledDelay = delay;
        },
      },
    );

    expect(handled).toBe(true);
    expect(calls).toEqual(['dismissAll']);
    expect(scheduledDelay).toBe(360);
    scheduledFn!();
    expect(calls).toEqual(['dismissAll', 'push:/topic/12345']);
  });
});

describe('nodeHistory', () => {
  it('sanitizes, deduplicates, enriches in-place, and merges node history up to cap', () => {
    const parsed = parseRawNodeHistory(
      JSON.stringify([
        null,
        { name: '  ' },
        { name: 'review', title: '测评', avatar: ' https://cdn/r.png ', viewedAt: 100 },
        { name: 'REVIEW', title: 'Duplicate', viewedAt: 200 },
        { name: 'trade', title: '', viewedAt: 50 },
      ]),
    );

    expect(sanitizeNodeHistory(parsed)).toEqual([
      { name: 'review', title: '测评', avatar: 'https://cdn/r.png', viewedAt: 100 },
      { name: 'trade', title: 'trade', viewedAt: 50 },
    ]);

    let items = upsertNodeHistory([], { name: 'daily' }, 100);
    items = upsertNodeHistory(items, { name: 'tech', title: '技术' }, 200);
    const enriched = upsertNodeHistory(
      items,
      { name: 'daily', title: '日常', avatar: 'https://cdn/d.png' },
      250,
      { preserveOrderIfExisting: true },
    );
    expect(enriched).toEqual([
      { name: 'tech', title: '技术', viewedAt: 200 },
      { name: 'daily', title: '日常', avatar: 'https://cdn/d.png', viewedAt: 100 },
    ]);

    const many = Array.from({ length: MAX_NODE_HISTORY_ITEMS + 5 }, (_, i) => ({
      name: `node-${i}`,
      title: `Node ${i}`,
      viewedAt: i + 1,
    }));
    expect(mergeNodeHistoryLists(many)).toHaveLength(MAX_NODE_HISTORY_ITEMS);
  });
});

describe('refreshResult', () => {
  it('evaluates refresh status, extracts item ids, and formats updated vs up-to-date messages', () => {
    expect(didRefreshSucceed({ status: 'success', isError: false })).toBe(true);
    expect(didRefreshSucceed({ status: 'error', isError: true })).toBe(false);
    expect(
      didRefreshSucceed([
        { status: 'rejected', reason: new Error('fail') },
        { status: 'fulfilled', value: { isError: false, data: { items: [{ id: 1 }] } } },
      ]),
    ).toBe(true);

    const infinitePayload = {
      pages: [{ items: [{ id: 10 }, { id: 11 }] }, { items: [{ id: 12 }] }],
    };
    expect(extractQueryDataIds(infinitePayload)).toEqual([10, 11, 12]);
    expect(
      extractRefreshItemIds({
        status: 'fulfilled',
        value: { data: { pages: [{ items: [{ id: 13 }, { id: 10 }, { id: 11 }] }] } },
      }),
    ).toEqual([13, 10, 11]);

    expect(buildRefreshFeedback([10, 11], [12, 13, 10, 11])).toEqual({
      message: '更新了 2 条',
      tone: 'updated',
    });
    expect(buildRefreshFeedback([10, 11], [10, 11])).toEqual({
      message: '已是最新',
      tone: 'upToDate',
    });
  });
});

describe('replyMentions', () => {
  const sampleReplies: Reply[] = [
    {
      id: 1,
      floor: 1,
      content: '第一楼测评很详细',
      created: 100,
      member: { username: 'alice', avatar: 'https://cdn/a.png', isPro: true },
    },
    {
      id: 2,
      floor: 2,
      content: '支持楼主分享 DMIT 线路',
      created: 200,
      member: { username: 'bob' },
    },
    {
      id: 3,
      floor: 5,
      content: '补充一下回程路由图 ![img](https://cdn/test.png)',
      created: 300,
      member: { username: 'alice' },
    },
  ];

  it('collects unique mention candidates, filters by username/floor/content, and formats floors', () => {
    const candidates = collectReplyMentionCandidates(sampleReplies, { opUsername: 'alice' });
    expect(candidates).toHaveLength(2);
    expect(candidates[0]).toMatchObject({
      username: 'alice',
      isOp: true,
      isPro: true,
      floors: [1, 5],
      replyCount: 2,
    });
    expect(formatMentionFloors([1, 5], 2)).toBe('#1、#5');

    expect(filterMentionCandidates(candidates, '#2').map((c) => c.username)).toEqual(['bob']);
    expect(filterMentionCandidates(candidates, 'DMIT').map((c) => c.username)).toEqual(['bob']);
    expect(getMentionDisplaySnippet(candidates[0], '第一楼')).toBe('#1: 第一楼测评很详细');
  });

  it('inserts batch mentions without duplicates, tracks mention ranges, and deletes whole mention on backspace', () => {
    const inserted = insertMentionsIntoText('你好', ['alice', 'bob', 'ALICE']);
    expect(inserted).toEqual({
      text: '你好 @alice @bob ',
      inserted: true,
      cursor: '你好 @alice @bob '.length,
    });

    const ranges = replyMentionRanges(inserted.text, ['alice', 'bob']);
    expect(ranges).toEqual([
      { type: 'mention-user', start: 3, length: 6 },
      { type: 'mention-user', start: 10, length: 4 },
    ]);

    const displayed = formatReplyMentionSpacing(inserted.text, ranges);
    expect(displayed.length).toBe(inserted.text.length);

    // Simulate pressing backspace once at the end of `你好 @alice @bob `
    const afterBackspaceDisplay = displayed.slice(0, -1);
    const plainNext = applyReplyInputEdit(inserted.text, displayed, afterBackspaceDisplay);
    const deleted = deletedReplyMention(inserted.text, plainNext, ranges);
    expect(deleted).toEqual({ type: 'mention-user', start: 10, length: 4 });
    expect(removeReplyMention(inserted.text, deleted!)).toEqual({
      text: '你好 @alice ',
      cursor: 10,
    });
  });
});
