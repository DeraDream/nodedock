import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import type { AppColors } from '@/theme/tokens';
import { spacing } from '@/theme/tokens';

/**
 * 列表里第一条未读回复之前的分界线：「以下为 N 条未读回复」。
 * 用「未读」而不是「新」：数的是超过上次看到的最远楼层的回复，既包括新发的，
 * 也包括原来就有、但还没往下翻到的（例如 Duo 折叠/展开导致帖子重新打开时）。
 */
export function NewRepliesDivider({ colors, count }: { colors: AppColors; count: number }) {
  return (
    <View style={styles.row} accessibilityRole="header">
      <View style={[styles.line, { backgroundColor: colors.brand }]} />
      <Text style={[styles.text, { color: colors.brand }]}>以下为 {count} 条未读回复</Text>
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
