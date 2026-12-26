import Ionicons, { type IoniconsIconName } from '@react-native-vector-icons/ionicons';
import * as Haptics from 'expo-haptics';
import React from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';

import { useAppTheme } from '@/theme/ThemeProvider';

import { styles } from './styles';

export interface QingboMenuRowProps {
  icon: IoniconsIconName;
  title: string;
  badge?: string;
  pending?: boolean;
  onPress: () => void;
}

export function QingboMenuRow({
  icon,
  title,
  badge,
  pending = false,
  onPress,
}: QingboMenuRowProps) {
  const { colors } = useAppTheme();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ busy: pending, disabled: pending }}
      disabled={pending}
      onPress={() => {
        void Haptics.selectionAsync();
        onPress();
      }}
      style={({ pressed }) => [
        styles.xMenuRow,
        (pressed || pending) && { backgroundColor: colors.surface2 },
      ]}
    >
      <View style={styles.xMenuIconBox}>
        <Ionicons name={icon} size={22} color={colors.textPrimary} />
      </View>
      <Text style={[styles.xMenuTitle, { color: colors.textPrimary }]} numberOfLines={1}>
        {title}
      </Text>
      <View style={styles.flexSpacer} />
      {pending ? (
        <ActivityIndicator size="small" color={colors.brand} />
      ) : badge ? (
        <View style={[styles.unreadBadge, { backgroundColor: colors.brand }]}>
          <Text style={styles.unreadBadgeText} allowFontScaling={false}>
            {badge}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
}
