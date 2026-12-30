import Ionicons from '@react-native-vector-icons/ionicons';
import { isLiquidGlassAvailable } from 'expo-glass-effect';
import { useSegments } from 'expo-router';
import { useDrawerProgress } from 'expo-router/drawer';
import { NativeTabs } from 'expo-router/native-tabs';
import React, { useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, type ColorValue } from 'react-native';
import Animated, { runOnJS, useAnimatedReaction, useAnimatedStyle } from 'react-native-reanimated';

import { useMyBalance } from '@/api';
import { useDuo } from '@/hooks/useDuo';
import {
  getBackgroundNotificationsEnabled,
  syncAppBadgeCount,
} from '@/services/backgroundNotifications';
import { useAuth } from '@/store/AuthProvider';
import { useDevicePrefs } from '@/store/devicePrefs';
import {
  shouldHideTabBarForExperiment,
  useSearchNavigationExperimentMode,
} from '@/store/searchNavigationExperiment';
import { useAppTheme } from '@/theme/ThemeProvider';
import { emitHomeTabRetap } from '@/utils/homeTabRetapBus';
import { notifyDrawerClosed } from '@/utils/drawerTransition';
import { logger } from '@/utils/logger';
import { emitSearchTabRetap } from '@/utils/searchTabRetapBus';
import { scheduleTabBarScrollSync, SUPPORTS_TAB_BAR_MINIMIZE } from '@/utils/tabBarScrollSync';

type IoniconName = React.ComponentProps<typeof Ionicons>['name'];

/**
 * 精致小尺寸 TabBar 图标：通过自定义 family 将向量图标尺寸收敛至 19pt，
 * 搭配淡雅的低饱和度色彩，提升原生 TabBar 的精致感。
 */
const RefinedIonicons = {
  getImageSource: (name: IoniconName, _size: number, color: ColorValue) =>
    Ionicons.getImageSource(name, 19, color),
};

/**
 * 使用 Expo Router `NativeTabs` 原生 TabBar：
 * - 核心 Tab：首页、节点、消息、我的、搜索
 * - 在普通 iPhone 上表现为系统原生底部 TabBar
 * - 在 iPhone Duo（折叠态 / 书本态 / 分屏态）上由 iOS 系统自动适配为侧边垂直导航栏（Vertical Rail）
 */
export default function TabsLayout() {
  const { colors } = useAppTheme();
  const { isDuo } = useDuo();
  const { isAuthenticated } = useAuth();
  const { autoMinimizeTabBar } = useDevicePrefs();
  const { data: myBalance } = useMyBalance();
  const segments: string[] = useSegments();
  const [isTabBarHidden, setIsTabBarHidden] = useState(false);
  const searchExperimentMode = useSearchNavigationExperimentMode();

  const isOnHomeRoot =
    segments[1] === '(tabs)' &&
    segments[2] === '(home)' &&
    (!segments[3] || segments[3] === 'index');
  const isOnHomeRootRef = useRef(isOnHomeRoot);
  isOnHomeRootRef.current = isOnHomeRoot;
  const isOnSearchRoot =
    segments[1] === '(tabs)' &&
    segments[2] === '(search)' &&
    (!segments[3] || segments[3] === 'search' || segments[3] === 'index');

  const unreadCount = isAuthenticated ? (myBalance?.unreadNotifications ?? 0) : 0;
  const unreadBadge =
    unreadCount > 0 ? (unreadCount > 99 ? '99+' : String(unreadCount)) : undefined;

  useEffect(() => {
    void (async () => {
      const enabled = await getBackgroundNotificationsEnabled();
      if (enabled) {
        await syncAppBadgeCount(unreadCount);
      }
    })();
  }, [unreadCount]);

  if (segments[1] === '(tabs)') {
    const shouldHide = shouldHideTabBarForExperiment(segments, searchExperimentMode);
    if (shouldHide !== isTabBarHidden) {
      setIsTabBarHidden(shouldHide);
    }
  }

  const routeSignature = segments.join('/');
  const isTabsActive = segments[1] === '(tabs)';
  const isSearchTab = isTabsActive && segments[2] === '(search)';
  useEffect(() => {
    if (Platform.OS === 'ios' && isSearchTab) {
      logger.info(
        'Search event: tabbar',
        `mode=${searchExperimentMode}`,
        `hidden=${isTabBarHidden}`,
        `root=${isOnSearchRoot}`,
      );
    }
  }, [isOnSearchRoot, isSearchTab, isTabBarHidden, searchExperimentMode]);
  useEffect(() => {
    if (!isTabsActive || isTabBarHidden || !autoMinimizeTabBar) return;
    scheduleTabBarScrollSync({ force: true });
  }, [autoMinimizeTabBar, isTabsActive, isTabBarHidden, routeSignature]);

  const inactiveColor = colors.isDark ? '#6E7176' : '#A6AAB2';
  const activeColor = colors.brand;
  const useLiquidGlass = Platform.OS === 'ios' && isLiquidGlassAvailable();
  const contentStyle = isDuo ? { backgroundColor: colors.card } : undefined;
  const drawerProgress = useDrawerProgress();

  // The drawer spring has a long, nearly invisible tail. Navigate as soon as the
  // remaining offset is visually negligible instead of waiting for it to settle.
  useAnimatedReaction(
    () => drawerProgress.value,
    (progress, previous) => {
      if (previous !== null && previous > 0.04 && progress <= 0.04) {
        runOnJS(notifyDrawerClosed)();
      }
    },
    [drawerProgress],
  );

  // Replicate Qingbo's OptionalDrawerCardTransformModifier:
  // As the drawer slides open (p: 0 -> 1), round the pushed-aside main card's corners
  // to match the iPhone display bezel (~48pt continuous curve) with a crisp hairline stroke.
  const cardTransformStyle = useAnimatedStyle(() => {
    const p = Math.min(Math.max(drawerProgress.value, 0), 1);
    const active = p > 0.005;
    return {
      borderRadius: active ? p * 48 : 0,
      borderWidth: active ? StyleSheet.hairlineWidth * 2 : 0,
    };
  });

  return (
    <Animated.View
      style={[
        styles.drawerSceneCard,
        {
          backgroundColor: colors.canvas,
          borderColor: colors.divider,
        },
        cardTransformStyle,
      ]}
    >
      <NativeTabs
        hidden={isTabBarHidden}
        minimizeBehavior={
          SUPPORTS_TAB_BAR_MINIMIZE ? (autoMinimizeTabBar ? 'onScrollDown' : 'never') : undefined
        }
        labelVisibilityMode="labeled"
        tintColor={activeColor}
        backgroundColor={useLiquidGlass ? undefined : colors.tabBarBg}
        blurEffect={useLiquidGlass ? undefined : 'none'}
        shadowColor={useLiquidGlass ? undefined : colors.divider}
        disableTransparentOnScrollEdge={!useLiquidGlass}
        indicatorColor={colors.surface2}
        iconColor={{ default: inactiveColor, selected: activeColor }}
        labelStyle={{
          default: { color: inactiveColor, fontSize: 10, fontWeight: '400' },
          selected: { color: activeColor, fontSize: 10, fontWeight: '500' },
        }}
      >
        <NativeTabs.Trigger
          name="(home)"
          contentStyle={contentStyle}
          listeners={{
            tabPress: () => {
              if (isOnHomeRootRef.current) {
                emitHomeTabRetap();
              }
            },
          }}
        >
          <NativeTabs.Trigger.Label>首页</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon
            renderingMode="template"
            sf={{ default: 'house', selected: 'house.fill' }}
            src={<NativeTabs.Trigger.VectorIcon family={RefinedIonicons} name="home-outline" />}
          />
        </NativeTabs.Trigger>

        <NativeTabs.Trigger name="(nodes)" contentStyle={contentStyle}>
          <NativeTabs.Trigger.Label>节点</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon
            renderingMode="template"
            sf={{ default: 'square.grid.2x2', selected: 'square.grid.2x2.fill' }}
            src={<NativeTabs.Trigger.VectorIcon family={RefinedIonicons} name="grid-outline" />}
          />
        </NativeTabs.Trigger>

        <NativeTabs.Trigger name="(notifications)" contentStyle={contentStyle}>
          <NativeTabs.Trigger.Label>消息</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon
            renderingMode="template"
            sf={{ default: 'bell', selected: 'bell.fill' }}
            src={
              <NativeTabs.Trigger.VectorIcon
                family={RefinedIonicons}
                name="notifications-outline"
              />
            }
          />
          <NativeTabs.Trigger.Badge hidden={!unreadBadge}>{unreadBadge}</NativeTabs.Trigger.Badge>
        </NativeTabs.Trigger>

        <NativeTabs.Trigger name="(me)" contentStyle={contentStyle}>
          <NativeTabs.Trigger.Label>我的</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon
            renderingMode="template"
            sf={{ default: 'person', selected: 'person.fill' }}
            src={<NativeTabs.Trigger.VectorIcon family={RefinedIonicons} name="person-outline" />}
          />
        </NativeTabs.Trigger>

        <NativeTabs.Trigger
          name="(search)"
          role="search"
          contentStyle={contentStyle}
          listeners={{
            tabPress: () => {
              if (isOnSearchRoot) emitSearchTabRetap();
            },
          }}
        >
          <NativeTabs.Trigger.Label>搜索</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon
            renderingMode="template"
            sf="magnifyingglass"
            src={<NativeTabs.Trigger.VectorIcon family={RefinedIonicons} name="search-outline" />}
          />
        </NativeTabs.Trigger>
      </NativeTabs>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  drawerSceneCard: {
    flex: 1,
    overflow: 'hidden',
    borderCurve: 'continuous',
  },
});
