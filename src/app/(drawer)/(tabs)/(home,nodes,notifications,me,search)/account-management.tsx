import Ionicons from '@react-native-vector-icons/ionicons';
import { Form, Host, Section, Text as NativeText } from '@expo/ui/swift-ui';
import { font, foregroundStyle, tint } from '@expo/ui/swift-ui/modifiers';
import * as Haptics from 'expo-haptics';
import { router, Stack } from 'expo-router';
import React from 'react';
import { Platform, Pressable, ScrollView, Text, View } from 'react-native';

import { EmptyState } from '@/components/EmptyState';
import { SafeScreen } from '@/components/SafeScreen';
import { getIosNativeFormScreenOptions, SettingsLinkRow } from '@/components/settings/SettingsRows';
import { useAuth } from '@/store/AuthProvider';
import { useAppTheme } from '@/theme/ThemeProvider';
import { typography } from '@/theme/tokens';

export default function AccountManagementScreen() {
  const { hasWebSession, webSession } = useAuth();
  const { colors } = useAppTheme();

  return (
    <SafeScreen>
      <Stack.Screen
        options={
          Platform.OS === 'ios'
            ? getIosNativeFormScreenOptions('账号管理', colors.isDark)
            : { title: '账号管理' }
        }
      />
      {!hasWebSession ? (
        <EmptyState
          icon="person-circle-outline"
          title="尚未登录 NodeSeek"
          description="登录后管理账号资料和安全设置。"
          actionLabel="登录 NodeSeek"
          onAction={() => router.push('/web-signin')}
        />
      ) : Platform.OS === 'ios' ? (
        <Host style={{ flex: 1 }} colorScheme={colors.isDark ? 'dark' : 'light'}>
          <Form modifiers={[tint(colors.brand)]}>
            <Section
              title="账号管理"
              footer={
                <NativeText
                  modifiers={[
                    font({ textStyle: 'footnote' }),
                    foregroundStyle({ type: 'hierarchical', style: 'secondary' }),
                  ]}
                >
                  {`当前账号：@${webSession?.username ?? ''}`}
                </NativeText>
              }
            >
              <SettingsLinkRow
                title="编辑资料"
                systemName="person.crop.circle.fill"
                color="blue"
                onPress={() => router.push('/profile-edit')}
              />
              <SettingsLinkRow
                title="NodeSeek 屏蔽名单"
                systemName="person.crop.circle.badge.xmark"
                color="red"
                onPress={() => router.push('/server-block-list')}
              />
              <SettingsLinkRow
                title="账号安全"
                systemName="lock.shield.fill"
                color="green"
                onPress={() => router.push('/account-security')}
              />
            </Section>
          </Form>
        </Host>
      ) : (
        <ScrollView contentContainerStyle={{ padding: 16 }}>
          <Text
            style={[typography.sectionHeader, { color: colors.textSecondary, marginBottom: 8 }]}
          >
            账号管理
          </Text>
          <View style={{ backgroundColor: colors.card, borderRadius: 12, overflow: 'hidden' }}>
            {(
              [
                { title: '编辑资料', icon: 'person-outline', path: '/profile-edit' },
                {
                  title: 'NodeSeek 屏蔽名单',
                  icon: 'person-remove-outline',
                  path: '/server-block-list',
                },
                { title: '账号安全', icon: 'shield-checkmark-outline', path: '/account-security' },
              ] as const
            ).map((item, index) => (
              <React.Fragment key={item.path}>
                {index > 0 ? (
                  <View style={{ height: 1, backgroundColor: colors.divider, marginLeft: 48 }} />
                ) : null}
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    void Haptics.selectionAsync();
                    router.push(item.path);
                  }}
                  style={({ pressed }) => ({
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 12,
                    paddingHorizontal: 16,
                    minHeight: 52,
                    opacity: pressed ? 0.6 : 1,
                  })}
                >
                  <Ionicons name={item.icon} size={18} color={colors.textSecondary} />
                  <Text style={[typography.body, { color: colors.textPrimary, flex: 1 }]}>
                    {item.title}
                  </Text>
                  <Ionicons name="chevron-forward" size={16} color={colors.textTertiary} />
                </Pressable>
              </React.Fragment>
            ))}
          </View>
          <Text style={[typography.metadata, { color: colors.textSecondary, marginTop: 12 }]}>
            当前账号：@{webSession?.username}
          </Text>
        </ScrollView>
      )}
    </SafeScreen>
  );
}
