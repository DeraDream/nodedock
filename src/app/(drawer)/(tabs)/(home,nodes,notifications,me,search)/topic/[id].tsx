import { useLocalSearchParams } from 'expo-router';
import React from 'react';

import { TopicDetailContent } from '@/components/TopicDetailContent';
import { parseFloorParam } from '@/utils/searchTopicLink';

export default function TopicDetailScreen() {
  const { id, floor } = useLocalSearchParams<{ id: string; floor?: string }>();
  return <TopicDetailContent topicId={Number(id ?? 0)} initialFloor={parseFloorParam(floor)} />;
}
