import { parseNodeSeekMemberFromSpaceHtml } from '@/api/parsers';
import {
  preserveVersionedAvatarUrl,
  sanitizePersistedSessionAvatarUrl,
} from '@/utils/memberProfilePolicy';
import { resolveAuthorBadgeVisual } from '@/utils/roleBadges';
import {
  formatJoinDays,
  formatMemberTrustSummary,
  getCachedMemberMeta,
  MEMBER_META_CACHE_TTL_MS,
  parseMemberMetaCache,
  recordCachedMemberMeta,
} from '@/store/memberMetaCache';
import {
  getFeedSortMode,
  getNodeSortMode,
  parseNodeSortPrefs,
  setNodeSortMode,
  setNodeSortPrefsBatch,
  supportsNodeSortToggle,
} from '@/store/nodeSortPrefs';
import {
  clearAllUserTags,
  getUserTag,
  parseUserTagsMap,
  removeUserTag,
  setUserTag,
} from '@/store/userTagsStore';
import { parseMemberProfileDetail } from '@/utils/accountParsers';
import { mergeMemberProfileDetail } from '@/utils/memberProfileDetail';
import { emitHomeTabRetap, subscribeHomeTabRetap } from '@/utils/homeTabRetapBus';

describe('Issue #7: preserveVersionedAvatarUrl', () => {
  it('keeps cache-busted avatar URL (?v=stamp) when NodeSeek later observes bare /avatar/{uid}.png', () => {
    expect(
      preserveVersionedAvatarUrl(
        'https://www.nodeseek.com/avatar/10539.png?v=1766543210',
        'https://www.nodeseek.com/avatar/10539.png',
      ),
    ).toBe('https://www.nodeseek.com/avatar/10539.png?v=1766543210');

    expect(
      preserveVersionedAvatarUrl(
        'https://www.nodeseek.com/avatar/10539.png?v=1766543210',
        'https://www.nodeseek.com/avatar/99999.png',
      ),
    ).toBe('https://www.nodeseek.com/avatar/99999.png');

    const now = 1_766_546_500_000;
    const stamp = now - 60_000;
    const staleContainerLocalFile = `file:///var/mobile/Containers/Data/Application/OLD-UUID/Library/Application%20Support/nodedock-uploaded-avatars/avatar-10539-${stamp}.png`;
    expect(sanitizePersistedSessionAvatarUrl(staleContainerLocalFile)).toBe(
      `https://www.nodeseek.com/avatar/10539.png?v=${stamp}`,
    );
    expect(
      preserveVersionedAvatarUrl(
        staleContainerLocalFile,
        'https://www.nodeseek.com/avatar/10539.png',
        now,
      ),
    ).toBe(`https://www.nodeseek.com/avatar/10539.png?v=${stamp}`);
  });
});

describe('Issues #2 & #4: homeTabRetapBus', () => {
  it('notifies subscribed home feed listeners on repeated home tab press and cleans up on unsubscribe', () => {
    let count = 0;
    const unsub = subscribeHomeTabRetap(() => {
      count += 1;
    });
    emitHomeTabRetap();
    emitHomeTabRetap();
    expect(count).toBe(2);
    unsub();
    emitHomeTabRetap();
    expect(count).toBe(2);
  });
});

describe('Issue #5: per-category sortBy preferences (replyTime / postTime)', () => {
  afterEach(() => {
    setNodeSortPrefsBatch({});
  });

  it('toggles postTime / replyTime per category while excluding award and all', () => {
    expect(supportsNodeSortToggle('trade')).toBe(true);
    expect(supportsNodeSortToggle('review')).toBe(true);
    expect(supportsNodeSortToggle('award')).toBe(false);
    expect(supportsNodeSortToggle('all')).toBe(false);

    expect(getNodeSortMode('trade')).toBe('replyTime');
    setNodeSortMode('Trade', 'postTime');
    expect(getNodeSortMode('trade')).toBe('postTime');
    expect(getFeedSortMode('node:trade')).toBe('postTime');
    expect(getFeedSortMode('node:review')).toBe('replyTime');
    expect(getFeedSortMode('hot')).toBe('postTime');
    expect(getFeedSortMode('latest')).toBe('replyTime');

    setNodeSortMode('trade', 'replyTime');
    expect(getNodeSortMode('trade')).toBe('replyTime');
  });

  it('parses persisted JSON safely and normalizes df -> dev', () => {
    const parsed = parseNodeSortPrefs(
      JSON.stringify({ review: 'postTime', df: 'postTime', award: 'postTime', daily: 'replyTime' }),
    );
    expect(parsed).toEqual({ review: 'postTime', dev: 'postTime' });
  });
});

describe('Issue #6: passive member level/join-days cache & account/getInfo parser', () => {
  it('extracts created_at, nPost, nComment, rank, coin from /api/account/getInfo payload', () => {
    const detail = parseMemberProfileDetail({
      success: true,
      detail: {
        member_id: 10539,
        member_name: 'alice',
        rank: 5,
        coin: 1280,
        stardust: 12,
        nPost: 42,
        nComment: 318,
        collectionCount: 22,
        created_at: '2024-06-01T08:00:00.000Z',
        bio: 'VPS collector',
        signatureMarkdown: 'sig',
        readme: 'hello',
      },
    });
    expect(detail).not.toBeNull();
    expect(detail?.rank).toBe(5);
    expect(detail?.nPost).toBe(42);
    expect(detail?.nComment).toBe(318);
    expect(detail?.collectionCount).toBe(22);
    expect(detail?.created).toBe(Math.floor(Date.parse('2024-06-01T08:00:00.000Z') / 1000));
  });

  it('parses profile roles, readme and zero-valued counters', () => {
    const detail = parseMemberProfileDetail({
      success: true,
      detail: {
        member_id: 1541,
        member_name: '可乐',
        coin: 0,
        nPost: 0,
        nComment: 3480,
        readme: '[链接](https://example.com)',
        roles: [
          { name: 'agency', display_text: '交易中介' },
          { name: 'ai-service', display_text: 'AI 服务' },
          { name: 'agency', display_text: '交易中介' },
        ],
      },
    });
    expect(detail).toMatchObject({
      coin: 0,
      nPost: 0,
      nComment: 3480,
      readme: '[链接](https://example.com)',
      badges: ['交易中介', 'AI 服务'],
    });
    expect(
      mergeMemberProfileDetail(
        {
          id: 1541,
          username: '可乐',
          rank: 6,
          avatar: 'https://example.com/avatar.png',
          badges: ['交易中介'],
        },
        detail!,
        { includeReadme: true, avatarBaseUrl: 'https://www.nodeseek.com' },
      ),
    ).toMatchObject({
      avatar: 'https://example.com/avatar.png',
      rank: 6,
      coin: 0,
      nPost: 0,
      nComment: 3480,
      readme: '[链接](https://example.com)',
      badges: ['交易中介', 'AI 服务'],
    });
  });

  it('formats trust summary (Lv.X · XXX天) and drops expired 7-day entries', () => {
    const nowMs = Date.parse('2026-12-24T00:00:00.000Z');
    const hundredDaysAgoSec = Math.floor((nowMs - 100 * 86_400_000) / 1000);
    expect(formatJoinDays(hundredDaysAgoSec, nowMs)).toBe('100天');
    expect(formatMemberTrustSummary({ rank: 4, created: hundredDaysAgoSec }, nowMs)).toBe(
      'Lv.4 · 100天',
    );
    expect(formatMemberTrustSummary({ rank: 2 }, nowMs)).toBe('Lv.2');

    recordCachedMemberMeta({
      username: 'TrustedSeller',
      uid: 888,
      rank: 6,
      created: hundredDaysAgoSec,
    });
    expect(getCachedMemberMeta('trustedseller')?.rank).toBe(6);

    const expiredMap = parseMemberMetaCache(
      JSON.stringify({
        olduser: {
          username: 'olduser',
          rank: 3,
          updatedAt: nowMs - MEMBER_META_CACHE_TTL_MS - 1000,
        },
        freshuser: {
          username: 'freshuser',
          rank: 5,
          updatedAt: nowMs - 5000,
        },
      }),
      nowMs,
    );
    expect(expiredMap.olduser).toBeUndefined();
    expect(expiredMap.freshuser?.rank).toBe(5);
  });
});

describe('Issue #6: local custom user tags & notes store', () => {
  afterEach(() => {
    clearAllUserTags();
  });

  it('creates, updates, parses, and removes case-insensitive user tags locally', () => {
    const saved = setUserTag({
      username: 'SellerBob',
      uid: 2048,
      label: '靠谱卖家',
      note: '买过两次 DMIT 美西，秒push',
      color: 'green',
    });
    expect(saved?.label).toBe('靠谱卖家');
    expect(getUserTag('sellerbob')?.color).toBe('green');
    expect(getUserTag('SELLERBOB')?.note).toBe('买过两次 DMIT 美西，秒push');

    const parsed = parseUserTagsMap(
      JSON.stringify({
        sellerbob: {
          username: 'SellerBob',
          label: '谨慎交易',
          color: 'red',
          updatedAt: 1000,
        },
      }),
    );
    expect(parsed.sellerbob?.label).toBe('谨慎交易');
    expect(parsed.sellerbob?.color).toBe('red');

    removeUserTag('SellerBob');
    expect(getUserTag('sellerbob')).toBeUndefined();
  });
});

describe('member space fallback parsing', () => {
  it('keeps the resolved UID for a numeric username when the page has a generic title', () => {
    const html =
      '<html><head><title>NodeSeek-用户空间</title></head><body class="nsk-body"><a href="/space/999">other</a></body></html>';
    const parsed = parseNodeSeekMemberFromSpaceHtml(html, '114514', 702);
    expect(parsed?.id).toBe(702);
    expect(parsed?.username).toBe('114514');
    expect(parsed?.avatar).toContain('/avatar/702.png');
  });
});

describe('Non-role topic status badge filtering (只读 / 锁定)', () => {
  it('ignores topic-level 只读 nsk-badge on home HTML when parsing current member profile', () => {
    expect(resolveAuthorBadgeVisual('只读')).toBeNull();
    expect(resolveAuthorBadgeVisual('锁定')).toBeNull();
    expect(resolveAuthorBadgeVisual('DEV')?.label).toBe('DEV');

    const homeHtmlWithReadOnlyPost = `
      <!doctype html>
      <html><body>
        <script id="temp-script" type="application/json">
          {"user":{"member_id":1001,"member_name":"dododook","rank":4,"coin":200}}
        </script>
        <div class="post-list-item"><span class="nsk-badge">只读</span><a>站务公告</a></div>
      </body></html>
    `;
    const parsed = parseNodeSeekMemberFromSpaceHtml(homeHtmlWithReadOnlyPost, 'dododook');
    expect(parsed?.username).toBe('dododook');
    expect(parsed?.badges).toBeUndefined();
  });
});
