import { Chart, Host } from '@expo/ui/swift-ui';
import React from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';

import { useAppTheme } from '@/theme/ThemeProvider';
import type { StatPoint } from '@/utils/creditStats';

const CHART_HEIGHT = 200;

/** 签到收益柱状图：iOS 用原生 Swift Charts（@expo/ui Chart），其他平台用简单柱状图。 */
export function CheckinChart({
  points,
  accessibilityLabel,
}: {
  points: StatPoint[];
  accessibilityLabel: string;
}) {
  const { colors } = useAppTheme();

  if (Platform.OS === 'ios') {
    return (
      <View accessible accessibilityLabel={accessibilityLabel}>
        <Host style={styles.host}>
          <Chart
            type="bar"
            data={points.map((p) => ({ x: p.x, y: p.y, color: colors.brand }))}
            barStyle={{ cornerRadius: 3 }}
            showGrid
            animate
          />
        </Host>
      </View>
    );
  }

  const max = Math.max(1, ...points.map((p) => p.y));
  return (
    <View style={styles.fallback} accessible accessibilityLabel={accessibilityLabel}>
      <View style={styles.bars}>
        {points.map((p) => (
          <View key={p.x} style={styles.barSlot}>
            <View
              style={[
                styles.bar,
                { height: `${Math.round((p.y / max) * 100)}%`, backgroundColor: colors.brand },
              ]}
            />
          </View>
        ))}
      </View>
      <View style={styles.axis}>
        <Text style={[styles.axisLabel, { color: colors.textTertiary }]}>{points[0]?.x}</Text>
        <Text style={[styles.axisLabel, { color: colors.textTertiary }]}>
          {points[points.length - 1]?.x}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  host: {
    height: CHART_HEIGHT,
    width: '100%',
  },
  fallback: {
    height: CHART_HEIGHT,
    gap: 4,
  },
  bars: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 2,
  },
  barSlot: {
    flex: 1,
    height: '100%',
    justifyContent: 'flex-end',
  },
  bar: {
    borderTopLeftRadius: 2,
    borderTopRightRadius: 2,
    minHeight: 1,
  },
  axis: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  axisLabel: {
    fontSize: 11,
  },
});
