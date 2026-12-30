import {
  Button,
  Form,
  HStack,
  Host,
  Section,
  Spacer,
  Text as NativeText,
  VStack,
} from '@expo/ui/swift-ui';
import { font, foregroundStyle, tint } from '@expo/ui/swift-ui/modifiers';
import { useQuery } from '@tanstack/react-query';
import { router, Stack } from 'expo-router';
import React from 'react';
import { Platform, Pressable, ScrollView, Text, View } from 'react-native';

import { fetchSignInHistory } from '@/api/account';
import { EmptyState } from '@/components/EmptyState';
import { SafeScreen } from '@/components/SafeScreen';
import { getIosNativeFormScreenOptions, SettingsIcon } from '@/components/settings/SettingsRows';
import { useAuth } from '@/store/AuthProvider';
import { useAppTheme } from '@/theme/ThemeProvider';
import { formatRelativeTime } from '@/utils/format';

function displayTime(time: string): string {
  const timestamp = Date.parse(time);
  return Number.isFinite(timestamp) ? formatRelativeTime(Math.floor(timestamp / 1000)) : '时间未知';
}

function displayExactTime(time: string): string {
  const timestamp = Date.parse(time);
  return Number.isFinite(timestamp) ? new Date(timestamp).toLocaleString() : '时间未知';
}

export default function AccountSecurityScreen() {
  const { hasWebSession, webSession, accountKey } = useAuth();
  const { colors } = useAppTheme();
  const { data, error, isLoading, refetch } = useQuery({
    queryKey: ['account', accountKey, 'sign-in-history'],
    queryFn: ({ signal }) => fetchSignInHistory(signal),
    enabled: hasWebSession,
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });
  const status = isLoading ? '正在读取登录记录…' : error ? '读取登录记录失败' : '暂无登录记录';

  return (
    <SafeScreen>
      <Stack.Screen
        options={
          Platform.OS === 'ios'
            ? getIosNativeFormScreenOptions('账号安全', colors.isDark)
            : { title: '账号安全' }
        }
      />
      {!hasWebSession ? (
        <EmptyState
          icon="person-circle-outline"
          title="尚未登录 NodeSeek"
          description="登录后查看账号安全信息。"
          actionLabel="登录 NodeSeek"
          onAction={() => router.push('/web-signin')}
        />
      ) : Platform.OS === 'ios' ? (
        <Host style={{ flex: 1 }} colorScheme={colors.isDark ? 'dark' : 'light'}>
          <Form modifiers={[tint(colors.brand)]}>
            <Section title="安全设置">
              <Button onPress={() => router.push('/two-factor')}>
                <HStack spacing={12}>
                  <SettingsIcon systemName="lock.shield.fill" color="green" />
                  <NativeText
                    modifiers={[foregroundStyle({ type: 'hierarchical', style: 'primary' })]}
                  >
                    双因素认证
                  </NativeText>
                  <Spacer />
                  <NativeText
                    modifiers={[foregroundStyle({ type: 'hierarchical', style: 'secondary' })]}
                  >
                    ›
                  </NativeText>
                </HStack>
              </Button>
            </Section>
            <Section
              title="最近登录的 IP 地址"
              footer={
                <NativeText
                  modifiers={[
                    font({ textStyle: 'footnote' }),
                    foregroundStyle({ type: 'hierarchical', style: 'secondary' }),
                  ]}
                >
                  {`当前账号：@${webSession?.username ?? ''}。登录时间按设备本地时区显示。`}
                </NativeText>
              }
            >
              {data?.length ? (
                data.map((entry, index) => (
                  <HStack key={`${entry.ip}-${entry.time}-${index}`} spacing={12}>
                    <SettingsIcon systemName="network" color="blue" />
                    <VStack alignment="leading" spacing={2}>
                      <NativeText
                        modifiers={[
                          font({ weight: 'semibold' }),
                          foregroundStyle({ type: 'hierarchical', style: 'primary' }),
                        ]}
                      >
                        {entry.ip}
                      </NativeText>
                      <NativeText
                        modifiers={[
                          font({ textStyle: 'caption' }),
                          foregroundStyle({ type: 'hierarchical', style: 'secondary' }),
                        ]}
                      >
                        {displayExactTime(entry.time)}
                      </NativeText>
                    </VStack>
                    <Spacer />
                    <NativeText
                      modifiers={[
                        font({ textStyle: 'caption' }),
                        foregroundStyle({ type: 'hierarchical', style: 'secondary' }),
                      ]}
                    >
                      {displayTime(entry.time)}
                    </NativeText>
                  </HStack>
                ))
              ) : (
                <HStack spacing={12}>
                  <SettingsIcon systemName="network" color="blue" />
                  <NativeText
                    modifiers={[foregroundStyle({ type: 'hierarchical', style: 'secondary' })]}
                  >
                    {status}
                  </NativeText>
                  <Spacer />
                  {error ? <Button label="重试" onPress={() => void refetch()} /> : null}
                </HStack>
              )}
            </Section>
          </Form>
        </Host>
      ) : (
        <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 20, gap: 12 }}>
          <Text style={{ color: colors.textSecondary }}>当前账号：@{webSession?.username}</Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push('/two-factor')}
            style={{ backgroundColor: colors.card, borderRadius: 12, padding: 16 }}
          >
            <Text style={{ color: colors.textPrimary }}>双因素认证　›</Text>
          </Pressable>
          <Text style={{ color: colors.textSecondary, fontSize: 13, marginLeft: 4, marginTop: 8 }}>
            最近登录的 IP 地址
          </Text>
          <View style={{ backgroundColor: colors.card, borderRadius: 12, overflow: 'hidden' }}>
            {data?.length ? (
              data.map((entry, index) => (
                <View
                  key={`${entry.ip}-${entry.time}-${index}`}
                  style={{
                    padding: 16,
                    flexDirection: 'row',
                    alignItems: 'center',
                    borderBottomWidth: index < data.length - 1 ? 1 : 0,
                    borderColor: colors.divider,
                  }}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: colors.textPrimary }}>{entry.ip}</Text>
                    <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 4 }}>
                      {displayExactTime(entry.time)}
                    </Text>
                  </View>
                  <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
                    {displayTime(entry.time)}
                  </Text>
                </View>
              ))
            ) : (
              <View style={{ padding: 16, flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={{ color: colors.textSecondary }}>{status}</Text>
                {error ? (
                  <Pressable onPress={() => void refetch()} accessibilityRole="button">
                    <Text style={{ color: colors.brand }}>重试</Text>
                  </Pressable>
                ) : null}
              </View>
            )}
          </View>
          <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
            登录时间按设备本地时区显示。
          </Text>
        </ScrollView>
      )}
    </SafeScreen>
  );
}
