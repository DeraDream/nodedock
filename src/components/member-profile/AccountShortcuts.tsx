import Ionicons from '@react-native-vector-icons/ionicons';
import * as Haptics from 'expo-haptics';
import { router, type Href } from 'expo-router';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { AppColors } from '@/theme/tokens';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

const SHORTCUTS: { label: string; icon: IconName; href: Href }[] = [
  { label: '编辑资料', icon: 'create-outline', href: '/profile-edit' },
  { label: '签到统计', icon: 'bar-chart-outline', href: '/checkin-stats' },
  { label: '鸡腿明细', icon: 'receipt-outline', href: '/credit-history' },
  { label: '星辰账簿', icon: 'sparkles-outline', href: '/stardust-history' },
  { label: '关注', icon: 'people-outline', href: '/connections?kind=follow' },
  { label: '粉丝', icon: 'heart-outline', href: '/connections?kind=fans' },
];

/** 自己主页上的账号入口：编辑资料、签到统计、资产明细、关注 / 粉丝（自动换行避免被折叠头部截断或拦截横向滑动）。 */
export function AccountShortcuts({ colors }: { colors: AppColors }) {
  return (
    <View style={styles.row}>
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
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingTop: 4,
    paddingBottom: 2,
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
