import type { ViewStyle } from 'react-native';

import { spacing } from '@/theme/tokens';

/**
 * 双栏里左侧列表「当前选中」条目的样式（和 TopicCard 的选中样式一致）：
 * 卡片模式用品牌色描边，经典模式用左侧品牌色竖条。背景色由各行自己处理。
 */
export function getSelectedRowStyle(isCard: boolean, brandColor: string): ViewStyle {
  if (isCard) {
    return { borderWidth: 1, borderColor: `${brandColor}45` };
  }
  return { borderLeftWidth: 3, borderLeftColor: brandColor, paddingLeft: spacing.lg - 3 };
}
