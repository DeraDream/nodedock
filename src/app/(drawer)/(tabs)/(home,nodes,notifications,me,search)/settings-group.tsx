import { Redirect, useLocalSearchParams } from 'expo-router';

import { NativeSettingsScreen } from '@/components/settings/NativeSettingsScreen';

export default function SettingsGroupScreen() {
  const { category } = useLocalSearchParams<{ category?: string }>();
  if (category === 'storage') return <Redirect href="/storage" />;
  return <NativeSettingsScreen category={category} />;
}
