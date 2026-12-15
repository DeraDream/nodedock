import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import type { AppColors } from '@/theme/tokens';
import { spacing } from '@/theme/tokens';

/** 列表里第一条新回复之前的分界线：「以下为 N 条新回复」。 */
export function NewRepliesDivider({ colors, count }: { colors: AppColors; count: number }) {
  return (
    <View style={styles.row} accessibilityRole="header">
      <View style={[styles.line, { backgroundColor: colors.brand }]} />
      <Text style={[styles.text, { color: colors.brand }]}>以下为 {count} 条新回复</Text>
      <View style={[styles.line, { backgroundColor: colors.brand }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  line: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
    opacity: 0.6,
  },
  text: {
    fontSize: 12.5,
    fontWeight: '600',
  },
});
