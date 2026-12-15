import Ionicons from '@react-native-vector-icons/ionicons';
import * as Haptics from 'expo-haptics';
import { router, type Href } from 'expo-router';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { BalanceInfo } from '@/api';
import { DrumstickIcon } from '@/components/DrumstickIcon';
import { LevelProgressBar } from '@/components/LevelProgressBar';
import { radius, type AppColors } from '@/theme/tokens';

export interface AccountShortcutsProps {
  colors: AppColors;
  balance?: BalanceInfo | null;
}

/**
 * 本人个人主页下方的 iOS 原生分组资产卡片与社交入口：
 * - 顶部不再重复放「编辑资料」文案（右上角导航栏已有原生图标按钮，点头像也可进入）
 * - 三等分对称指标栏：鸡腿明细 / 星辰账簿 / 签到统计，下方衔接全宽等级进度条
 * - 双等分并排入口：我的关注 / 我的粉丝
 */
export function AccountShortcuts({ colors, balance }: AccountShortcutsProps) {
  const coin = balance ? (balance.coin ?? balance.bronze ?? 0) : null;
  const stardust = balance ? (balance.stardust ?? balance.gold ?? 0) : null;

  const navigate = (href: Href) => {
    void Haptics.selectionAsync();
    router.push(href);
  };

  return (
    <View style={styles.container}>
      <View style={[styles.statsCard, { backgroundColor: colors.surface2 }]}>
        <View style={styles.metricsRow}>
          <Pressable
            onPress={() => navigate('/credit-history')}
            accessibilityRole="button"
            accessibilityLabel={coin !== null ? `鸡腿 ${coin}，查看鸡腿明细` : '查看鸡腿明细'}
            style={({ pressed }) => [styles.metricCell, { opacity: pressed ? 0.68 : 1 }]}
          >
            <View style={styles.metricValueRow}>
              <DrumstickIcon colored size={16} />
              <Text
                style={[styles.metricNumber, { color: colors.textPrimary }]}
                numberOfLines={1}
                allowFontScaling={false}
              >
                {coin !== null ? coin : '—'}
              </Text>
            </View>
            <View style={styles.metricLabelRow}>
              <Text style={[styles.metricLabel, { color: colors.textSecondary }]} numberOfLines={1}>
                鸡腿明细
              </Text>
              <Ionicons name="chevron-forward" size={11} color={colors.textTertiary} />
            </View>
          </Pressable>

          <View style={[styles.metricDivider, { backgroundColor: colors.divider }]} />

          <Pressable
            onPress={() => navigate('/stardust-history')}
            accessibilityRole="button"
            accessibilityLabel={
              stardust !== null ? `星辰 ${stardust}，查看星辰账簿` : '查看星辰账簿'
            }
            style={({ pressed }) => [styles.metricCell, { opacity: pressed ? 0.68 : 1 }]}
          >
            <View style={styles.metricValueRow}>
              <Ionicons name="sparkles" size={14} color="#F5A623" />
              <Text
                style={[styles.metricNumber, { color: colors.textPrimary }]}
                numberOfLines={1}
                allowFontScaling={false}
              >
                {stardust !== null ? stardust : '—'}
              </Text>
            </View>
            <View style={styles.metricLabelRow}>
              <Text style={[styles.metricLabel, { color: colors.textSecondary }]} numberOfLines={1}>
                星辰账簿
              </Text>
              <Ionicons name="chevron-forward" size={11} color={colors.textTertiary} />
            </View>
          </Pressable>

          <View style={[styles.metricDivider, { backgroundColor: colors.divider }]} />

          <Pressable
            onPress={() => navigate('/checkin-stats')}
            accessibilityRole="button"
            accessibilityLabel="查看签到统计"
            style={({ pressed }) => [styles.metricCell, { opacity: pressed ? 0.68 : 1 }]}
          >
            <View style={styles.metricValueRow}>
              <Ionicons name="calendar-outline" size={15} color={colors.brand} />
              <Text
                style={[styles.metricActionTitle, { color: colors.textPrimary }]}
                numberOfLines={1}
                allowFontScaling={false}
              >
                签到
              </Text>
            </View>
            <View style={styles.metricLabelRow}>
              <Text style={[styles.metricLabel, { color: colors.textSecondary }]} numberOfLines={1}>
                签到统计
              </Text>
              <Ionicons name="chevron-forward" size={11} color={colors.textTertiary} />
            </View>
          </Pressable>
        </View>

        {balance ? (
          <View style={[styles.progressSection, { borderTopColor: colors.divider }]}>
            <LevelProgressBar balance={balance} />
          </View>
        ) : null}
      </View>

      <View style={styles.socialRow}>
        <Pressable
          onPress={() => navigate('/connections?kind=follow')}
          accessibilityRole="button"
          accessibilityLabel="查看我的关注"
          style={({ pressed }) => [
            styles.socialButton,
            { backgroundColor: colors.surface2, opacity: pressed ? 0.72 : 1 },
          ]}
        >
          <View style={styles.socialLeft}>
            <Ionicons name="people-outline" size={16} color={colors.brand} />
            <Text style={[styles.socialText, { color: colors.textPrimary }]}>我的关注</Text>
          </View>
          <Ionicons name="chevron-forward" size={14} color={colors.textTertiary} />
        </Pressable>

        <Pressable
          onPress={() => navigate('/connections?kind=fans')}
          accessibilityRole="button"
          accessibilityLabel="查看我的粉丝"
          style={({ pressed }) => [
            styles.socialButton,
            { backgroundColor: colors.surface2, opacity: pressed ? 0.72 : 1 },
          ]}
        >
          <View style={styles.socialLeft}>
            <Ionicons name="heart-outline" size={16} color="#FF375F" />
            <Text style={[styles.socialText, { color: colors.textPrimary }]}>我的粉丝</Text>
          </View>
          <Ionicons name="chevron-forward" size={14} color={colors.textTertiary} />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    gap: 10,
  },
  statsCard: {
    width: '100%',
    borderRadius: 14,
    borderCurve: 'continuous',
    overflow: 'hidden',
  },
  metricsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 11,
  },
  metricCell: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingHorizontal: 6,
  },
  metricDivider: {
    width: StyleSheet.hairlineWidth,
    height: 28,
  },
  metricValueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    minHeight: 22,
  },
  metricNumber: {
    fontSize: 17,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  metricActionTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  metricLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  metricLabel: {
    fontSize: 12,
    fontWeight: '500',
  },
  progressSection: {
    paddingHorizontal: 14,
    paddingTop: 9,
    paddingBottom: 11,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  socialRow: {
    flexDirection: 'row',
    gap: 10,
  },
  socialButton: {
    flex: 1,
    height: 40,
    paddingHorizontal: 13,
    borderRadius: radius.md,
    borderCurve: 'continuous',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  socialLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  socialText: {
    fontSize: 13.5,
    fontWeight: '600',
  },
});
