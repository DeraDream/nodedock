import { useMemo } from 'react';

import type { Reply } from '@/api';
import type { DisplayRow } from '@/components/topic-detail/types';
import { buildReplyThreadRows } from '@/utils/replyThreading';
import { prepareReplyTrees, type ReplyTreeSnapshot } from '@/utils/stableReplyTrees';

interface StableReplyTreesOptions {
  enabled: boolean;
  replies: Reply[];
  opUsername?: string;
  collapsedIds: ReadonlySet<number>;
}

export function projectExpandedReplyTrees(
  source: ReplyTreeSnapshot[],
  opUsername: string | undefined,
  collapsedIds: ReadonlySet<number>,
): DisplayRow[] {
  return source.flatMap((tree) =>
    buildReplyThreadRows(tree.replies, opUsername, collapsedIds).rows.map((row) => ({
      rowKey: `thread-r-${row.reply.id}`,
      reply: row.reply,
      floor: row.floor,
      threadRow: row,
      threadRootId: tree.rootId,
    })),
  );
}

/** Merge newly loaded replies immediately; manual thread collapse is preserved. */
export function useStableReplyTrees({
  enabled,
  replies,
  opUsername,
  collapsedIds,
}: StableReplyTreesOptions) {
  const { pinnedRows, source } = useMemo(
    () => (enabled ? prepareReplyTrees(replies, opUsername) : { pinnedRows: [], source: [] }),
    [enabled, replies, opUsername],
  );
  const rows = useMemo<DisplayRow[]>(() => {
    const treeRows = projectExpandedReplyTrees(source, opUsername, collapsedIds);
    return [...pinnedRows, ...treeRows];
  }, [source, pinnedRows, opUsername, collapsedIds]);
  return { rows };
}
