import Ionicons from '@react-native-vector-icons/ionicons';
import { useNetworkState } from 'expo-network';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useAppTheme } from '@/theme/ThemeProvider';
import { spacing } from '@/theme/tokens';

/** 网络状态是否应视为离线：只在系统明确报告断网时提示，未知状态不打扰。 */
export function isOfflineState(state: {
  isConnected?: boolean | null;
  isInternetReachable?: boolean | null;
}): boolean {
  return state.isConnected === false || state.isInternetReachable === false;
}

/** 离线提示条：断网时显示在列表上方，恢复后自动消失。 */
export function OfflineBanner() {
  const network = useNetworkState();
  const { colors } = useAppTheme();
  if (!isOfflineState(network)) return null;
  return (
    <View
      style={[styles.bar, { backgroundColor: colors.card, borderBottomColor: colors.divider }]}
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
    >
      <Ionicons name="cloud-offline-outline" size={15} color={colors.textSecondary} />
      <Text style={[styles.text, { color: colors.textSecondary }]}>
        网络已断开，正在显示缓存内容
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  text: {
    fontSize: 12.5,
    fontWeight: '500',
  },
});
