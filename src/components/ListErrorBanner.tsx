import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useAppTheme } from '@/theme/ThemeProvider';
import { isChallengeRequiredError, openChallengeVerificationPage } from '@/utils/challengeRecovery';

export function ListErrorBanner({
  error,
  onRetry,
  timedOut = false,
}: {
  error: unknown;
  onRetry: () => void;
  timedOut?: boolean;
}) {
  const { colors } = useAppTheme();
  const challenge = isChallengeRequiredError(error);
  return (
    <View style={[styles.container, { backgroundColor: colors.surface2 }]}>
      <Text style={[styles.message, { color: colors.textSecondary }]}>
        {challenge
          ? '需要完成安全验证，当前显示上次内容'
          : timedOut
            ? '刷新耗时较长，当前显示上次内容'
            : '刷新失败，当前显示上次内容'}
      </Text>
      {challenge ? (
        <Pressable accessibilityRole="button" onPress={() => openChallengeVerificationPage('/')}>
          <Text style={{ color: colors.brand }}>去验证</Text>
        </Pressable>
      ) : null}
      <Pressable accessibilityRole="button" onPress={onRetry}>
        <Text style={{ color: colors.brand }}>重试</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 10 },
  message: { flex: 1, fontSize: 13 },
});
