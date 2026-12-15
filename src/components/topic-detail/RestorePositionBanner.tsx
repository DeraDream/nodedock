import Ionicons from '@react-native-vector-icons/ionicons';
import * as Haptics from 'expo-haptics';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInUp, FadeOutUp } from 'react-native-reanimated';

import type { AppColors } from '@/theme/tokens';
import { radius, spacing } from '@/theme/tokens';

/** 「上次读到 #N，点此跳转」：恢复阅读位置时目标楼层还没加载，交给用户决定是否加载。 */
export function RestorePositionBanner({
  colors,
  floor,
  topOffset,
  onPress,
  onDismiss,
}: {
  colors: AppColors;
  floor: number;
  topOffset: number;
  onPress: () => void;
  onDismiss: () => void;
}) {
  return (
    <Animated.View
      entering={FadeInUp.duration(200)}
      exiting={FadeOutUp.duration(160)}
      pointerEvents="box-none"
      style={[styles.wrap, { top: topOffset }]}
    >
      <View style={[styles.pill, { backgroundColor: colors.card, borderColor: colors.divider }]}>
        <Pressable
          onPress={() => {
            void Haptics.selectionAsync();
            onPress();
          }}
          accessibilityRole="button"
          accessibilityLabel={`上次读到 ${floor} 楼，点按跳转`}
          style={styles.main}
        >
          <Ionicons name="bookmark" size={14} color={colors.brand} />
          <Text style={[styles.text, { color: colors.textPrimary }]} numberOfLines={1}>
            上次读到 #{floor}，点此跳转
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
    paddingHorizontal: spacing.sm,
    paddingVertical: 8,
  },
});
