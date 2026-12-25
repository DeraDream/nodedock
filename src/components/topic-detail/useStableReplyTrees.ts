import type { OnViewableItemsChangedInfo } from '@legendapp/list/react-native';
import { useCallback, useMemo, useState } from 'react';

import type { Reply } from '@/api';
import type { DisplayRow } from '@/components/topic-detail/types';
import { projectThreadQuotes } from '@/utils/replyQuotes';
import { buildReplyThreadRows } from '@/utils/replyThreading';
import {
  createStableReplyTrees,
  groupReplyTrees,
  pendingReplyCounts,
  reconcileReplyTrees,
  revealReplyFloor,
  revealReplyTree,
  visitReplyTrees,
  type ReplyTreeSnapshot,
} from '@/utils/stableReplyTrees';

interface StableReplyTreesOptions {
  scope: string;
  enabled: boolean;
  replies: Reply[];
  opUsername?: string;
  collapsedIds: ReadonlySet<number>;
}

function projectTrees(
  trees: ReplyTreeSnapshot[],
  opUsername: string | undefined,
  collapsedIds: ReadonlySet<number>,
  previous: ReadonlyMap<ReplyTreeSnapshot, DisplayRow[]> = new Map(),
) {
  const cache = new Map<ReplyTreeSnapshot, DisplayRow[]>();
  const rows = trees.flatMap((tree) => {
    const projected =
      previous.get(tree) ??
      buildReplyThreadRows(tree.replies, opUsername, collapsedIds).rows.map((row) => ({
        rowKey: `thread-${row.reply.isPinnedCopy ? 'pin' : 'r'}-${row.reply.id}`,
        reply: row.reply,
        floor: row.floor,
        threadRow: row,
        threadRootId: tree.rootId,
      }));
    cache.set(tree, projected);
    return projected;
  });
  return { rows, cache };
}

export function useStableReplyTrees({
  scope,
  enabled,
  replies,
  opUsername,
  collapsedIds,
}: StableReplyTreesOptions) {
  const { source, quotesMap } = useMemo(() => {
    if (!enabled) return { source: [], quotesMap: null };
    const regularIds = new Set(
      replies.filter((reply) => !reply.isPinnedCopy).map((reply) => reply.id),
    );
    const deduped = replies.filter((reply) => !reply.isPinnedCopy || !regularIds.has(reply.id));
    const thread = buildReplyThreadRows(deduped, opUsername);
    return { source: groupReplyTrees(thread.rows), quotesMap: thread.quotesMap };
  }, [enabled, replies, opUsername]);
  const key = `${scope}:${enabled}`;
  const [stored, setStored] = useState(() => ({ key, state: createStableReplyTrees(source) }));
  let current = stored;
  // Synchronize during render, so a newly fetched page is never briefly published unfrozen.
  if (stored.key !== key || stored.state.source !== source) {
    current = {
      key,
      state:
        stored.key !== key
          ? createStableReplyTrees(source)
          : reconcileReplyTrees(stored.state, source),
    };
    setStored(current);
  }

  const pending = useMemo(() => pendingReplyCounts(current.state), [current.state]);
  const trees = current.state.trees;
  const [projection, setProjection] = useState(() => ({
    trees,
    opUsername,
    collapsedIds,
    result: projectTrees(trees, opUsername, collapsedIds),
  }));
  let presented = projection;
  if (
    projection.trees !== trees ||
    projection.opUsername !== opUsername ||
    projection.collapsedIds !== collapsedIds
  ) {
    presented = {
      trees,
      opUsername,
      collapsedIds,
      result: projectTrees(
        trees,
        opUsername,
        collapsedIds,
        projection.opUsername === opUsername && projection.collapsedIds === collapsedIds
          ? projection.result.cache
          : undefined,
      ),
    };
    setProjection(presented);
  }
  // Unaffected trees keep both their row keys and row object identities.
  const rows = presented.result.rows;
  const quotedRepliesMap = useMemo(
    () => (quotesMap ? projectThreadQuotes(rows, quotesMap, opUsername) : null),
    [rows, quotesMap, opUsername],
  );

  const onViewableItemsChanged = useCallback(
    (info: OnViewableItemsChangedInfo<DisplayRow>) => {
      const visible = [
        ...new Set(
          info.viewableItems
            .filter((token) => token.isViewable && token.item?.threadRootId !== undefined)
            .sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
            .map((token) => token.item.threadRootId!),
        ),
      ];
      setStored((previous) => {
        if (previous.key !== key) return previous;
        const state = visitReplyTrees(previous.state, visible);
        return state === previous.state ? previous : { ...previous, state };
      });
    },
    [key],
  );

  const revealTree = useCallback(
    (rootId: number) => {
      setStored((previous) =>
        previous.key !== key
          ? previous
          : {
              ...previous,
              state: revealReplyTree(previous.state, rootId),
            },
      );
      return source.find((tree) => tree.rootId === rootId)?.replies.map((reply) => reply.id) ?? [];
    },
    [key, source],
  );

  const revealFloor = useCallback(
    (floor: number | null) => {
      setStored((previous) =>
        previous.key !== key
          ? previous
          : {
              ...previous,
              state: revealReplyFloor(previous.state, floor),
            },
      );
    },
    [key],
  );

  return { rows, quotedRepliesMap, pending, revealTree, revealFloor, onViewableItemsChanged };
}
