import Ionicons from '@react-native-vector-icons/ionicons';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { DrumstickIcon } from '@/components/DrumstickIcon';
import type { AppColors, AppTypography } from '@/theme/tokens';
import { spacing } from '@/theme/tokens';

interface Props {
  colors: AppColors;
  typography: AppTypography;
  upvoted: boolean;
  downvoted?: boolean;
  dislikeCount?: number;
  chickenLegged: boolean;
  collected: boolean;
  likeCount?: number;
  chickenLegCount?: number;
  favoriteCount?: number;
  reacting: boolean;
  downvoting: boolean;
  collecting: boolean;
  onUpvote: () => void;
  onDownvote: () => void;
  onChickenLeg: () => void;
  onFavorite: () => void;
  onTransfer?: () => void;
  onBlockAuthor?: () => void;
}

export function TopicReactions({
  colors,
  typography,
  upvoted,
  downvoted,
  dislikeCount,
  chickenLegged,
  collected,
  likeCount,
  chickenLegCount,
  favoriteCount,
  reacting,
  downvoting,
  collecting,
  onUpvote,
  onDownvote,
  onChickenLeg,
  onFavorite,
  onTransfer,
  onBlockAuthor,
}: Props) {
  const items = [
    {
      key: 'like',
      label: upvoted ? '已点赞' : '点赞',
      icon: upvoted ? ('thumbs-up' as const) : ('thumbs-up-outline' as const),
      count: likeCount,
      active: upvoted,
      disabled: reacting,
      action: onUpvote,
    },
    {
      key: 'chicken',
      label: chickenLegged ? '已加鸡腿' : '加鸡腿',
      count: chickenLegCount,
      active: chickenLegged,
      disabled: reacting,
      action: onChickenLeg,
    },
    {
      key: 'downvote',
      label: downvoted ? '已反对' : '反对',
      icon: downvoted ? ('thumbs-down' as const) : ('thumbs-down-outline' as const),
      count: dislikeCount,
      active: Boolean(downvoted),
      disabled: downvoting,
      action: onDownvote,
    },
    {
      key: 'favorite',
      label: collected ? '取消收藏' : '收藏',
      icon: collected ? ('bookmark' as const) : ('bookmark-outline' as const),
      count: favoriteCount,
      active: collected,
      disabled: collecting,
      action: onFavorite,
    },
  ];
  return (
    <View style={styles.row}>
      {items.map((item) => (
        <Pressable
          key={item.key}
          accessibilityRole="button"
          accessibilityLabel={item.label}
          accessibilityState={{ disabled: item.disabled, selected: item.active }}
          disabled={item.disabled}
          onPress={item.action}
          style={({ pressed }) => [
            styles.button,
            {
              backgroundColor: colors.surface2,
              opacity: item.disabled ? 0.55 : pressed ? 0.65 : 1,
            },
          ]}
        >
          {item.key === 'chicken' ? (
            <DrumstickIcon
              size={16}
              active={item.active}
              color={item.active ? colors.brand : colors.textSecondary}
            />
          ) : (
            <Ionicons
              name={item.icon!}
              size={16}
              color={item.active ? colors.brand : colors.textSecondary}
            />
          )}
          {item.count !== undefined ? (
            <Text
              style={[
                typography.metadata,
                { color: item.active ? colors.brand : colors.textSecondary },
              ]}
            >
              {item.count}
            </Text>
          ) : null}
        </Pressable>
      ))}
      {onTransfer || onBlockAuthor ? (
        <View style={styles.authorActions}>
          {onTransfer ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="向楼主转账星辰"
              onPress={onTransfer}
              style={({ pressed }) => [
                styles.button,
                { backgroundColor: colors.surface2, opacity: pressed ? 0.65 : 1 },
              ]}
            >
              <Ionicons name="swap-horizontal-outline" size={16} color={colors.textSecondary} />
              <Text style={[typography.metadata, { color: colors.textSecondary }]}>转账</Text>
            </Pressable>
          ) : null}
          {onBlockAuthor ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="屏蔽楼主"
              onPress={onBlockAuthor}
              style={({ pressed }) => [
                styles.button,
                { backgroundColor: colors.surface2, opacity: pressed ? 0.65 : 1 },
              ]}
            >
              <Ionicons name="person-remove-outline" size={16} color={colors.textSecondary} />
              <Text style={[typography.metadata, { color: colors.textSecondary }]}>屏蔽</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.xs,
    marginTop: spacing.sm,
  },
  authorActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginLeft: 'auto',
  },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingHorizontal: 9,
    minHeight: 32,
    borderRadius: 8,
  },
});
