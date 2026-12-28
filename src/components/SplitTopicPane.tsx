import React from 'react';

import {
  SplitDetailPlaceholder,
  type SplitPlaceholderKey,
} from '@/components/SplitDetailPlaceholder';
import { TopicDetailContent } from '@/components/TopicDetailContent';
import type { SplitSelection } from '@/utils/splitSelection';

interface SplitTopicPaneProps {
  selection: SplitSelection | null;
  placeholder: SplitPlaceholderKey;
}

/** 双栏右栏：选中了帖子就显示帖子（带楼层时定位），否则显示该页面对应的占位。 */
export function SplitTopicPane({ selection, placeholder }: SplitTopicPaneProps) {
  if (!selection) return <SplitDetailPlaceholder tab={placeholder} />;
  // 换帖子（或同一个帖子换楼层）时重新挂载，保证每次都按新的楼层定位、草稿和阅读状态不串
  return (
    <TopicDetailContent
      key={`${selection.topicId}:${selection.floor ?? 0}:${selection.requestId ?? 0}`}
      topicId={selection.topicId}
      initialFloor={selection.floor}
      embedded
    />
  );
}
