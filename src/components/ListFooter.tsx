import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { useAppTheme } from '@/theme/ThemeProvider';
import { spacing, typography } from '@/theme/tokens';

interface ListFooterProps {
  isLoadingMore: boolean;
  hasMore: boolean;
  hasItems: boolean;
  endLabel?: string;
  actionLabel?: string;
  onAction?: () => void;
}

export function ListFooter({
  isLoadingMore,
  hasMore,
  hasItems,
  endLabel = '已加载全部内容',
  actionLabel,
  onAction,
}: ListFooterProps) {
  const { colors } = useAppTheme();

  if (isLoadingMore) {
    return (
      <View style={styles.container}>
        <ActivityIndicator size="small" color={colors.brand} />
        <Text style={[typography.metadata, { color: colors.textTertiary }]}>正在加载更多...</Text>
      </View>
    );
  }

  if (actionLabel && onAction && hasItems) {
    return (
      <Pressable
        onPress={onAction}
        style={({ pressed }) => [styles.container, pressed && { opacity: 0.7 }]}
      >
        <Text style={[typography.metadata, { color: colors.brand, fontWeight: '600' }]}>
          {actionLabel}
        </Text>
      </Pressable>
    );
  }

  if (!hasMore && hasItems) {
    return (
      <View style={styles.container}>
        <Text style={[typography.metadata, { color: colors.textTertiary }]}>— {endLabel} —</Text>
      </View>
    );
  }

  return null;
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.lg,
  },
});
