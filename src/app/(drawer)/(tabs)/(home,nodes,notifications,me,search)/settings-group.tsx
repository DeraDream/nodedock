import { useLocalSearchParams } from 'expo-router';

import { NativeSettingsScreen } from '@/components/settings/NativeSettingsScreen';

export default function SettingsGroupScreen() {
  const { category } = useLocalSearchParams<{ category?: string }>();
  return <NativeSettingsScreen category={category} />;
}
