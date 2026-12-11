import * as Haptics from 'expo-haptics';
import { Stack } from 'expo-router';
import React from 'react';

import type { AppColors } from '@/theme/tokens';

export interface TopicToolbarsProps {
  colors: AppColors;
  isTopicModerated: boolean;
  isDuo: boolean;
  composerOpen: boolean;
  isCollected: boolean;
  isTogglingFavorite: boolean;
  isTopicThanked: boolean;
  isThankingTopic: boolean;
  onTopicMore: () => void;
  onOpenComposer: () => void;
  onToggleFavorite: () => void;
  onThankTopic: () => void;
}

export function TopicToolbars({
  colors,
  isTopicModerated,
  isDuo,
  composerOpen,
  isCollected,
  isTogglingFavorite,
  isTopicThanked,
  isThankingTopic,
  onTopicMore,
  onOpenComposer,
  onToggleFavorite,
  onThankTopic,
}: TopicToolbarsProps) {
  return (
    <>
      {!isTopicModerated ? (
        <Stack.Toolbar placement="right">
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
        </Stack.Toolbar>
      ) : null}
      {!isTopicModerated && isDuo && !composerOpen ? (
        <Stack.Toolbar
          placement="bottom"
          tintColor={colors.textPrimary}
          backgroundColor={colors.card}
        >
          <Stack.Toolbar.Button
            icon="bubble.left"
            accessibilityLabel="回复"
            onPress={() => {
              void Haptics.selectionAsync();
              onOpenComposer();
            }}
          >
            回复
          </Stack.Toolbar.Button>
          <Stack.Toolbar.Spacer />
          <Stack.Toolbar.Button
            icon={isCollected ? 'bookmark.fill' : 'bookmark'}
            tintColor={isCollected ? colors.brand : undefined}
            disabled={isTogglingFavorite}
            accessibilityLabel={isCollected ? '取消收藏' : '收藏'}
            onPress={() => {
              void Haptics.selectionAsync();
              onToggleFavorite();
            }}
          >
            {isCollected ? '已收藏' : '收藏'}
          </Stack.Toolbar.Button>
          <Stack.Toolbar.Button
            icon={isTopicThanked ? 'heart.fill' : 'heart'}
            tintColor={isTopicThanked ? colors.brand : undefined}
            disabled={isTopicThanked || isThankingTopic}
            accessibilityLabel={isTopicThanked ? '已感谢' : '感谢'}
            onPress={() => {
              void Haptics.selectionAsync();
              onThankTopic();
            }}
          >
            {isTopicThanked ? '已感谢' : '感谢'}
          </Stack.Toolbar.Button>
        </Stack.Toolbar>
      ) : null}
    </>
  );
}
