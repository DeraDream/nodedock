import Ionicons from '@react-native-vector-icons/ionicons';
import * as Haptics from 'expo-haptics';
import React from 'react';
import { Pressable, Text, View } from 'react-native';

import type { ViewMode } from '@/theme/ThemeProvider';
import type { AppColors } from '@/theme/tokens';
import type { SiteLatencyState } from '@/hooks/useSiteLatency';

import { styles } from './styles';

export interface DrawerBottomBarProps {
  colors: AppColors;
  bottomInset: number;
  viewMode: ViewMode;
  onSelectViewMode: (mode: ViewMode) => void;
  onOpenAppearanceSheet: () => void;
  latency: SiteLatencyState;
  onOpenNetworkCheck: () => void;
}

export function DrawerBottomBar({
  colors,
  bottomInset,
  viewMode,
  onSelectViewMode,
  onOpenAppearanceSheet,
  latency,
  onOpenNetworkCheck,
}: DrawerBottomBarProps) {
  const verdict = latency.status === 'result' ? latency.result.verdict : undefined;
  const label =
    latency.status === 'offline'
      ? '未联网'
      : latency.status === 'checking'
        ? '检测中…'
        : verdict === 'ok'
          ? `${latency.result.latencyMs ?? '—'} ms`
          : verdict === 'challenge'
            ? '需要验证'
            : verdict === 'timeout'
              ? '超时'
              : verdict === 'http_error'
                ? '服务异常'
                : '无法连接';
  const dotColor =
    latency.status === 'offline'
      ? colors.textTertiary
      : verdict === 'ok'
        ? '#24A66A'
        : verdict === 'challenge'
          ? '#DB8A18'
          : verdict
            ? '#D94B52'
            : colors.textTertiary;
  return (
    <View style={[styles.bottomBarWrap, { paddingBottom: Math.max(bottomInset, 10) }]}>
      <View style={styles.bottomBar}>
        <Pressable
          hitSlop={8}
          onPress={() => {
            void Haptics.selectionAsync();
            onOpenAppearanceSheet();
          }}
          accessibilityRole="button"
          accessibilityLabel="主题风格与外观"
          style={({ pressed }) => [styles.sunMoonBtn, pressed && { opacity: 0.65 }]}
        >
          <Ionicons
            name={colors.isDark ? 'moon' : 'sunny-outline'}
            size={21}
            color={colors.textPrimary}
          />
        </Pressable>

        <Pressable
          onPress={onOpenNetworkCheck}
          accessibilityRole="button"
          accessibilityLabel={`NodeSeek 主站 ${label}，打开网络自检`}
          hitSlop={6}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 3 }}
        >
          <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: dotColor }} />
          <Text
            style={{ color: colors.textSecondary, fontSize: 12, fontVariant: ['tabular-nums'] }}
            numberOfLines={1}
          >
            {label}
          </Text>
        </Pressable>

        {/* 1-Tap `卡片 ⇄ 经典` Segmented Capsule Pill (1:1 with Qingbo's bottom-right persona pill) */}
        <View
          style={[
            styles.personaCapsule,
            {
              backgroundColor: colors.surface2,
              borderColor: colors.divider,
            },
          ]}
        >
          {(
            [
              { key: 'card', label: '卡片' },
              { key: 'classic', label: '经典' },
            ] as { key: ViewMode; label: string }[]
          ).map((item) => {
            const selected = viewMode === item.key;
            return (
              <Pressable
                key={item.key}
                onPress={() => {
                  if (!selected) {
                    void Haptics.selectionAsync();
                    onSelectViewMode(item.key);
                  }
                }}
                style={[styles.personaOption, selected && { backgroundColor: colors.textPrimary }]}
              >
                <Text
                  style={[
                    styles.personaOptionText,
                    {
                      color: selected ? colors.card : colors.textSecondary,
                      fontWeight: selected ? '700' : '500',
                    },
                  ]}
                  allowFontScaling={false}
                >
                  {item.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    </View>
  );
}
