import Ionicons from '@react-native-vector-icons/ionicons';
import * as Haptics from 'expo-haptics';
import { Stack } from 'expo-router';
import React from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { SafeScreen } from '@/components/SafeScreen';
import { setTelegramClient, useDevicePrefs } from '@/store/devicePrefs';
import { useAppTheme } from '@/theme/ThemeProvider';
import { radius, spacing } from '@/theme/tokens';
import { testTelegramClient } from '@/utils/externalLink';
import { TELEGRAM_CLIENTS, type TelegramClient } from '@/utils/telegramLinks';

const clients = Object.keys(TELEGRAM_CLIENTS) as TelegramClient[];

export default function TelegramClientScreen() {
  const { colors, typography } = useAppTheme();
  const { telegramClient } = useDevicePrefs();
  const test = async () => {
    if (!(await testTelegramClient(telegramClient))) {
      Alert.alert('未能打开客户端', '请确认已安装所选客户端，且当前版本支持此链接。');
    }
  };

  return (
    <SafeScreen includeBottom>
      <Stack.Screen options={{ title: 'Telegram 默认客户端' }} />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={[styles.group, { backgroundColor: colors.card }]}>
          {clients.map((client, index) => {
            const selected = telegramClient === client;
            return (
              <Pressable
                key={client}
                accessibilityRole="radio"
                accessibilityState={{ checked: selected }}
                onPress={() => {
                  void Haptics.selectionAsync();
                  setTelegramClient(client);
                }}
                style={({ pressed }) => [
                  styles.row,
                  index > 0 && {
                    borderTopWidth: StyleSheet.hairlineWidth,
                    borderColor: colors.divider,
                  },
                  pressed && { backgroundColor: colors.surface2 },
                ]}
              >
                <Text style={[typography.body, { color: colors.textPrimary, flex: 1 }]}>
                  {TELEGRAM_CLIENTS[client]}
                </Text>
                {client === 'ime' ? (
                  <Text style={[typography.metadata, { color: colors.textSecondary }]}>实验性</Text>
                ) : null}
                {selected ? <Ionicons name="checkmark" color={colors.brand} size={22} /> : null}
              </Pressable>
            );
          })}
        </View>
        <Text style={[typography.metadata, styles.note, { color: colors.textSecondary }]}>
          跟随系统时由 iOS 选择客户端。指定客户端无法打开链接时，改用内置浏览器。
        </Text>
        <Pressable
          accessibilityRole="button"
          onPress={test}
          style={({ pressed }) => [
            styles.group,
            styles.row,
            { backgroundColor: pressed ? colors.surface2 : colors.card },
          ]}
        >
          <Text style={[typography.body, { color: colors.brand, flex: 1 }]}>
            测试打开 Telegram 链接
          </Text>
          <Ionicons name="arrow-up-outline" style={styles.arrow} size={18} color={colors.brand} />
        </Pressable>
        <Text style={[typography.metadata, styles.note, { color: colors.textSecondary }]}>
          测试将打开 Telegram 官方频道。若只打开了应用首页，请尝试其他客户端。
        </Text>
      </ScrollView>
    </SafeScreen>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.lg },
  group: { borderRadius: radius.card, overflow: 'hidden' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 48,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    gap: spacing.sm,
  },
  note: { marginHorizontal: spacing.md, marginTop: spacing.sm, marginBottom: spacing.xl },
  arrow: { transform: [{ rotate: '45deg' }] },
});
