import { usePathname } from 'expo-router';
import { Drawer } from 'expo-router/drawer';
import React from 'react';

import { AppDrawerContent } from '@/components/AppDrawerContent';
import { useAppTheme } from '@/theme/ThemeProvider';
import { onDrawerGestureEnd, onDrawerGestureStart } from '@/utils/drawerGestureGuard';

const TOP_LEVEL_TAB_PATHS = new Set(['/', '/nodes', '/notifications', '/me', '/search']);

export default function DrawerLayout() {
  const { colors } = useAppTheme();
  const pathname = usePathname();
  const isTopLevelTab = TOP_LEVEL_TAB_PATHS.has(pathname);

  return (
    <Drawer
      drawerContent={(props) => <AppDrawerContent {...props} />}
      screenListeners={{
        gestureStart: () => onDrawerGestureStart(),
        gestureEnd: () => onDrawerGestureEnd(),
        gestureCancel: () => onDrawerGestureEnd(),
        transitionStart: () => onDrawerGestureStart(),
        transitionEnd: () => onDrawerGestureEnd(),
      }}
      screenOptions={{
        headerShown: false,
        // Qingbo / X 1:1 push-aside drawer physics:
        // Main card stays full-height and slides right by 320pt with zero dark dimming overlay.
        sceneStyle: { backgroundColor: colors.card },
        drawerPosition: 'left',
        drawerType: 'slide',
        swipeEnabled: isTopLevelTab,
        swipeEdgeWidth: 76,
        swipeMinDistance: 28,
        overlayColor: 'transparent',
        drawerStyle: {
          width: 320,
          backgroundColor: colors.card,
          borderRightWidth: 0,
        },
      }}
    >
      <Drawer.Screen
        name="(tabs)"
        options={{
          title: 'NodeDock',
        }}
      />
    </Drawer>
  );
}
