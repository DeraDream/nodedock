import { Stack } from 'expo-router';
import React, { useCallback, useState } from 'react';

import type { TopicSummary } from '@/api';
import { HomeFeedContent } from '@/components/HomeFeedContent';
import { SafeScreen } from '@/components/SafeScreen';
import { SplitDetailPlaceholder } from '@/components/SplitDetailPlaceholder';
import { SplitLayout } from '@/components/SplitLayout';
import { TopicDetailContent } from '@/components/TopicDetailContent';
import { useDuoSplitLayout } from '@/hooks/useDuo';
import { useHeaderlessScreenOptions } from '@/hooks/useHeaderlessScreenOptions';
import { getSplitLeftPaneWidth, HOME_SPLIT_PANE_WIDTH } from '@/utils/splitLayout';

export default function HomeScreen() {
  const { isSplitMode, width } = useDuoSplitLayout();
  const screenOptions = useHeaderlessScreenOptions('首页', isSplitMode);
  const [selection, setSelection] = useState<{ id: number; revision: number } | null>(null);
  const selectedTopicId = selection?.id ?? null;

  const handleSelectTopic = useCallback((topic: TopicSummary) => {
    setSelection((previous) => ({ id: topic.id, revision: (previous?.revision ?? 0) + 1 }));
  }, []);

  if (!isSplitMode) {
    return <HomeFeedContent mode="screen" />;
  }

  const leftPaneWidth = getSplitLeftPaneWidth(width, HOME_SPLIT_PANE_WIDTH);

  return (
    <SafeScreen includeTop>
      <Stack.Screen options={screenOptions} />
      <SplitLayout
        leftWidth={leftPaneWidth}
        left={
          <HomeFeedContent
            mode="split-primary"
            selectedTopicId={selectedTopicId}
            onSelectTopic={handleSelectTopic}
          />
        }
        right={
          selection ? (
            <TopicDetailContent
              key={`${selection.id}:${selection.revision}`}
              topicId={selection.id}
              embedded
            />
          ) : (
            <SplitDetailPlaceholder tab="home" />
          )
        }
      />
    </SafeScreen>
  );
}
