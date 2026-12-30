import * as Haptics from 'expo-haptics';
import { Stack } from 'expo-router';
import React from 'react';
import { Platform } from 'react-native';

import { REPORT_UI_ENABLED } from '@/constants/features';
import type { AppColors } from '@/theme/tokens';
import { REPORT_REASONS } from '@/utils/moderationActions';

export interface TopicToolbarsProps {
  colors: AppColors;
  isTopicModerated: boolean;
  isDuo: boolean;
  composerOpen: boolean;
  canEditTopic?: boolean;
  topicAuthorName?: string;
  isSelfTopicAuthor?: boolean;
  onTopicMore: () => void;
  onEditTopic?: () => void;
  onShareTopic?: () => void;
  onCopyTopicLink?: () => void;
  onOpenTopicInBrowser?: () => void;
  onHideTopic?: () => void;
  onReportTopic?: (reason: string) => void;
  onBlockTopicAuthor?: () => void;
  onOpenComposer: () => void;
  /** 只看楼主是否开启。 */
  isOpOnly?: boolean;
  /** 当前主题有未发送的回复草稿。 */
  hasReplyDraft?: boolean;
  onJumpToFloor?: () => void;
  onToggleOpOnly?: () => void;
  onFind?: () => void;
  onShowOutline?: () => void;
  isReverseReplies?: boolean;
  onToggleReverseReplies?: () => void;
}

export function TopicToolbars({
  colors,
  isTopicModerated,
  isDuo,
  composerOpen,
  canEditTopic = false,
  topicAuthorName,
  isSelfTopicAuthor = false,
  onTopicMore,
  onEditTopic,
  onShareTopic,
  onCopyTopicLink,
  onOpenTopicInBrowser,
  onHideTopic,
  onReportTopic,
  onBlockTopicAuthor,
  onOpenComposer,
  isOpOnly = false,
  hasReplyDraft = false,
  onJumpToFloor,
  onToggleOpOnly,
  onFind,
  onShowOutline,
  isReverseReplies = false,
  onToggleReverseReplies,
}: TopicToolbarsProps) {
  const useNativeIosMenu =
    Platform.OS === 'ios' &&
    Boolean(
      onShareTopic && onCopyTopicLink && onOpenTopicInBrowser && onHideTopic && onReportTopic,
    );

  return (
    <>
      {!isTopicModerated ? (
        <Stack.Toolbar placement="right">
          {useNativeIosMenu ? (
            <Stack.Toolbar.Menu icon="ellipsis.circle" accessibilityLabel="更多操作">
              {onJumpToFloor || onToggleOpOnly ? (
                <Stack.Toolbar.Menu inline title="阅读">
                  {onJumpToFloor ? (
                    <Stack.Toolbar.MenuAction icon="arrow.down.to.line" onPress={onJumpToFloor}>
                      跳到楼层…
                    </Stack.Toolbar.MenuAction>
                  ) : null}
                  {onFind ? (
                    <Stack.Toolbar.MenuAction icon="magnifyingglass" onPress={onFind}>
                      帖内查找…
                    </Stack.Toolbar.MenuAction>
                  ) : null}
                  {onShowOutline ? (
                    <Stack.Toolbar.MenuAction icon="list.bullet.indent" onPress={onShowOutline}>
                      目录
                    </Stack.Toolbar.MenuAction>
                  ) : null}
                  {onToggleReverseReplies ? (
                    <Stack.Toolbar.MenuAction
                      icon="arrow.up.arrow.down"
                      isOn={isReverseReplies}
                      onPress={onToggleReverseReplies}
                    >
                      楼层倒序
                    </Stack.Toolbar.MenuAction>
                  ) : null}
                  {onToggleOpOnly ? (
                    <Stack.Toolbar.MenuAction
                      icon="person.crop.circle"
                      isOn={isOpOnly}
                      onPress={onToggleOpOnly}
                    >
                      只看楼主
                    </Stack.Toolbar.MenuAction>
                  ) : null}
                </Stack.Toolbar.Menu>
              ) : null}
              {canEditTopic && onEditTopic ? (
                <Stack.Toolbar.MenuAction icon="pencil" onPress={onEditTopic}>
                  编辑此主题
                </Stack.Toolbar.MenuAction>
              ) : null}
              <Stack.Toolbar.Menu inline title="分享">
                <Stack.Toolbar.MenuAction icon="square.and.arrow.up" onPress={onShareTopic}>
                  分享
                </Stack.Toolbar.MenuAction>
                <Stack.Toolbar.MenuAction icon="link" onPress={onCopyTopicLink}>
                  复制链接
                </Stack.Toolbar.MenuAction>
                <Stack.Toolbar.MenuAction icon="safari" onPress={onOpenTopicInBrowser}>
                  在浏览器中打开
                </Stack.Toolbar.MenuAction>
              </Stack.Toolbar.Menu>
              <Stack.Toolbar.Menu inline title="管理">
                <Stack.Toolbar.MenuAction icon="eye.slash" onPress={onHideTopic}>
                  隐藏此主题
                </Stack.Toolbar.MenuAction>
                {REPORT_UI_ENABLED ? (
                  <Stack.Toolbar.Menu icon="exclamationmark.bubble" title="举报此主题">
                    {REPORT_REASONS.map((reason) => (
                      <Stack.Toolbar.MenuAction
                        key={reason}
                        onPress={() => onReportTopic?.(reason)}
                      >
                        {reason}
                      </Stack.Toolbar.MenuAction>
                    ))}
                  </Stack.Toolbar.Menu>
                ) : null}
                {topicAuthorName && !isSelfTopicAuthor && onBlockTopicAuthor ? (
                  <Stack.Toolbar.MenuAction
                    icon="hand.raised"
                    destructive
                    onPress={onBlockTopicAuthor}
                  >
                    {`屏蔽作者 @${topicAuthorName}`}
                  </Stack.Toolbar.MenuAction>
                ) : null}
              </Stack.Toolbar.Menu>
            </Stack.Toolbar.Menu>
          ) : (
            <Stack.Toolbar.Button
              icon="ellipsis.circle"
              accessibilityLabel="更多操作"
              onPress={() => {
                void Haptics.selectionAsync();
                onTopicMore();
              }}
            >
              更多
            </Stack.Toolbar.Button>
          )}
        </Stack.Toolbar>
      ) : null}
      {!isTopicModerated && isDuo && !composerOpen ? (
        <Stack.Toolbar
          placement="bottom"
          tintColor={colors.textPrimary}
          backgroundColor={colors.card}
        >
          <Stack.Toolbar.Spacer />
          <Stack.Toolbar.Button
            icon={hasReplyDraft ? 'bubble.left.and.text.bubble.right' : 'bubble.left'}
            tintColor={hasReplyDraft ? colors.brand : undefined}
            accessibilityLabel={hasReplyDraft ? '继续回复（有草稿）' : '回复'}
            onPress={() => {
              void Haptics.selectionAsync();
              onOpenComposer();
            }}
          >
            {hasReplyDraft ? '继续回复' : '回复'}
          </Stack.Toolbar.Button>
        </Stack.Toolbar>
      ) : null}
    </>
  );
}
