import React from 'react';
import { Platform } from 'react-native';

import { NativeKeywordAlertsScreen } from '@/components/settings/NativeKeywordAlertsScreen';

/** 关键词提醒设置页：只有 iOS 原生设置页提供入口，Android 的旧版设置页不改。 */
export default function KeywordAlertsScreen() {
  if (Platform.OS === 'ios') {
    return <NativeKeywordAlertsScreen />;
  }
  return null;
}
