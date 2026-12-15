import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useAppTheme } from '@/theme/ThemeProvider';
import { spacing } from '@/theme/tokens';

export function formatLedgerTime(value: string | number): string {
  const time = typeof value === 'number' ? value : Date.parse(value);
  if (!time) return '';
  const d = new Date(time);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** 资产明细的一行：原因 / 时间在左，变化和余额在右。 */
export function LedgerRow({
  title,
  subtitle,
  diff,
  balance,
  unit,
}: {
  title: string;
  subtitle: string;
  diff: number;
  balance?: number;
  unit: string;
}) {
  const { colors } = useAppTheme();
  const positive = diff > 0;
  return (
    <View
      style={[styles.row, { backgroundColor: colors.card, borderBottomColor: colors.divider }]}
      accessible
      accessibilityLabel={`${title}，${positive ? '增加' : '减少'} ${Math.abs(diff)} ${unit}，${subtitle}`}
    >
      <View style={styles.body}>
        <Text style={[styles.title, { color: colors.textPrimary }]} numberOfLines={2}>
          {title}
        </Text>
        <Text style={[styles.subtitle, { color: colors.textTertiary }]}>{subtitle}</Text>
      </View>
      <View style={styles.right}>
        <Text style={[styles.diff, { color: positive ? '#34C759' : colors.alert }]}>
          {positive ? '+' : ''}
          {diff}
        </Text>
        {balance !== undefined ? (
          <Text style={[styles.subtitle, { color: colors.textTertiary }]}>余额 {balance}</Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  body: {
    flex: 1,
    gap: 3,
  },
  title: {
    fontSize: 15,
  },
  subtitle: {
    fontSize: 12,
    fontVariant: ['tabular-nums'],
  },
  right: {
    alignItems: 'flex-end',
    gap: 3,
  },
  diff: {
    fontSize: 16,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
});
