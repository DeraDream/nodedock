import { isLiquidGlassAvailable } from 'expo-glass-effect';
import { HeaderHeightContext } from 'expo-router/react-navigation';
import { useContext } from 'react';
import { Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { resolveIosHeaderInset } from '@/utils/iosHeaderInset';

export { resolveIosHeaderInset, type ResolveIosHeaderInsetParams } from '@/utils/iosHeaderInset';

/**
 * 读取 iOS 原生 `UINavigationBar` 的真实底部高度（`HeaderHeightContext`），
 * 并结合 iOS 26 Liquid Glass 悬浮胶囊栏底缘做安全兜底，确保刘海屏与灵动岛机型吸顶区均不被遮挡。
 */
export function useIosHeaderInset(enabled = true): number {
  const insets = useSafeAreaInsets();
  const measuredHeaderHeight = useContext(HeaderHeightContext);

  if (!enabled || Platform.OS !== 'ios') {
    return 0;
  }

  return resolveIosHeaderInset({
    measuredHeaderHeight,
    safeTopInset: insets.top,
    hasLiquidGlass: isLiquidGlassAvailable(),
  });
}
