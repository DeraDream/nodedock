import type { LegendListRef } from '@legendapp/list/react-native';
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';

import type { QuotedReply } from '@/utils/replyQuotes';

const HIGHLIGHT_DURATION_MS = 1400;

/** 回复的短暂高亮（跳到楼层、点引用时闪一下）。切换主题时清除。 */
export function useReplyHighlight(topicId: number, listRef: RefObject<LegendListRef | null>) {
  const [highlightedReplyId, setHighlightedReplyId] = useState<number | null>(null);
  const [prevTopicId, setPrevTopicId] = useState(topicId);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  if (prevTopicId !== topicId) {
    setPrevTopicId(topicId);
    setHighlightedReplyId(null);
  }

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const flashHighlightReply = useCallback((replyId: number) => {
    setHighlightedReplyId(replyId);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      setHighlightedReplyId((curr) => (curr === replyId ? null : curr));
    }, HIGHLIGHT_DURATION_MS);
  }, []);

  /** 点引用：滚到被引用的回复并高亮。 */
  const handlePressQuotedReply = useCallback(
    (quoted: QuotedReply) => {
      listRef.current?.scrollToIndex({
        index: quoted.listIndex,
        animated: true,
        viewPosition: 0.2,
      });
      flashHighlightReply(quoted.reply.id);
    },
    [flashHighlightReply, listRef],
  );

  return { highlightedReplyId, flashHighlightReply, handlePressQuotedReply };
}
