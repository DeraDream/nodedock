import Ionicons from '@react-native-vector-icons/ionicons';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import { SymbolView } from 'expo-symbols';
import React, { useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, View } from 'react-native';
import { runOnJS, useAnimatedReaction, type SharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAppTheme } from '@/theme/ThemeProvider';
import { spacing } from '@/theme/tokens';
import { getHomeListAction, type HomeListAction } from '@/utils/homeListAction';

const ICON_SIZE = 19;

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
  const useGlass = Platform.OS === 'ios' && isLiquidGlassAvailable();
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
      size={ICON_SIZE}
      weight="regular"
      tintColor={iconColor}
    />
  ) : (
    <Ionicons
      name={action === 'scrollToTop' ? 'arrow-up-outline' : 'refresh-outline'}
      size={ICON_SIZE}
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
        { bottom: insets.bottom + spacing.md },
        !useGlass && styles.shadow,
        pressed && { opacity: 0.7 },
      ]}
    >
      {useGlass ? (
        <GlassView
          glassEffectStyle="regular"
          isInteractive
          colorScheme={colors.isDark ? 'dark' : 'light'}
          style={styles.circle}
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
    </Pressable>
  );
}

const styles = StyleSheet.create({
  position: {
    position: 'absolute',
    right: spacing.lg,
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
  shadow: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.1,
    shadowRadius: 10,
    elevation: 5,
  },
});
