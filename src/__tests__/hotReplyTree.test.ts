import type { Reply } from '@/api';
import { parseNodeSeekPostPageHtml } from '@/api/parsers';
import { mergeReplyPages } from '@/utils/mergeReplyPages';
import { buildReplyThreadRows } from '@/utils/replyThreading';
import { buildReplyQuotesMap } from '@/utils/replyQuotes';
import {
  createStableReplyTrees,
  pendingReplyCounts,
  prepareReplyTrees,
  reconcileReplyTrees,
  revealReplyTree,
  visitReplyTrees,
} from '@/utils/stableReplyTrees';

function reply(floor: number, username: string, content: string, isHot = false): Reply {
  return {
    id: floor,
    floor,
    created: floor,
    content,
    rawMarkdown: content,
    member: { username },
    isHot,
  };
}

test('realistic promoted hot page data survives parsing, deduplication and tree building', () => {
  const comment = (floorIndex: number, name: string, markdown: string, hot = false) => ({
    commentId: floorIndex + 100,
    floorIndex,
    markdown,
    hot,
    pined: false,
    likeCount: hot ? 1 : 0,
    upvoteCount: 0,
    poster: { name },
  });
  const page = (n: number, comments: ReturnType<typeof comment>[]) =>
    parseNodeSeekPostPageHtml(
      `<script id="temp-script">${JSON.stringify({ commmentPerPage: 10, postData: { postId: 1159456, postPage: n, postPageCount: 3, title: 'test', comments } })}</script>`,
      1159456,
      n,
    ).repliesPage.items;
  const hot7 = comment(
    7,
    'hrssrh323',
    '@djdnxbs [#2](https://www.nodeseek.com/post-1159456-1#2) 应该是这个',
    true,
  );
  const hot22 = comment(
    22,
    '藤原智仁',
    '@Mufumoca [#1](https://www.nodeseek.com/post-1159456-1#1) 楼上有',
    true,
  );
  const p1 = page(1, [
    comment(0, '藤原智仁', '主帖'),
    hot7,
    hot22,
    comment(1, 'Mufumoca', '快在哪'),
    comment(2, 'djdnxbs', '求个网址'),
    comment(4, 'Aigot', '@djdnxbs #2 进我监控看预告'),
  ]);
  const p2 = page(2, [comment(19, 'Tans', '@藤原智仁 抢哪一款')]);
  const p3 = page(3, [{ ...hot22, hot: false }]);
  const merged = mergeReplyPages([...p1, ...p2, ...p3]);
  expect(merged.filter((item) => item.floor === 22)).toHaveLength(1);
  const { source } = prepareReplyTrees(merged, '藤原智仁');
  const rows = source.flatMap((tree) => buildReplyThreadRows(tree.replies, '藤原智仁').rows);
  expect(rows.map((row) => [row.floor, row.parentFloor])).toEqual([
    [1, null],
    [22, 1],
    [2, null],
    [7, 2],
    [4, 2],
    [19, null],
  ]);
  expect(rows.find((row) => row.floor === 7)?.reply.chickenLegCount).toBe(1);
});

test('server-promoted hot replies attach to their real parent and sort first among siblings', () => {
  const one = reply(1, 'Mufumoca', '快在哪');
  const two = reply(2, 'djdnxbs', '求个网址');
  const four = reply(
    4,
    'Aigot',
    '@djdnxbs [#2](https://www.nodeseek.com/post-1159456-1#2) 进我监控看预告',
  );
  const seven = reply(
    7,
    'hrssrh323',
    '@djdnxbs [#2](https://www.nodeseek.com/post-1159456-1#2) 应该是这个',
    true,
  );
  const nineteen = reply(19, 'Tans', '@藤原智仁 抢哪一款');
  const twentyTwo = reply(
    22,
    '藤原智仁',
    '@Mufumoca [#1](https://www.nodeseek.com/post-1159456-1#1) 楼上有',
    true,
  );
  const duplicate = { ...twentyTwo, isHot: false };
  const { source, pinnedRows } = prepareReplyTrees(
    [seven, twentyTwo, one, two, four, nineteen, duplicate],
    '藤原智仁',
  );
  expect(pinnedRows).toEqual([]);
  const rows = source.flatMap((tree) => buildReplyThreadRows(tree.replies, '藤原智仁').rows);
  expect(rows.map((row) => [row.floor, row.parentFloor])).toEqual([
    [1, null],
    [22, 1],
    [2, null],
    [7, 2],
    [4, 2],
    [19, null],
  ]);
  expect(rows.filter((row) => row.floor === 22)).toHaveLength(1);
  expect(rows.find((row) => row.floor === 7)?.reply.isHot).toBe(true);
});

test('an explicit missing or mismatched floor never falls back to another reply by the same user', () => {
  const replies = [
    reply(1, 'alice', 'first'),
    reply(2, 'bob', '@alice #99 missing'),
    reply(3, 'bob', '@alice #2 wrong author'),
  ];
  expect(buildReplyThreadRows(replies).rows.map((row) => row.parentFloor)).toEqual([
    null,
    null,
    null,
  ]);
  expect(buildReplyQuotesMap(replies).size).toBe(0);
});

test('a visible orphan remains stable if its parent arrives in a new tree', () => {
  const parent = reply(1, 'alice', 'parent');
  const orphan = reply(7, 'bob', '@alice #1 child');
  let state = visitReplyTrees(createStableReplyTrees([{ rootId: 7, replies: [orphan] }]), [7]);
  state = reconcileReplyTrees(state, [{ rootId: 1, replies: [parent, orphan] }]);
  expect(state.trees.flatMap((tree) => tree.replies.map((item) => item.id)).sort()).toEqual([1, 7]);
  expect(state.trees).toHaveLength(2);
  expect(pendingReplyCounts(state).get(1)).toBe(1);
  state = revealReplyTree(state, 1);
  expect(state.trees.map((tree) => tree.replies.map((item) => item.id))).toEqual([[1, 7]]);
});

test('a visible orphan does not disappear while its new parent tree is frozen', () => {
  const parent = reply(1, 'alice', 'parent');
  const orphan = reply(7, 'bob', '@alice #1 child');
  let state = visitReplyTrees(
    createStableReplyTrees([
      { rootId: 1, replies: [parent] },
      { rootId: 7, replies: [orphan] },
    ]),
    [1, 7],
  );
  state = reconcileReplyTrees(state, [{ rootId: 1, replies: [parent, orphan] }]);
  expect(state.trees.flatMap((tree) => tree.replies.map((item) => item.id))).toEqual([1, 7]);
  expect(pendingReplyCounts(state).get(1)).toBe(1);
  state = revealReplyTree(state, 1);
  expect(state.trees.flatMap((tree) => tree.replies.map((item) => item.id))).toEqual([1, 7]);
  expect(state.trees).toHaveLength(1);
});
