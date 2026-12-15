import Ionicons from '@react-native-vector-icons/ionicons';
import React from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import Animated, { FadeInUp, FadeOutUp } from 'react-native-reanimated';

import { useAppTheme } from '@/theme/ThemeProvider';
import { spacing } from '@/theme/tokens';
import { formatFeedUpdateLabel, type FeedUpdateCount } from '@/utils/feedUpdates';

/** 列表顶部的「有新内容」胶囊提示，点按后回到顶部并刷新。 */
export function FeedUpdatesBanner({
  count,
  onPress,
}: {
  count: FeedUpdateCount;
  onPress: () => void;
}) {
  const { colors } = useAppTheme();
  return (
    <Animated.View
      entering={FadeInUp.duration(220)}
      exiting={FadeOutUp.duration(160)}
      pointerEvents="box-none"
      style={styles.wrap}
    >
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={`${formatFeedUpdateLabel(count)}，点按刷新`}
        style={({ pressed }) => [
          styles.pill,
          { backgroundColor: colors.brand, opacity: pressed ? 0.85 : 1 },
        ]}
      >
        <Ionicons name="arrow-up" size={14} color="#fff" />
        <Text style={styles.label}>{formatFeedUpdateLabel(count)}</Text>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    top: spacing.sm,
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 10,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: spacing.md,
    paddingVertical: 7,
    borderRadius: 999,
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  label: {
    color: '#fff',
    fontSize: 13,
    fontWeight: '600',
  },
});
