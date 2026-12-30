import type { Reply } from '@/api';
import { parseNodeSeekPostPageHtml } from '@/api/parsers';
import { mergeReplyPages } from '@/utils/mergeReplyPages';
import { projectExpandedReplyTrees } from '@/components/topic-detail/useStableReplyTrees';
import { buildReplyThreadRows } from '@/utils/replyThreading';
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
  const { source, serverOrder } = prepareReplyTrees(merged, '藤原智仁');
  const rows = source.flatMap(
    (tree) => buildReplyThreadRows(tree.replies, '藤原智仁', undefined, serverOrder).rows,
  );
  expect(rows.map((row) => [row.floor, row.parentFloor])).toEqual([
    [2, null],
    [7, 2],
    [4, 2],
    [1, null],
    [22, 1],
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
  const { source, pinnedRows, serverOrder } = prepareReplyTrees(
    [seven, twentyTwo, one, two, four, nineteen, duplicate],
    '藤原智仁',
  );
  expect(pinnedRows).toEqual([]);
  const rows = source.flatMap(
    (tree) => buildReplyThreadRows(tree.replies, '藤原智仁', undefined, serverOrder).rows,
  );
  expect(rows.map((row) => [row.floor, row.parentFloor])).toEqual([
    [2, null],
    [7, 2],
    [4, 2],
    [1, null],
    [22, 1],
    [19, null],
  ]);
  expect(rows.filter((row) => row.floor === 22)).toHaveLength(1);
  expect(rows.find((row) => row.floor === 7)?.reply.isHot).toBe(true);
});

test('server-promoted hot roots retain their order and badges ahead of ordinary floors', () => {
  const hot45 = reply(45, 'first', 'first', true);
  const hot48 = reply(48, 'second', 'second', true);
  const hot11 = reply(11, 'third', 'third', true);
  const ordinary = reply(1, 'ordinary', 'ordinary');
  const { source, serverOrder } = prepareReplyTrees([hot45, hot48, hot11, ordinary]);
  const rows = projectExpandedReplyTrees(source, undefined, new Set(), serverOrder);
  expect(rows.map((row) => row.floor)).toEqual([45, 48, 11, 1]);
  expect(rows.map((row) => Boolean(row.reply.isHot))).toEqual([true, true, true, false]);
});

test('tree and siblings follow server positions while each parent remains before its children', () => {
  const parent = reply(1, 'alice', 'parent');
  const earlyChild = reply(2, 'bob', '@alice #1 child');
  const other = reply(3, 'carol', 'another root');
  const promotedChild = reply(4, 'dave', '@alice #1 promoted', true);
  const last = reply(5, 'eve', 'last root');
  const { source, serverOrder } = prepareReplyTrees([
    promotedChild,
    other,
    earlyChild,
    parent,
    last,
  ]);
  const rows = projectExpandedReplyTrees(source, undefined, new Set(), serverOrder);
  expect(rows.map((row) => [row.floor, row.threadRow?.parentFloor])).toEqual([
    [1, null],
    [4, 1],
    [2, 1],
    [3, null],
    [5, null],
  ]);
  expect(rows.find((row) => row.floor === 4)?.reply.isHot).toBe(true);
  expect(rows.find((row) => row.floor === 2)?.reply.isHot).toBe(false);
  expect(
    projectExpandedReplyTrees(source, undefined, new Set([1]), serverOrder).map((row) => row.floor),
  ).toEqual([1, 3, 5]);
});

test('a hot grandchild promotes its whole branch ahead of a sibling branch', () => {
  const root = reply(1, 'alice', 'root');
  const firstChild = reply(2, 'bob', '@alice #1 first');
  const secondChild = reply(3, 'carol', '@alice #1 second');
  const hotGrandchild = reply(4, 'dave', '@carol #3 hot', true);
  const otherRoot = reply(5, 'eve', 'other root');
  const { source, serverOrder } = prepareReplyTrees([
    hotGrandchild,
    otherRoot,
    firstChild,
    secondChild,
    root,
  ]);
  const rows = projectExpandedReplyTrees(source, undefined, new Set(), serverOrder);
  expect(rows.map((row) => [row.floor, row.threadRow?.parentFloor])).toEqual([
    [1, null],
    [3, 1],
    [4, 3],
    [2, 1],
    [5, null],
  ]);
});

test('an unloaded referenced parent leaves the hot reply visible until it can be attached', () => {
  const parent = reply(1, 'alice', 'parent');
  const child = reply(2, 'bob', '@alice #1 child', true);
  const initial = prepareReplyTrees([child]);
  const initialRows = projectExpandedReplyTrees(
    initial.source,
    undefined,
    new Set(),
    initial.serverOrder,
  );
  expect(initialRows.map((row) => row.floor)).toEqual([2]);
  expect(initialRows[0].threadRow?.unresolvedParentFloor).toBe(1);

  const loaded = prepareReplyTrees([child, parent]);
  const rows = projectExpandedReplyTrees(loaded.source, undefined, new Set(), loaded.serverOrder);
  expect(rows.map((row) => row.floor)).toEqual([1, 2]);
  expect(rows[1].threadRow?.parentFloor).toBe(1);
  expect(rows[1].threadRow?.unresolvedParentFloor).toBeUndefined();
});

test('unqualified mentions use earlier floors rather than earlier server positions', () => {
  const older = reply(1, 'alice', 'older');
  const newer = reply(3, 'alice', 'newer');
  const child = reply(4, 'bob', '@alice thanks', true);
  const { source, serverOrder } = prepareReplyTrees([child, older, newer]);
  const rows = projectExpandedReplyTrees(source, undefined, new Set(), serverOrder);
  expect(rows.map((row) => [row.floor, row.threadRow?.parentFloor])).toEqual([
    [3, null],
    [4, 3],
    [1, null],
  ]);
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
