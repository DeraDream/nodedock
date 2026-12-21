import { Host, ProgressView } from '@expo/ui/swift-ui';
import { tint } from '@expo/ui/swift-ui/modifiers';
import React, { useMemo } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';

import type { BalanceInfo } from '@/api';
import { useAppTheme } from '@/theme/ThemeProvider';
import { computeLevelProgress, formatLevelProgress } from '@/utils/levelProgress';

/** 自己主页上的等级进度：iOS 用原生 ProgressView（SwiftUI），其他平台用简单进度条。 */
export function LevelProgressBar({
  balance,
  onCover = false,
}: {
  balance: BalanceInfo;
  onCover?: boolean;
}) {
  const { colors } = useAppTheme();
  const progress = useMemo(
    () => computeLevelProgress(balance.rank ?? balance.silver, balance.coin ?? balance.bronze ?? 0),
    [balance.bronze, balance.coin, balance.rank, balance.silver],
  );
  const label = formatLevelProgress(progress);
  const labelColor = onCover ? 'rgba(255, 255, 255, 0.90)' : colors.textSecondary;
  const countColor = onCover ? 'rgba(255, 255, 255, 0.72)' : colors.textTertiary;
  const barTint = onCover ? '#FFFFFF' : colors.brand;
  const trackBg = onCover ? 'rgba(255, 255, 255, 0.22)' : colors.surface2;

  return (
    <View
      style={styles.wrap}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(progress.fraction * 100) }}
    >
      <View style={styles.labelRow}>
        <Text style={[styles.label, { color: labelColor }]}>{label}</Text>
        {!progress.isMax ? (
          <Text style={[styles.count, { color: countColor }]}>
            {progress.coin} / {progress.target}
          </Text>
        ) : null}
      </View>
      {Platform.OS === 'ios' && !onCover ? (
        <Host matchContents={{ vertical: true }} style={styles.host}>
          <ProgressView value={progress.fraction} modifiers={[tint(barTint)]} />
        </Host>
      ) : (
        <View style={[styles.track, { backgroundColor: trackBg }]}>
          <View
            style={[
              styles.fill,
              { backgroundColor: barTint, width: `${Math.round(progress.fraction * 100)}%` },
            ]}
          />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 6,
    width: '100%',
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: 8,
  },
  label: {
    fontSize: 12.5,
    fontWeight: '500',
  },
  count: {
    fontSize: 11.5,
    fontVariant: ['tabular-nums'],
  },
  host: {
    width: '100%',
  },
  track: {
    height: 4,
    borderRadius: 2,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: 2,
  },
});
