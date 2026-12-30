import type { Reply } from '@/api';
import type { DisplayRow } from '@/components/topic-detail/types';
import { buildReplyThreadRows, type ReplyThreadRow } from '@/utils/replyThreading';

export interface ReplyTreeSnapshot {
  rootId: number;
  replies: Reply[];
}

export interface StableReplyTreesState {
  source: ReplyTreeSnapshot[];
  trees: ReplyTreeSnapshot[];
  visible: number[];
  hasViewport: boolean;
  protected: ReadonlySet<number>;
  revealFloor: number | null;
}

/** 置顶副本单独展示，不参与父子关系、折叠或引用解析，即使原楼层尚未加载。 */
export function prepareReplyTrees(replies: readonly Reply[], opUsername?: string) {
  const pinnedRows: DisplayRow[] = [];
  const regular: Reply[] = [];
  const regularIndexById = new Map<number, number>();
  for (const reply of replies) {
    if (reply.isPinnedCopy) {
      pinnedRows.push({
        rowKey: `thread-pin-${reply.id}`,
        reply,
        floor: reply.floor ?? pinnedRows.length + 1,
      });
    } else {
      const existingIndex = regularIndexById.get(reply.id);
      if (existingIndex === undefined) {
        regularIndexById.set(reply.id, regular.length);
        regular.push(reply);
      } else if (reply.isHot && !regular[existingIndex].isHot) {
        regular[existingIndex] = { ...regular[existingIndex], isHot: true };
      }
    }
  }
  // Preserve server order separately: parent resolution still needs floor order.
  const serverOrder = new Map(regular.map((reply, index) => [reply.id, index]));
  const inFloorOrder = regular
    .map((reply, index) => ({ reply, index }))
    .sort(
      (a, b) =>
        (a.reply.floor ?? a.index + 1) - (b.reply.floor ?? b.index + 1) || a.index - b.index,
    )
    .map(({ reply }) => reply);
  const thread = buildReplyThreadRows(inFloorOrder, opUsername, undefined, serverOrder);
  return { pinnedRows, source: groupReplyTrees(thread.rows), serverOrder };
}

export function groupReplyTrees(rows: readonly ReplyThreadRow[]): ReplyTreeSnapshot[] {
  const groups: ReplyThreadRow[][] = [];
  for (const row of rows) {
    if (row.depth === 0 || groups.length === 0) groups.push([]);
    groups[groups.length - 1].push(row);
  }
  return groups.map((group) => ({
    rootId: group[0].reply.id,
    // Thread building expects source order, not depth-first display order.
    replies: group
      .sort((a, b) => a.replyIndex - b.replyIndex)
      .map((row) =>
        row.reply.floor === undefined ? { ...row.reply, floor: row.floor } : row.reply,
      ),
  }));
}

export function createStableReplyTrees(source: ReplyTreeSnapshot[]): StableReplyTreesState {
  return {
    source,
    trees: source,
    visible: [],
    hasViewport: false,
    protected: new Set(),
    revealFloor: null,
  };
}

function reuseTree(previous: ReplyTreeSnapshot | undefined, next: ReplyTreeSnapshot) {
  return previous &&
    previous.replies.length === next.replies.length &&
    previous.replies.every((reply, index) => reply === next.replies[index])
    ? previous
    : next;
}

/** Background arrivals cannot change membership of a tree at/above the reading frontier. */
export function reconcileReplyTrees(
  state: StableReplyTreesState,
  source: ReplyTreeSnapshot[],
  revealRoots: ReadonlySet<number> = new Set(),
): StableReplyTreesState {
  const previous = new Map(state.trees.map((tree) => [tree.rootId, tree]));
  const protectedOwners = new Map<number, number>();
  for (const tree of state.trees) {
    if (!state.hasViewport || state.protected.has(tree.rootId)) {
      for (const reply of tree.replies) protectedOwners.set(reply.id, tree.rootId);
    }
  }
  const trees = source.map((latest) => {
    const old = previous.get(latest.rootId);
    const reveal =
      revealRoots.has(latest.rootId) ||
      latest.replies.some((reply) => reply.floor === state.revealFloor);
    const hasProtectedMove = latest.replies.some((reply) => {
      const owner = protectedOwners.get(reply.id);
      return owner !== undefined && owner !== latest.rootId;
    });
    if (
      reveal ||
      (!hasProtectedMove && (!old || (state.hasViewport && !state.protected.has(latest.rootId))))
    ) {
      return reuseTree(old, latest);
    }
    if (!old) {
      return {
        rootId: latest.rootId,
        replies: latest.replies.filter(
          (reply) => reply.id === latest.rootId || !protectedOwners.has(reply.id),
        ),
      };
    }
    // Still apply edits, hiding and blocking immediately; only new membership is deferred.
    const current = new Map(latest.replies.map((reply) => [reply.id, reply]));
    return reuseTree(old, {
      rootId: old.rootId,
      replies: old.replies.flatMap((reply) => {
        const updated = current.get(reply.id);
        return updated ? [updated] : [];
      }),
    });
  });
  // If an orphan is reparented into a frozen tree, keep its old visible subtree
  // until the destination is revealed. Otherwise it would disappear altogether.
  const latestById = new Map(
    source.flatMap((tree) => tree.replies.map((reply) => [reply.id, reply] as const)),
  );
  const shownIds = new Set(trees.flatMap((tree) => tree.replies.map((reply) => reply.id)));
  state.trees.forEach((old, previousIndex) => {
    const remaining = old.replies.flatMap((reply) => {
      const latest = latestById.get(reply.id);
      if (!latest || shownIds.has(reply.id)) return [];
      shownIds.add(reply.id);
      return [latest];
    });
    if (remaining.length) {
      const retained = reuseTree(old.rootId === remaining[0].id ? old : undefined, {
        rootId: remaining[0].id,
        replies: remaining,
      });
      trees.splice(Math.min(previousIndex, trees.length), 0, retained);
    }
  });
  return {
    ...state,
    source,
    trees:
      trees.length === state.trees.length && trees.every((tree, i) => tree === state.trees[i])
        ? state.trees
        : trees,
  };
}

export function visitReplyTrees(
  state: StableReplyTreesState,
  visible: number[],
): StableReplyTreesState {
  if (
    state.hasViewport &&
    visible.length === state.visible.length &&
    visible.every((id, i) => id === state.visible[i])
  )
    return state;
  if (visible.length === 0) {
    return reconcileReplyTrees({ ...state, visible, hasViewport: true }, state.source);
  }
  const previousVisible = new Set(state.visible);
  const entered = new Set(
    visible.filter((id) => state.protected.has(id) && !previousVisible.has(id)),
  );

  const lastVisibleIndex = Math.max(
    ...visible.map((id) => state.trees.findIndex((tree) => tree.rootId === id)),
  );
  const protectedRoots = new Set(state.protected);
  for (let i = 0; i <= lastVisibleIndex; i += 1) protectedRoots.add(state.trees[i].rootId);
  return reconcileReplyTrees(
    { ...state, visible, hasViewport: true, protected: protectedRoots },
    state.source,
    entered,
  );
}

export function revealReplyTree(
  state: StableReplyTreesState,
  rootId: number,
): StableReplyTreesState {
  return reconcileReplyTrees(state, state.source, new Set([rootId]));
}

export function revealReplyFloor(
  state: StableReplyTreesState,
  floor: number | null,
): StableReplyTreesState {
  return reconcileReplyTrees({ ...state, revealFloor: floor }, state.source);
}

export function pendingReplyCounts(state: StableReplyTreesState): Map<number, number> {
  const shown = new Map(
    state.trees.map((tree) => [tree.rootId, new Set(tree.replies.map((reply) => reply.id))]),
  );
  return new Map(
    state.source.map((tree) => [
      tree.rootId,
      tree.replies.filter((reply) => !shown.get(tree.rootId)?.has(reply.id)).length,
    ]),
  );
}
