import { Stack } from 'expo-router';
import React, { useCallback, useState } from 'react';

import type { NodeSummary, TopicSummary } from '@/api';
import { NodeDetailContent } from '@/components/NodeDetailContent';
import { NodesListContent } from '@/components/NodesListContent';
import { SafeScreen } from '@/components/SafeScreen';
import { SplitDetailPlaceholder } from '@/components/SplitDetailPlaceholder';
import { SplitLayout } from '@/components/SplitLayout';
import { TopicDetailContent } from '@/components/TopicDetailContent';
import { useDuoSplitLayout } from '@/hooks/useDuo';
import { useHeaderlessScreenOptions } from '@/hooks/useHeaderlessScreenOptions';
import { getSplitLeftPaneWidth, NODES_SPLIT_PANE_WIDTH } from '@/utils/splitLayout';

interface EmbeddedNodeTopic {
  id: number;
  nodeTitle: string;
}

export default function NodesScreen() {
  const { isSplitMode, width } = useDuoSplitLayout();
  const screenOptions = useHeaderlessScreenOptions('节点', isSplitMode);
  const [selectedNodeName, setSelectedNodeName] = useState<string | null>(null);
  const [selectedTopic, setSelectedTopic] = useState<EmbeddedNodeTopic | null>(null);

  const handleSelectNode = useCallback((node: NodeSummary) => {
    setSelectedNodeName(node.name);
    setSelectedTopic(null);
  }, []);

  const handleOpenNodeTopic = useCallback((topic: TopicSummary, nodeTitle: string) => {
    setSelectedTopic({ id: topic.id, nodeTitle });
  }, []);

  if (!isSplitMode) {
    return <NodesListContent mode="screen" />;
  }

  const leftPaneWidth = getSplitLeftPaneWidth(width, NODES_SPLIT_PANE_WIDTH);

  return (
    <SafeScreen includeTop>
      <Stack.Screen options={screenOptions} />
      <SplitLayout
        leftWidth={leftPaneWidth}
        left={
          <NodesListContent
            mode="split-primary"
            selectedNodeName={selectedNodeName}
            onSelectNode={handleSelectNode}
          />
        }
        right={
          selectedTopic ? (
            <TopicDetailContent
              topicId={selectedTopic.id}
              embedded
              onEmbeddedBack={() => setSelectedTopic(null)}
              embeddedBackLabel={selectedTopic.nodeTitle}
            />
          ) : selectedNodeName ? (
            <NodeDetailContent
              nodeName={selectedNodeName}
              embedded
              onOpenTopic={handleOpenNodeTopic}
            />
          ) : (
            <SplitDetailPlaceholder tab="nodes" />
          )
        }
      />
    </SafeScreen>
  );
}
