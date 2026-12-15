import React from 'react';

import {
  MemberProfileContent,
  type MemberProfileContentProps,
} from '@/components/MemberProfileContent';
import { SplitLayout } from '@/components/SplitLayout';
import { SplitTopicPane } from '@/components/SplitTopicPane';
import { useSplitOwnerKey, useSplitTopicPane } from '@/hooks/useSplitTopicPane';
import { getSplitLeftPaneWidth, LIST_SPLIT_PANE_WIDTH } from '@/utils/splitLayout';

interface MemberProfileSplitProps extends Omit<
  MemberProfileContentProps,
  'onOpenTopic' | 'selectedTopicId'
> {
  /** 页面标识，例如 profile、member:alice。 */
  owner: string;
}

/**
 * 个人主页（自己的 / 别人的）的双栏接入：
 * 双栏时左栏是个人主页（主题、回复、收藏、历史列表），点帖子在右栏打开；单栏时照旧推入帖子页。
 */
export function MemberProfileSplit({ owner, ...props }: MemberProfileSplitProps) {
  const splitPane = useSplitTopicPane(useSplitOwnerKey(owner));
  const content = (
    <MemberProfileContent
      {...props}
      onOpenTopic={splitPane.openTopic}
      selectedTopicId={splitPane.selectedTopicId}
    />
  );

  if (!splitPane.isSplitMode) return content;

  return (
    <SplitLayout
      leftWidth={getSplitLeftPaneWidth(splitPane.width, LIST_SPLIT_PANE_WIDTH)}
      left={content}
      right={<SplitTopicPane selection={splitPane.selection} placeholder="profile" />}
    />
  );
}
