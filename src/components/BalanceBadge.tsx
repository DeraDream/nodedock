import React from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import type { BalanceInfo } from '@/api/parsers';
import { DrumstickIcon } from '@/components/DrumstickIcon';
import { memberLevelColors } from '@/theme/memberLevel';
import { useAppTheme } from '@/theme/ThemeProvider';
import { radius } from '@/theme/tokens';
import { useDevicePrefs } from '@/store/devicePrefs';
import { displayLevel } from '@/utils/levelProgress';

interface BalanceBadgeProps {
  balance: BalanceInfo;
  compact?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function BalanceBadge({ balance, compact = false, style }: BalanceBadgeProps) {
  const { colors } = useAppTheme();

  const { extendedLevels } = useDevicePrefs();
  const rank =
    displayLevel(balance.rank ?? balance.silver, balance.coin ?? balance.bronze, extendedLevels) ??
    0;
  const level = memberLevelColors(rank, colors.isDark);
  const coin = balance.coin ?? balance.bronze ?? 0;
  const stardust = balance.stardust ?? balance.gold ?? 0;

  return (
    <View
      style={[
        styles.pill,
        compact ? styles.pillCompact : null,
        { backgroundColor: colors.surface2 },
        style,
      ]}
      accessibilityLabel={`等级 Lv.${rank}，鸡腿 ${coin} 个${stardust > 0 ? `，星辰 ${stardust}` : ''}`}
    >
      {rank > 0 ? (
        <View style={styles.coinItem}>
          <Text
            style={[
              styles.rankText,
              compact ? styles.countTextCompact : null,
              { color: level?.color ?? colors.brand },
            ]}
            numberOfLines={1}
            allowFontScaling={false}
          >
            Lv.{rank}
            {rank >= 7 ? ' 续算' : ''}
          </Text>
        </View>
      ) : null}

      <View style={styles.coinItem}>
        <DrumstickIcon colored size={compact ? 13 : 15} />
        <Text
          style={[
            styles.countText,
            compact ? styles.countTextCompact : null,
            { color: colors.textPrimary },
          ]}
          numberOfLines={1}
          allowFontScaling={false}
        >
          {coin}
        </Text>
      </View>

      {stardust > 0 ? (
        <View style={styles.coinItem}>
          <View style={[styles.coinDot, { backgroundColor: '#F5A623' }]} />
          <Text
            style={[
              styles.countText,
              compact ? styles.countTextCompact : null,
              { color: colors.textPrimary },
            ]}
            numberOfLines={1}
            allowFontScaling={false}
          >
            {stardust}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 0,
    gap: 8,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: radius.pill,
  },
  pillCompact: {
    gap: 6,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  coinItem: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 0,
    gap: 3,
  },
  rankText: {
    fontSize: 11.5,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  iconText: {
    fontSize: 11,
  },
  countText: {
    fontSize: 12,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  countTextCompact: {
    fontSize: 11,
  },
  coinDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
});
