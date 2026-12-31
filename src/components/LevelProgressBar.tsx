import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import type { BalanceInfo } from '@/api';
import { useAppTheme } from '@/theme/ThemeProvider';
import { levelGradientColor } from '@/theme/memberLevel';
import { useDevicePrefs } from '@/store/devicePrefs';
import { computeLevelProgress, formatLevelProgress } from '@/utils/levelProgress';

/** 已知鸡腿数时显示等级区间进度。 */
export function LevelProgressBar({
  balance,
  coin: coinProp,
  rank: rankProp,
  onCover = false,
}: {
  balance?: BalanceInfo;
  coin?: number;
  rank?: number;
  onCover?: boolean;
}) {
  const { colors } = useAppTheme();
  const { extendedLevels } = useDevicePrefs();
  const coin = coinProp ?? balance?.coin ?? balance?.bronze;
  const rank = rankProp ?? balance?.rank ?? balance?.silver;
  const progress = useMemo(
    () =>
      typeof coin === 'number' && Number.isFinite(coin) && coin >= 0
        ? computeLevelProgress(rank, coin, extendedLevels)
        : null,
    [coin, rank, extendedLevels],
  );
  if (!progress) return null;
  const label = formatLevelProgress(progress);
  const labelColor = onCover ? 'rgba(255, 255, 255, 0.90)' : colors.textSecondary;
  const countColor = onCover ? 'rgba(255, 255, 255, 0.72)' : colors.textTertiary;
  const startColor = levelGradientColor(progress.level);
  const endColor = levelGradientColor(progress.nextLevel ?? progress.level);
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
      <View style={[styles.track, { backgroundColor: trackBg }]}>
        <View
          style={[
            styles.fill,
            {
              backgroundColor: startColor,
              width: `${progress.fraction * 100}%`,
              experimental_backgroundImage: `linear-gradient(90deg, ${startColor}, ${endColor})`,
            },
          ]}
        />
      </View>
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
