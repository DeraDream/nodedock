import Ionicons from '@react-native-vector-icons/ionicons';
import * as Haptics from 'expo-haptics';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown, FadeOutDown } from 'react-native-reanimated';

import type { AppColors } from '@/theme/tokens';
import { radius, spacing } from '@/theme/tokens';

interface TopicFindBarProps {
  colors: AppColors;
  query: string;
  index: number;
  total: number;
  floor?: number;
  excerpt?: string;
  hasMorePages: boolean;
  isLoadingMore: boolean;
  bottomOffset: number;
  onPrev: () => void;
  onNext: () => void;
  onEdit: () => void;
  onLoadMore: () => void;
  onClose: () => void;
}

/** 帖内查找结果条：浮在回复栏上方，显示「第 n/共 m 处」和上一处 / 下一处。 */
export function TopicFindBar({
  colors,
  query,
  index,
  total,
  floor,
  excerpt,
  hasMorePages,
  isLoadingMore,
  bottomOffset,
  onPrev,
  onNext,
  onEdit,
  onLoadMore,
  onClose,
}: TopicFindBarProps) {
  const tap = (fn: () => void) => () => {
    void Haptics.selectionAsync();
    fn();
  };

  return (
    <Animated.View
      entering={FadeInDown.duration(200)}
      exiting={FadeOutDown.duration(160)}
      pointerEvents="box-none"
      style={[styles.wrap, { bottom: bottomOffset }]}
    >
      <View
        style={[styles.bar, { backgroundColor: colors.card, borderColor: colors.divider }]}
        accessibilityRole="toolbar"
      >
        <Pressable onPress={tap(onEdit)} style={styles.info} accessibilityLabel="修改查找内容">
          <Text style={[styles.title, { color: colors.textPrimary }]} numberOfLines={1}>
            {total > 0 ? `“${query}” 第 ${index + 1}/${total} 处` : `没有找到“${query}”`}
            {total > 0 && floor !== undefined ? ` · #${floor}` : ''}
          </Text>
          {excerpt ? (
            <Text style={[styles.excerpt, { color: colors.textSecondary }]} numberOfLines={1}>
              {excerpt}
            </Text>
          ) : null}
          {hasMorePages ? (
            <Pressable onPress={tap(onLoadMore)} disabled={isLoadingMore} hitSlop={6}>
              <Text style={[styles.more, { color: colors.brand }]}>
                {isLoadingMore ? '正在加载后面的回复…' : '还有未加载的回复，加载后继续查找'}
              </Text>
            </Pressable>
          ) : null}
        </Pressable>
        <Pressable
          onPress={tap(onPrev)}
          disabled={total < 2}
          hitSlop={8}
          accessibilityLabel="上一处"
          style={styles.iconBtn}
        >
          <Ionicons
            name="chevron-up"
            size={20}
            color={total < 2 ? colors.textTertiary : colors.textPrimary}
          />
        </Pressable>
        <Pressable
          onPress={tap(onNext)}
          disabled={total < 2}
          hitSlop={8}
          accessibilityLabel="下一处"
          style={styles.iconBtn}
        >
          <Ionicons
            name="chevron-down"
            size={20}
            color={total < 2 ? colors.textTertiary : colors.textPrimary}
          />
        </Pressable>
        <Pressable
          onPress={tap(onClose)}
          hitSlop={8}
          accessibilityLabel="结束查找"
          style={styles.iconBtn}
        >
          <Ionicons name="close" size={20} color={colors.textSecondary} />
        </Pressable>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: spacing.md,
    right: spacing.md,
    alignItems: 'center',
  },
  bar: {
    width: '100%',
    maxWidth: 560,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingLeft: spacing.md,
    paddingRight: spacing.xs,
    paddingVertical: spacing.sm,
    borderRadius: radius.card,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    shadowColor: '#000',
    shadowOpacity: 0.12,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
  },
  info: {
    flex: 1,
    gap: 2,
  },
  title: {
    fontSize: 14,
    fontWeight: '600',
  },
  excerpt: {
    fontSize: 12,
  },
  more: {
    fontSize: 12,
    fontWeight: '500',
  },
  iconBtn: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
