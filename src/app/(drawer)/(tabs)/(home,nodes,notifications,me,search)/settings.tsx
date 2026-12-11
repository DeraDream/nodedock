import { Platform } from 'react-native';

import { LegacySettingsScreen } from '@/components/settings/LegacySettingsScreen';
import { NativeSettingsScreen } from '@/components/settings/NativeSettingsScreen';

/**
 * iOS：SwiftUI 原生 `Form` 分组列表 + Odysseus 同款多彩 SF Symbols 图标；
 * 其他平台：保留原 React Native 卡片式设置页。
 */
export default function SettingsScreen() {
  if (Platform.OS === 'ios') {
    return <NativeSettingsScreen />;
  }
  return <LegacySettingsScreen />;
}
