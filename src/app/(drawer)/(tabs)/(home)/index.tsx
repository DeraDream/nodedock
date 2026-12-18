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
  const [selectedTopicId, setSelectedTopicId] = useState<number | null>(null);

  const handleSelectTopic = useCallback((topic: TopicSummary) => {
    setSelectedTopicId(topic.id);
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
          selectedTopicId ? (
            <TopicDetailContent topicId={selectedTopicId} embedded />
          ) : (
            <SplitDetailPlaceholder tab="home" />
          )
        }
      />
    </SafeScreen>
  );
}
