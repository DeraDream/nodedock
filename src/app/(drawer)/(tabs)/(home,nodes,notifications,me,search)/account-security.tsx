import { router, Stack } from 'expo-router';
import React from 'react';
import { ScrollView, Text, View } from 'react-native';

import { EmptyState } from '@/components/EmptyState';
import { SafeScreen } from '@/components/SafeScreen';
import { useAuth } from '@/store/AuthProvider';
import { useAppTheme } from '@/theme/ThemeProvider';

export default function AccountSecurityScreen() {
  const { hasWebSession, webSession } = useAuth();
  const { colors } = useAppTheme();

  return (
    <SafeScreen>
      <Stack.Screen options={{ title: '账号安全' }} />
      {!hasWebSession ? (
        <EmptyState
          icon="person-circle-outline"
          title="尚未登录 NodeSeek"
          description="登录后查看账号安全信息。"
          actionLabel="登录 NodeSeek"
          onAction={() => router.push('/web-signin')}
        />
      ) : (
        <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 20, gap: 12 }}>
          <Text style={{ color: colors.textSecondary }}>当前账号：@{webSession?.username}</Text>
          <Text style={{ color: colors.textSecondary, fontSize: 13, marginLeft: 4, marginTop: 8 }}>
            最近登录的 IP 地址
          </Text>
          <View style={{ backgroundColor: colors.card, borderRadius: 12, overflow: 'hidden' }}>
            <View
              style={{
                minHeight: 56,
                paddingHorizontal: 16,
                paddingVertical: 14,
                justifyContent: 'center',
              }}
            >
              <Text style={{ color: colors.textSecondary, fontSize: 14 }}>
                暂不可用，等待接入登录记录接口
              </Text>
            </View>
          </View>
        </ScrollView>
      )}
    </SafeScreen>
  );
}
