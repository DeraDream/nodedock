import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import type { BalanceInfo } from '@/api/parsers';
import { useAppTheme } from '@/theme/ThemeProvider';
import { radius } from '@/theme/tokens';

interface BalanceBadgeProps {
  balance: BalanceInfo;
  compact?: boolean;
}

export function BalanceBadge({ balance, compact = false }: BalanceBadgeProps) {
  const { colors } = useAppTheme();

  const rank = balance.rank ?? balance.silver ?? 0;
  const coin = balance.coin ?? balance.bronze ?? 0;
  const stardust = balance.stardust ?? balance.gold ?? 0;

  return (
    <View
      style={[
        styles.pill,
        compact ? styles.pillCompact : null,
        { backgroundColor: colors.surface2 },
      ]}
      accessibilityLabel={`等级 Lv.${rank}，鸡腿 ${coin} 个${stardust > 0 ? `，星辰 ${stardust}` : ''}`}
    >
      {rank > 0 ? (
        <View style={styles.coinItem}>
          <Text
            style={[
              styles.rankText,
              compact ? styles.countTextCompact : null,
              { color: colors.brand },
            ]}
            allowFontScaling={false}
          >
            Lv.{rank}
          </Text>
        </View>
      ) : null}

      <View style={styles.coinItem}>
        <Text
          style={[styles.iconText, compact ? styles.countTextCompact : null]}
          allowFontScaling={false}
        >
          🍗
        </Text>
        <Text
          style={[
            styles.countText,
            compact ? styles.countTextCompact : null,
            { color: colors.textPrimary },
          ]}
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
    alignSelf: 'flex-start',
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
