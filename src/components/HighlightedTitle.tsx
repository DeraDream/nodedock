import React, { useMemo } from 'react';
import { Text } from 'react-native';

import { useHighlightKeywords } from '@/store/keywordAlerts';
import { splitTitleByKeywords } from '@/utils/keywordAlerts';

interface HighlightedTitleProps {
  title: string;
  color: string;
}

/**
 * 列表标题：命中关键词的部分用强调色加粗。要放在外层 <Text> 里使用。
 * 没有关键词（或高亮关闭）时直接返回原标题字符串，不增加任何额外节点。
 */
export function HighlightedTitle({ title, color }: HighlightedTitleProps) {
  const keywords = useHighlightKeywords();
  const segments = useMemo(
    () => (keywords.length === 0 ? null : splitTitleByKeywords(title, keywords)),
    [title, keywords],
  );
  if (!segments || segments.length === 1) return <>{title}</>;
  return (
    <>
      {segments.map((segment, index) =>
        segment.hit ? (
          <Text key={index} style={{ color, fontWeight: '700' }}>
            {segment.text}
          </Text>
        ) : (
          segment.text
        ),
      )}
    </>
  );
}
