import Ionicons from '@react-native-vector-icons/ionicons';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import { SymbolView } from 'expo-symbols';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, View } from 'react-native';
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
import { useAppTheme } from '@/theme/ThemeProvider';
import { spacing } from '@/theme/tokens';
import { HOME_ACTION_MINIMIZED_SCALE, updateHomeActionMinimize } from '@/utils/homeActionMinimize';
import { getHomeListAction, type HomeListAction } from '@/utils/homeListAction';
import { SUPPORTS_TAB_BAR_MINIMIZE } from '@/utils/tabBarScrollSync';

// The standalone iOS search circle is 62 pt across, centered 52 pt from the right edge.
const SEARCH_DIAMETER = 62;
const SEARCH_CENTER_INSET = 52;

interface HomeListActionButtonProps {
  scrollY: SharedValue<number>;
  refreshing: boolean;
  onPress: () => void;
}

/** A stationary companion to NativeTabs' bottom-right search button. */
export function HomeListActionButton({ scrollY, refreshing, onPress }: HomeListActionButtonProps) {
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();
  const [action, setAction] = useState<HomeListAction>('refresh');
  const { autoMinimizeTabBar } = useDevicePrefs();
  const useGlass = Platform.OS === 'ios' && isLiquidGlassAvailable();
  const followsMinimize = useGlass && SUPPORTS_TAB_BAR_MINIMIZE && autoMinimizeTabBar;
  const minimizeState = useSharedValue({ anchor: 0, minimized: false });
  const scale = useSharedValue(1);

  useEffect(() => {
    minimizeState.set({ anchor: Math.max(0, scrollY.value), minimized: false });
    scale.set(withTiming(1, { duration: 200 }));
  }, [followsMinimize, minimizeState, scale, scrollY]);

  useAnimatedReaction(
    () => scrollY.value,
    (y, previous) => {
      if (!followsMinimize || previous === null || y === previous) return;
      const next = updateHomeActionMinimize(minimizeState.value, y);
      if (next.minimized !== minimizeState.value.minimized) {
        scale.set(withTiming(next.minimized ? HOME_ACTION_MINIMIZED_SCALE : 1, { duration: 200 }));
      }
      minimizeState.set(next);
    },
    [followsMinimize, scrollY],
  );
  const scaleStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const iconSize = useGlass ? 26 : 19;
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
          right: useGlass ? SEARCH_CENTER_INSET - SEARCH_DIAMETER / 2 : spacing.lg,
        },
        !useGlass && styles.shadow,
        pressed && { opacity: 0.7 },
      ]}
    >
      <Animated.View style={scaleStyle}>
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
  );
}

const styles = StyleSheet.create({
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
  searchCircle: {
    width: SEARCH_DIAMETER,
    height: SEARCH_DIAMETER,
    borderRadius: SEARCH_DIAMETER / 2,
  },
  shadow: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.1,
    shadowRadius: 10,
    elevation: 5,
  },
});
