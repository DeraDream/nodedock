import { useCallback, useEffect, useRef, useState } from 'react';

const HIGHLIGHT_DURATION_MS = 1400;

/** 回复的短暂高亮（跳到楼层时闪一下）。切换主题时清除。 */
export function useReplyHighlight(topicId: number) {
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

  return { highlightedReplyId, flashHighlightReply };
}
