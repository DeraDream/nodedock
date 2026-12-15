import Ionicons from '@react-native-vector-icons/ionicons';
import * as Haptics from 'expo-haptics';
import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown, FadeOutDown } from 'react-native-reanimated';

import type { AppColors } from '@/theme/tokens';
import { radius, spacing } from '@/theme/tokens';

export interface JumpProgress {
  /** 正在加载的页码（第几页）。 */
  page: number;
  /** 这次跳转已经发出的加载次数。 */
  fetches: number;
  /** 一次跳转最多自动加载的次数。 */
  max: number;
}

/**
 * 帖子底部上方的提示条：
 * - 平时：「上次读到 #N 楼，点此继续」（目标楼层还没加载，点了才会往后加载）
 * - 加载中：显示「正在加载第 N 页…」和「取消」
 */
export function RestorePositionBanner({
  colors,
  floor,
  bottomOffset,
  progress,
  onPress,
  onDismiss,
  onCancel,
}: {
  colors: AppColors;
  floor: number;
  bottomOffset: number;
  progress: JumpProgress | null;
  onPress: () => void;
  onDismiss: () => void;
  onCancel: () => void;
}) {
  return (
    <Animated.View
      entering={FadeInDown.duration(200)}
      exiting={FadeOutDown.duration(160)}
      pointerEvents="box-none"
      style={[styles.wrap, { bottom: bottomOffset }]}
    >
      <View style={[styles.pill, { backgroundColor: colors.card, borderColor: colors.divider }]}>
        {progress ? (
          <>
            <View style={styles.main}>
              <ActivityIndicator size="small" color={colors.brand} />
              <Text style={[styles.text, { color: colors.textPrimary }]} numberOfLines={1}>
                正在加载第 {progress.page} 页（#{floor}）
              </Text>
            </View>
            <Pressable
              onPress={() => {
                void Haptics.selectionAsync();
                onCancel();
              }}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="取消加载"
              style={styles.close}
            >
              <Text style={[styles.cancelText, { color: colors.brand }]}>取消</Text>
            </Pressable>
          </>
        ) : (
          <>
            <Pressable
              onPress={() => {
                void Haptics.selectionAsync();
                onPress();
              }}
              accessibilityRole="button"
              accessibilityLabel={'上次读到 ' + floor + ' 楼，点此继续'}
              style={styles.main}
            >
              <Ionicons name="bookmark" size={14} color={colors.brand} />
              <Text style={[styles.text, { color: colors.textPrimary }]} numberOfLines={1}>
                上次读到 #{floor} 楼，点此继续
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
          </>
        )}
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
  cancelText: {
    fontSize: 13.5,
    fontWeight: '600',
  },
  close: {
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
  },
});
