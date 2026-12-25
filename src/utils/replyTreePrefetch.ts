export const REPLY_TREE_PREFETCH_PAGES = 20;
export const REPLY_TREE_PREFETCH_DELAY_MS = 400;

export interface ReplyTreePrefetchProgress {
  loadedPages: number;
  targetPages: number;
}

interface ReplyTreePrefetchInput {
  anchorPage: number;
  lastLoadedPage?: number;
  totalPages?: number;
  hasNextPage: boolean;
}

/** The initial page counts toward the budget; earlier pages never consume it. */
export function getReplyTreePrefetchProgress({
  anchorPage,
  lastLoadedPage,
  totalPages,
  hasNextPage,
}: ReplyTreePrefetchInput): ReplyTreePrefetchProgress | null {
  if (lastLoadedPage === undefined || !hasNextPage) return null;
  const start = Math.max(1, Math.floor(anchorPage));
  const end = Math.min(
    start + REPLY_TREE_PREFETCH_PAGES - 1,
    totalPages && totalPages > 0 ? Math.floor(totalPages) : Infinity,
  );
  const targetPages = Math.max(0, end - start + 1);
  const loadedPages = Math.max(0, lastLoadedPage - start + 1);
  if (loadedPages >= targetPages) return null;
  return { loadedPages, targetPages };
}
