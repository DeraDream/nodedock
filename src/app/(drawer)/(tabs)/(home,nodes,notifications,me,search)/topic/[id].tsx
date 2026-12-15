import { useLocalSearchParams } from 'expo-router';
import React from 'react';

import { TopicDetailContent } from '@/components/TopicDetailContent';
import { useReturnToSplitOwner } from '@/hooks/useReturnToSplitOwner';
import { parseFloorParam } from '@/utils/searchTopicLink';
import { parseSplitOwnerParam } from '@/utils/splitSelection';

export default function TopicDetailScreen() {
  const { id, floor, src } = useLocalSearchParams<{ id: string; floor?: string; src?: string }>();
  const topicId = Number(id ?? 0);
  const initialFloor = parseFloorParam(floor);
  // 从双栏列表页折叠后推入的帖子页：窗口再展开成双栏时，退回列表页，右栏继续显示这个帖子
  useReturnToSplitOwner({ topicId, floor: initialFloor, owner: parseSplitOwnerParam(src) });
  return <TopicDetailContent topicId={topicId} initialFloor={initialFloor} />;
}
