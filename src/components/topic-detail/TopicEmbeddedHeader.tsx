import Ionicons from '@react-native-vector-icons/ionicons';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import React from 'react';
import { Pressable, Text, View } from 'react-native';

import type { AppColors, AppTypography } from '@/theme/tokens';

import { styles } from './styles';

export interface TopicEmbeddedHeaderProps {
  topicId: number;
  title: string;
  colors: AppColors;
  typography: AppTypography;
  isTopicModerated: boolean;
  onEmbeddedBack?: () => void;
  embeddedBackLabel?: string;
  onTopicMore: () => void;
}

export function TopicEmbeddedHeader({
  topicId,
  title,
  colors,
  typography,
  isTopicModerated,
  onEmbeddedBack,
  embeddedBackLabel,
  onTopicMore,
}: TopicEmbeddedHeaderProps) {
  return (
    <View
      style={[
        styles.embeddedHeader,
        { backgroundColor: colors.card, borderBottomColor: colors.divider },
      ]}
    >
      {onEmbeddedBack ? (
        <Pressable
          hitSlop={8}
          onPress={() => {
            void Haptics.selectionAsync();
            onEmbeddedBack();
          }}
          accessibilityRole="button"
          accessibilityLabel="返回节点列表"
          style={({ pressed }) => [styles.embeddedBackBtn, pressed && { opacity: 0.65 }]}
        >
          <Ionicons name="chevron-back" size={20} color={colors.brand} />
          <Text
            style={[typography.body, styles.embeddedBackText, { color: colors.brand }]}
            numberOfLines={1}
          >
            {embeddedBackLabel || '返回'}
          </Text>
        </Pressable>
      ) : null}
      <Text
        style={[typography.navTitle, styles.embeddedTitle, { color: colors.textPrimary }]}
        numberOfLines={1}
      >
        {title}
      </Text>
      <View style={styles.embeddedActions}>
        <Pressable
          hitSlop={8}
          onPress={() => {
            void Haptics.selectionAsync();
            router.push({ pathname: '/topic/[id]', params: { id: String(topicId) } });
          }}
          accessibilityRole="button"
          accessibilityLabel="全屏阅读"
          style={({ pressed }) => [styles.embeddedActionBtn, pressed && { opacity: 0.65 }]}
        >
          <Ionicons name="expand-outline" size={18} color={colors.textSecondary} />
        </Pressable>
        {!isTopicModerated ? (
          <Pressable
            hitSlop={8}
            onPress={() => {
              void Haptics.selectionAsync();
              onTopicMore();
            }}
            accessibilityRole="button"
            accessibilityLabel="更多操作"
            style={({ pressed }) => [styles.embeddedActionBtn, pressed && { opacity: 0.65 }]}
          >
            <Ionicons name="ellipsis-horizontal-circle" size={20} color={colors.textPrimary} />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}
