import type { ViewMode } from '@/theme/ThemeProvider';
import type { ReplyThreadRow } from '@/utils/replyThreading';

/** Join virtualized floors into one visual card per top-level conversation. */
export function getReplyCardEdges(
  viewMode: ViewMode,
  threadRow?: Pick<ReplyThreadRow, 'depth' | 'isTreeEnd'>,
): { top: boolean; bottom: boolean } | null {
  if (viewMode !== 'card') return null;
  return {
    top: !threadRow || threadRow.depth === 0,
    bottom: !threadRow || threadRow.isTreeEnd,
  };
}
