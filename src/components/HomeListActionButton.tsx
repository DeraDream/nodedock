import Ionicons from '@react-native-vector-icons/ionicons';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import * as Haptics from 'expo-haptics';
import { SymbolView } from 'expo-symbols';
import { useIsFocused } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  runOnJS,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useDevicePrefs } from '@/store/devicePrefs';
import { setNodeSortMode, supportsNodeSortToggle, useNodeSortMode } from '@/store/nodeSortPrefs';
import { toastInfo } from '@/utils/toast';
import { useAppTheme } from '@/theme/ThemeProvider';
import { spacing } from '@/theme/tokens';
import {
  HOME_ACTION_DIAMETER,
  homeActionDiameter,
  updateHomeActionMinimize,
} from '@/utils/homeActionMinimize';
import { getHomeListAction, type HomeListAction } from '@/utils/homeListAction';
import { SUPPORTS_TAB_BAR_MINIMIZE } from '@/utils/tabBarScrollSync';

import { readSearchDiameter } from '../../modules/tab-bar-scroll-sync';

// Both search sizes share a center 52 pt from the right edge.
const SEARCH_CENTER_INSET = 52;

interface HomeListActionButtonProps {
  scrollY: SharedValue<number>;
  refreshing: boolean;
  onPress: () => void;
  nodeName?: string;
  onSortChange?: () => void;
}

/** A stationary companion to NativeTabs' bottom-right search button. */
export function HomeListActionButton({
  scrollY,
  refreshing,
  onPress,
  nodeName,
  onSortChange,
}: HomeListActionButtonProps) {
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();
  const [action, setAction] = useState<HomeListAction>('refresh');
  const { autoMinimizeTabBar, showFeedSortButton } = useDevicePrefs();
  const sortMode = useNodeSortMode(nodeName);
  const useGlass = Platform.OS === 'ios' && isLiquidGlassAvailable();
  const focused = useIsFocused();
  const followsMinimize = focused && useGlass && SUPPORTS_TAB_BAR_MINIMIZE && autoMinimizeTabBar;
  const minimizeState = useSharedValue({ anchor: 0, minimized: false });
  const diameter = useSharedValue(HOME_ACTION_DIAMETER);
  const [compact, setCompact] = useState(false);
  const [sample, setSample] = useState(0);
  const lastSample = useSharedValue(0);
  const size = homeActionDiameter(0, followsMinimize && compact);

  useEffect(() => {
    minimizeState.set({ anchor: Math.max(0, scrollY.value), minimized: false });
    lastSample.set(0);
  }, [followsMinimize, minimizeState, scrollY, lastSample]);

  // Check the real circle during scrolling and once more after UIKit settles.
  useEffect(() => {
    if (!followsMinimize) return;
    let cancelled = false;
    const measure = async () => {
      const measured = await readSearchDiameter();
      if (!cancelled && measured > 0) {
        setCompact((prev) => homeActionDiameter(measured, prev) < HOME_ACTION_DIAMETER);
      }
    };
    const first = setTimeout(measure, 100);
    const settled = setTimeout(measure, 420);
    return () => {
      cancelled = true;
      clearTimeout(first);
      clearTimeout(settled);
    };
  }, [followsMinimize, sample, scrollY]);

  useEffect(() => {
    diameter.set(withTiming(size, { duration: 200 }));
  }, [diameter, size]);

  useAnimatedReaction(
    () => scrollY.value,
    (y, previous) => {
      if (!followsMinimize || previous === null || y === previous) return;
      const next = updateHomeActionMinimize(minimizeState.value, y);
      const changed = next.minimized !== minimizeState.value.minimized;
      if (changed || (y <= 0 && previous > 0)) runOnJS(setCompact)(next.minimized);
      const now = Date.now();
      if (changed || now - lastSample.value >= 250) {
        lastSample.set(now);
        runOnJS(setSample)(now);
      }
      minimizeState.set(next);
    },
    [followsMinimize, scrollY],
  );
  const circleStyle = useAnimatedStyle(() => ({ width: diameter.value, height: diameter.value }));
  const iconSize = useGlass ? (size < HOME_ACTION_DIAMETER ? 21 : 26) : 19;
  const iconColor = colors.isDark ? '#FFFFFF' : '#000000';
  const busy = action === 'refresh' && refreshing;

  // Bridge only threshold crossings, never every scroll frame.
  useAnimatedReaction(
    () => getHomeListAction(scrollY.value),
    (next, previous) => {
      if (next !== previous) runOnJS(setAction)(next);
    },
    [scrollY],
  );

  const icon = busy ? (
    <ActivityIndicator size="small" color={iconColor} />
  ) : Platform.OS === 'ios' ? (
    <SymbolView
      name={action === 'scrollToTop' ? 'arrow.up' : 'arrow.clockwise'}
      size={iconSize}
      weight="regular"
      tintColor={iconColor}
    />
  ) : (
    <Ionicons
      name={action === 'scrollToTop' ? 'arrow-up-outline' : 'refresh-outline'}
      size={iconSize}
      color={iconColor}
    />
  );

  return (
    <>
      {showFeedSortButton && nodeName && supportsNodeSortToggle(nodeName) ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`当前排序：${sortMode === 'postTime' ? '新帖子' : '新回复'}，点击切换`}
          onPress={() => {
            const next = sortMode === 'postTime' ? 'replyTime' : 'postTime';
            void Haptics.selectionAsync();
            setNodeSortMode(nodeName, next);
            onSortChange?.();
            toastInfo(`已切换为${next === 'postTime' ? '新帖子' : '新回复'}排序`);
          }}
          style={({ pressed }) => [
            styles.position,
            {
              bottom: insets.bottom + spacing.md + HOME_ACTION_DIAMETER + 10,
              right: useGlass ? SEARCH_CENTER_INSET - HOME_ACTION_DIAMETER / 2 : spacing.lg,
            },
            useGlass ? styles.glassTarget : styles.shadow,
            pressed && { opacity: 0.7 },
          ]}
        >
          <Animated.View style={useGlass ? circleStyle : undefined}>
            {useGlass ? (
              <GlassView
                glassEffectStyle="regular"
                isInteractive
                colorScheme={colors.isDark ? 'dark' : 'light'}
                style={[styles.circle, styles.searchCircle]}
              >
                <Text style={[styles.sortText, { color: iconColor }]}>
                  {sortMode === 'postTime' ? '新帖' : '回复'}
                </Text>
              </GlassView>
            ) : (
              <View
                style={[
                  styles.circle,
                  {
                    backgroundColor: colors.tabBarBg,
                    borderColor: colors.divider,
                    borderWidth: StyleSheet.hairlineWidth,
                  },
                ]}
              >
                <Text style={[styles.sortText, { color: iconColor }]}>
                  {sortMode === 'postTime' ? '新帖' : '回复'}
                </Text>
              </View>
            )}
          </Animated.View>
        </Pressable>
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={action === 'scrollToTop' ? '回到顶部' : '刷新当前列表'}
        accessibilityState={{ disabled: busy, busy }}
        disabled={busy}
        onPress={onPress}
        style={({ pressed }) => [
          styles.position,
          // NativeTabs includes its bottom bar in this screen's safe-area inset.
          {
            bottom: insets.bottom + spacing.md,
            right: useGlass ? SEARCH_CENTER_INSET - HOME_ACTION_DIAMETER / 2 : spacing.lg,
          },
          useGlass ? styles.glassTarget : styles.shadow,
          pressed && { opacity: 0.7 },
        ]}
      >
        <Animated.View style={useGlass ? circleStyle : undefined}>
          {useGlass ? (
            <GlassView
              glassEffectStyle="regular"
              isInteractive
              colorScheme={colors.isDark ? 'dark' : 'light'}
              style={[styles.circle, styles.searchCircle]}
            >
              {icon}
            </GlassView>
          ) : (
            <View
              style={[
                styles.circle,
                {
                  backgroundColor: colors.tabBarBg,
                  borderColor: colors.divider,
                  borderWidth: StyleSheet.hairlineWidth,
                },
              ]}
            >
              {icon}
            </View>
          )}
        </Animated.View>
      </Pressable>
    </>
  );
}

const styles = StyleSheet.create({
  sortText: { fontSize: 14, fontWeight: '600' },
  position: {
    position: 'absolute',
    zIndex: 10,
  },
  circle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
  },
  glassTarget: {
    width: HOME_ACTION_DIAMETER,
    height: HOME_ACTION_DIAMETER,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchCircle: {
    width: '100%',
    height: '100%',
    borderRadius: HOME_ACTION_DIAMETER / 2,
  },
  shadow: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.1,
    shadowRadius: 10,
    elevation: 5,
  },
});
