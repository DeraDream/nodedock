import { useLocalSearchParams } from 'expo-router';
import React from 'react';

import { NodeDetailContent } from '@/components/NodeDetailContent';
import { SafeScreen } from '@/components/SafeScreen';
import { SplitLayout } from '@/components/SplitLayout';
import { SplitTopicPane } from '@/components/SplitTopicPane';
import { useSplitOwnerKey, useSplitTopicPane } from '@/hooks/useSplitTopicPane';
import { getSplitLeftPaneWidth, LIST_SPLIT_PANE_WIDTH } from '@/utils/splitLayout';

export default function NodeDetailScreen() {
  const { name, widgetSync } = useLocalSearchParams<{ name: string; widgetSync?: string }>();
  const nodeName = name ?? '';
  const splitPane = useSplitTopicPane(useSplitOwnerKey(`node:${nodeName}`));

  if (!splitPane.isSplitMode) {
    return (
      <NodeDetailContent
        nodeName={nodeName}
        widgetSync={widgetSync}
        openTopic={splitPane.openTopic}
      />
    );
  }

  return (
    <SafeScreen>
      <SplitLayout
        leftWidth={getSplitLeftPaneWidth(splitPane.width, LIST_SPLIT_PANE_WIDTH)}
        left={
          <NodeDetailContent
            nodeName={nodeName}
            widgetSync={widgetSync}
            inSplitPane
            selectedTopicId={splitPane.selectedTopicId}
            openTopic={splitPane.openTopic}
          />
        }
        right={<SplitTopicPane selection={splitPane.selection} placeholder="node" />}
      />
    </SafeScreen>
  );
}
