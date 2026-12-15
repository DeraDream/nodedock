import Ionicons from '@react-native-vector-icons/ionicons';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown, FadeOutDown } from 'react-native-reanimated';

import type { AppColors } from '@/theme/tokens';
import { radius, spacing } from '@/theme/tokens';

/** 帖子底部上方的「有 N 条未读回复」提示，点一下跳到分界线。 */
export function NewRepliesBanner({
  colors,
  count,
  bottomOffset,
  onPress,
  onDismiss,
}: {
  colors: AppColors;
  count: number;
  bottomOffset: number;
  onPress: () => void;
  onDismiss: () => void;
}) {
  return (
    <Animated.View
      entering={FadeInDown.duration(200)}
      exiting={FadeOutDown.duration(160)}
      pointerEvents="box-none"
      style={[styles.wrap, { bottom: bottomOffset }]}
    >
      <View style={[styles.pill, { backgroundColor: colors.card, borderColor: colors.divider }]}>
        <Pressable
          onPress={onPress}
          accessibilityRole="button"
          accessibilityLabel={'有 ' + count + ' 条未读回复，点按跳转'}
          style={styles.main}
        >
          <Ionicons name="arrow-down-circle" size={15} color={colors.brand} />
          <Text style={[styles.text, { color: colors.textPrimary }]} numberOfLines={1}>
            有 {count} 条未读回复
          </Text>
        </Pressable>
        <Pressable
          onPress={onDismiss}
          hitSlop={8}
          accessibilityLabel="关闭提示"
          style={styles.close}
        >
          <Ionicons name="close" size={16} color={colors.textSecondary} />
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
    zIndex: 10,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    shadowColor: '#000',
    shadowOpacity: 0.12,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  main: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingLeft: spacing.md,
    paddingVertical: 8,
  },
  text: {
    fontSize: 13.5,
    fontWeight: '600',
  },
  close: {
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
  },
});
