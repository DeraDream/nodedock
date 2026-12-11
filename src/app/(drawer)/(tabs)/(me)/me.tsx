import { Platform } from 'react-native';

import { LegacySettingsScreen } from '@/components/settings/LegacySettingsScreen';
import { NativeSettingsScreen } from '@/components/settings/NativeSettingsScreen';

/**
 * 「我的」Tab：直接展示设置页（iOS 原生 Form）。
 * 顶部账号卡片点击进入个人主页 `/profile`。
 */
export default function MeScreen() {
  if (Platform.OS === 'ios') {
    return <NativeSettingsScreen title="我的" />;
  }
  return <LegacySettingsScreen />;
}
