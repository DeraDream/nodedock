import React from 'react';
import { StyleSheet, View } from 'react-native';

import { useAppTheme } from '@/theme/ThemeProvider';

interface SplitLayoutProps {
  /** 左栏宽度，用 getSplitLeftPaneWidth 按窗口宽度计算。 */
  leftWidth: number;
  /** 左栏内容（列表）。 */
  left: React.ReactNode;
  /** 右栏内容（帖子详情或占位）。 */
  right: React.ReactNode;
}

/**
 * iPhone Duo 双栏：左侧固定宽度列表（右侧一条细分割线），右侧占满剩余空间。
 * 只负责布局；是否进入双栏由调用方根据 useDuoSplitLayout().isSplitMode 决定。
 */
export function SplitLayout({ leftWidth, left, right }: SplitLayoutProps) {
  const { colors } = useAppTheme();

  return (
    <View style={[styles.splitRow, { backgroundColor: colors.canvas }]}>
      <View
        style={[
          styles.leftPane,
          {
            width: leftWidth,
            borderRightColor: colors.divider,
          },
        ]}
      >
        {left}
      </View>
      <View style={styles.rightPane}>{right}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  splitRow: {
    flex: 1,
    flexDirection: 'row',
  },
  leftPane: {
    borderRightWidth: StyleSheet.hairlineWidth,
  },
  rightPane: {
    flex: 1,
  },
});
