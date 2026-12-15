import Ionicons from '@react-native-vector-icons/ionicons';
import * as Haptics from 'expo-haptics';
import { router, type Href } from 'expo-router';
import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text } from 'react-native';

import type { AppColors } from '@/theme/tokens';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

const SHORTCUTS: { label: string; icon: IconName; href: Href }[] = [
  { label: '签到统计', icon: 'bar-chart-outline', href: '/checkin-stats' },
  { label: '鸡腿明细', icon: 'receipt-outline', href: '/credit-history' },
  { label: '星辰账簿', icon: 'sparkles-outline', href: '/stardust-history' },
  { label: '关注', icon: 'people-outline', href: '/connections?kind=follow' },
  { label: '粉丝', icon: 'heart-outline', href: '/connections?kind=fans' },
  { label: '编辑资料', icon: 'create-outline', href: '/profile-edit' },
];

/** 自己主页上的账号入口：签到统计、资产明细、关注 / 粉丝、编辑资料。 */
export function AccountShortcuts({ colors }: { colors: AppColors }) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.row}
      style={styles.scroll}
    >
      {SHORTCUTS.map((item) => (
        <Pressable
          key={item.label}
          onPress={() => {
            void Haptics.selectionAsync();
            router.push(item.href);
          }}
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.chip,
            { backgroundColor: colors.surface2, opacity: pressed ? 0.7 : 1 },
          ]}
        >
          <Ionicons name={item.icon} size={14} color={colors.brand} />
          <Text style={[styles.chipText, { color: colors.textPrimary }]}>{item.label}</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flexGrow: 0,
  },
  row: {
    gap: 8,
    paddingVertical: 2,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
  },
  chipText: {
    fontSize: 13,
    fontWeight: '500',
  },
});
