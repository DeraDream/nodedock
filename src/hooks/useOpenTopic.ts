import { router } from 'expo-router';
import { useCallback } from 'react';

import type { TopicSummary } from '@/api/types';
import type { OpenTopicOptions } from '@/hooks/useSplitTopicPane';

export function useOpenTopic(onSelectTopic?: (topic: TopicSummary) => void) {
  return useCallback(
    (topic: TopicSummary | number, options?: OpenTopicOptions) => {
      if (typeof topic !== 'number' && onSelectTopic && !options?.floor) {
        onSelectTopic(topic);
        return;
      }
      const id = typeof topic === 'number' ? topic : topic.id;
      const floor = options?.floor;
      const params: { id: string; floor?: string } = { id: String(id) };
      if (typeof floor === 'number' && Number.isSafeInteger(floor) && floor >= 0) {
        params.floor = String(floor);
      }
      router.push({ pathname: '/topic/[id]', params });
    },
    [onSelectTopic],
  );
}
