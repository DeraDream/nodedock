import type { Reply } from '@/api';
import { projectExpandedReplyTrees } from '@/components/topic-detail/useStableReplyTrees';
import { buildReplyThreadRows } from '@/utils/replyThreading';
import {
  createStableReplyTrees,
  groupReplyTrees,
  pendingReplyCounts,
  prepareReplyTrees,
  reconcileReplyTrees,
  revealReplyFloor,
  revealReplyTree,
  visitReplyTrees,
  type ReplyTreeSnapshot,
} from '@/utils/stableReplyTrees';

function reply(id: number, content = `reply ${id}`): Reply {
  return { id, floor: id, content, member: { username: `user${id}` } } as Reply;
}

function tree(...replies: Reply[]): ReplyTreeSnapshot {
  return { rootId: replies[0].id, replies };
}

function ids(trees: ReplyTreeSnapshot[]) {
  return trees.map((item) => item.replies.map((item) => item.id));
}

describe('自动合并树状回复', () => {
  it('直接显示后续加载的子回复，同时保留用户手动折叠', () => {
    const root = reply(1);
    const child = reply(2, '@user1 #1 hello');
    const initial = prepareReplyTrees([root]).source;
    const updated = prepareReplyTrees([root, child]).source;
    expect(
      projectExpandedReplyTrees(initial, undefined, new Set()).map((row) => row.floor),
    ).toEqual([1]);
    expect(
      projectExpandedReplyTrees(updated, undefined, new Set()).map((row) => row.floor),
    ).toEqual([1, 2]);
    expect(
      projectExpandedReplyTrees(updated, undefined, new Set([1])).map((row) => row.floor),
    ).toEqual([1]);
  });
});

describe('树状置顶楼层', () => {
  it('原楼层加载前后都保留楼主置顶，折叠父楼不影响顶部副本', () => {
    const original = { ...reply(35, '@user1 #1 重要补充'), isPoster: true, isPinned: true };
    const pin = { ...original, isPinnedCopy: true };
    const initial = prepareReplyTrees([pin, reply(1), reply(2, '@user35 多谢')]);
    expect(initial.pinnedRows).toEqual([{ rowKey: 'thread-pin-35', reply: pin, floor: 35 }]);
    expect(ids(initial.source)).toEqual([[1], [2]]);

    const loaded = prepareReplyTrees([pin, reply(1), reply(2), original, reply(36, '@user35 #35')]);
    expect(loaded.pinnedRows).toEqual(initial.pinnedRows);
    expect(ids(loaded.source)).toEqual([[1, 35, 36], [2]]);
    const collapsed = buildReplyThreadRows(loaded.source[0].replies, undefined, new Set([1]));
    expect([...loaded.pinnedRows, ...collapsed.rows].map((row) => row.floor)).toEqual([35, 1]);
  });

  it('多条置顶保持原顺序，真实楼层仍独立构造对话树', () => {
    const regular = [reply(1), reply(2), reply(3, '另见 @user2 #2')];
    const pins = [regular[1], regular[0]].map((item) => ({ ...item, isPinnedCopy: true }));
    const { pinnedRows, source } = prepareReplyTrees([...pins, ...regular]);
    expect(pinnedRows.map((row) => row.floor)).toEqual([2, 1]);
    expect(ids(source)).toEqual([[1], [2], [3]]);
    const rows = source.flatMap((tree) => buildReplyThreadRows(tree.replies).rows);
    expect([...pinnedRows.map((row) => row.floor), ...rows.map((row) => row.floor)]).toEqual([
      2, 1, 1, 2, 3,
    ]);
  });
});

describe('stable reply trees', () => {
  it('freezes above/current trees while updating unread trees below the viewport', () => {
    const [a, b, c, d] = [reply(1), reply(2), reply(3), reply(4)];
    let state = createStableReplyTrees([tree(a), tree(b), tree(c)]);
    state = visitReplyTrees(state, [2]);
    const oldA = state.trees[0];
    const oldB = state.trees[1];
    state = reconcileReplyTrees(state, [
      tree(a, reply(100)),
      tree(b, reply(101)),
      tree(c, reply(102)),
      tree(d),
    ]);
    expect(ids(state.trees)).toEqual([[1], [2], [3, 102], [4]]);
    expect(state.trees[0]).toBe(oldA);
    expect(state.trees[1]).toBe(oldB);
    expect(pendingReplyCounts(state).get(1)).toBe(1);
    expect(pendingReplyCounts(state).get(2)).toBe(1);
    expect(pendingReplyCounts(state).get(3)).toBe(0);
  });

  it('keeps the exact displayed tree array when only protected trees receive arrivals', () => {
    const a = reply(1);
    let state = visitReplyTrees(createStableReplyTrees([tree(a)]), [1]);
    const displayed = state.trees;
    for (let id = 100; id < 120; id += 1) {
      state = reconcileReplyTrees(state, [tree(a, reply(id))]);
      expect(state.trees).toBe(displayed);
      expect(pendingReplyCounts(state).get(1)).toBe(1);
    }
  });

  it('does not insert into existing trees before the first viewability callback', () => {
    const a = reply(1);
    const state = reconcileReplyTrees(createStableReplyTrees([tree(a)]), [tree(a, reply(100))]);
    expect(ids(state.trees)).toEqual([[1]]);
    expect(pendingReplyCounts(state).get(1)).toBe(1);
  });

  it('merges unread trees while the viewport is still in the topic body', () => {
    const a = reply(1);
    let state = visitReplyTrees(createStableReplyTrees([tree(a)]), []);
    state = reconcileReplyTrees(state, [tree(a, reply(100))]);
    expect(ids(state.trees)).toEqual([[1, 100]]);
    expect(pendingReplyCounts(state).get(1)).toBe(0);
  });

  it('keeps read trees frozen when scrolling past the last reply into the footer', () => {
    const a = reply(1);
    let state = visitReplyTrees(createStableReplyTrees([tree(a)]), [1]);
    state = visitReplyTrees(state, []);
    state = reconcileReplyTrees(state, [tree(a, reply(100))]);
    expect(ids(state.trees)).toEqual([[1]]);
    state = visitReplyTrees(state, [1]);
    expect(ids(state.trees)).toEqual([[1, 100]]);
  });

  it('publishes pending replies on explicit expansion, then freezes subsequent arrivals again', () => {
    const a = reply(1);
    const child = reply(100);
    let state = visitReplyTrees(createStableReplyTrees([tree(a)]), [1]);
    state = reconcileReplyTrees(state, [tree(a, child)]);
    state = revealReplyTree(state, 1);
    expect(ids(state.trees)).toEqual([[1, 100]]);
    expect(pendingReplyCounts(state).get(1)).toBe(0);
    state = reconcileReplyTrees(state, [tree(a, child, reply(101))]);
    expect(ids(state.trees)).toEqual([[1, 100]]);
    expect(pendingReplyCounts(state).get(1)).toBe(1);
  });

  it('does not merge on leaving a tree, but merges it when the reader comes back', () => {
    const a = reply(1);
    const b = reply(2);
    let state = visitReplyTrees(createStableReplyTrees([tree(a), tree(b)]), [1]);
    state = reconcileReplyTrees(state, [tree(a, reply(100)), tree(b)]);
    state = visitReplyTrees(state, [2]);
    expect(ids(state.trees)).toEqual([[1], [2]]);
    state = visitReplyTrees(state, [1]);
    expect(ids(state.trees)).toEqual([[1, 100], [2]]);
  });

  it('reveals a jump target already loaded but deferred, without fetching another page', () => {
    const a = reply(1);
    let state = visitReplyTrees(createStableReplyTrees([tree(a)]), [1]);
    state = reconcileReplyTrees(state, [tree(a, reply(100))]);
    state = revealReplyFloor(state, 100);
    expect(ids(state.trees)).toEqual([[1, 100]]);
  });

  it('reveals a jump target that arrives later, and stops auto-merging after the jump', () => {
    const a = reply(1);
    const target = reply(100);
    let state = visitReplyTrees(createStableReplyTrees([tree(a)]), [1]);
    state = revealReplyFloor(state, 100);
    state = reconcileReplyTrees(state, [tree(a, target)]);
    expect(ids(state.trees)).toEqual([[1, 100]]);
    state = revealReplyFloor(state, null);
    state = reconcileReplyTrees(state, [tree(a, target, reply(101))]);
    expect(ids(state.trees)).toEqual([[1, 100]]);
  });

  it('applies edits and hidden/blocked removals rather than retaining stale content', () => {
    const a = reply(1);
    const edited = { ...a, content: 'edited' };
    let state = visitReplyTrees(createStableReplyTrees([tree(a, reply(2))]), [1]);
    state = reconcileReplyTrees(state, [tree(edited, reply(100))]);
    expect(state.trees[0].replies).toEqual([edited]);
    expect(pendingReplyCounts(state).get(1)).toBe(1);
  });

  it('resets all deferred data on changing topic/scope', () => {
    const state = createStableReplyTrees([tree(reply(999))]);
    expect(ids(state.trees)).toEqual([[999]]);
    expect(state.visible).toEqual([]);
    expect(state.protected.size).toBe(0);
    expect(state.revealFloor).toBeNull();
  });

  it('groups real trees and restores source order before rebuilding each snapshot', () => {
    const replies = [
      reply(1),
      reply(2),
      reply(3, '@user1 #1 child'),
      reply(4, '@user3 #3 grandchild'),
      reply(5, '@user1 #1 sibling'),
    ];
    const grouped = groupReplyTrees(buildReplyThreadRows(replies).rows);
    expect(ids(grouped)).toEqual([[1, 3, 4, 5], [2]]);
    const rebuilt = grouped.flatMap((item) => buildReplyThreadRows(item.replies).rows);
    expect(rebuilt.map((row) => [row.reply.id, row.depth, row.floor])).toEqual([
      [1, 0, 1],
      [3, 1, 3],
      [4, 2, 4],
      [5, 1, 5],
      [2, 0, 2],
    ]);
  });
});
