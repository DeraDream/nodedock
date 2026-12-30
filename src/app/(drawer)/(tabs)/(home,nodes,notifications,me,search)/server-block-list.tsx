import {
  Button,
  Form,
  HStack,
  Host,
  Section,
  Spacer,
  SwipeActions,
  Text as NativeText,
  VStack,
} from '@expo/ui/swift-ui';
import { disabled, font, foregroundStyle, tint } from '@expo/ui/swift-ui/modifiers';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, Stack } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';

import {
  addServerBlockedMember,
  fetchServerBlockList,
  removeServerBlockedMember,
  type ServerBlockedMember,
} from '@/api/account';
import { EmptyState } from '@/components/EmptyState';
import { SafeScreen } from '@/components/SafeScreen';
import { getIosNativeFormScreenOptions, SettingsIcon } from '@/components/settings/SettingsRows';
import { useAuth } from '@/store/AuthProvider';
import { useAppTheme } from '@/theme/ThemeProvider';
import { toastError, toastSuccess } from '@/utils/toast';

export default function ServerBlockListScreen() {
  const { accountKey } = useAuth();
  return <ServerBlockListContent key={accountKey} />;
}

function ServerBlockListContent() {
  const { colors } = useAppTheme();
  const { hasWebSession, accountKey, webSession } = useAuth();
  const queryClient = useQueryClient();
  const [visible, setVisible] = useState(false);
  const [username, setUsername] = useState('');
  const [submitError, setSubmitError] = useState('');
  const [saving, setSaving] = useState(false);
  const submitting = useRef(false);
  const deleting = useRef(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const activeAccount = useRef<string | null>(accountKey);

  useEffect(() => {
    activeAccount.current = accountKey;
    return () => {
      activeAccount.current = null;
    };
  }, [accountKey]);

  const promptAdd = (initialValue = '') => {
    Alert.prompt(
      '添加屏蔽用户',
      '输入要屏蔽的 NodeSeek 用户名',
      [
        { text: '取消', style: 'cancel' },
        {
          text: '添加',
          onPress: (value) => {
            const name = (value ?? '').trim();
            if (!name) {
              Alert.alert('无法添加', '请输入用户名', [
                { text: '取消', style: 'cancel' },
                { text: '重新编辑', onPress: () => promptAdd(value ?? '') },
              ]);
              return;
            }
            void handleAdd(name);
          },
        },
      ],
      'plain-text',
      initialValue,
    );
  };

  const handleAdd = async (input = username) => {
    const name = input.trim();
    if (!name || submitting.current || !hasWebSession) return;
    const submittedAccount = accountKey;
    submitting.current = true;
    setSaving(true);
    setSubmitError('');
    try {
      await addServerBlockedMember(name);
      await queryClient.invalidateQueries({
        queryKey: ['account', submittedAccount, 'server-block-list'],
      });
      if (activeAccount.current === submittedAccount) {
        setVisible(false);
        setUsername('');
        toastSuccess('已添加屏蔽用户');
      }
    } catch (err) {
      if (activeAccount.current === submittedAccount) {
        const message = err instanceof Error ? err.message : '添加失败，请稍后重试';
        if (Platform.OS === 'ios') {
          Alert.alert('添加失败', message, [
            { text: '取消', style: 'cancel' },
            { text: '重新编辑', onPress: () => promptAdd(input) },
          ]);
        } else {
          setSubmitError(message);
        }
      }
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  };

  const confirmRemove = (member: ServerBlockedMember) => {
    const selectedAccount = accountKey;
    Alert.alert(
      '解除屏蔽',
      `确定从 NodeSeek 屏蔽名单中移除 @${member.block_member_name} 吗？不会修改本机屏蔽名单。`,
      [
        { text: '取消', style: 'cancel' },
        {
          text: '解除屏蔽',
          style: 'destructive',
          onPress: () => {
            if (activeAccount.current !== selectedAccount || deleting.current) return;
            deleting.current = true;
            setDeletingId(member.block_member_id);
            void (async () => {
              try {
                await removeServerBlockedMember(member.block_member_id);
                await queryClient.invalidateQueries({
                  queryKey: ['account', selectedAccount, 'server-block-list'],
                });
                if (activeAccount.current === selectedAccount) toastSuccess('已解除服务端屏蔽');
              } catch (err) {
                if (activeAccount.current === selectedAccount)
                  toastError('解除屏蔽失败', err instanceof Error ? err.message : '请稍后重试');
              } finally {
                deleting.current = false;
                setDeletingId(null);
              }
            })();
          },
        },
      ],
    );
  };

  const { data, error, isLoading, refetch } = useQuery({
    queryKey: ['account', accountKey, 'server-block-list'],
    queryFn: ({ signal }) => fetchServerBlockList(signal),
    enabled: hasWebSession,
    staleTime: 0,
    retry: false,
  });

  return (
    <SafeScreen>
      <Stack.Screen
        options={{
          ...(Platform.OS === 'ios'
            ? getIosNativeFormScreenOptions('NodeSeek 屏蔽名单', colors.isDark)
            : { title: 'NodeSeek 屏蔽名单' }),
          ...(Platform.OS !== 'ios' && hasWebSession
            ? {
                headerRight: () => (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="添加屏蔽用户"
                    onPress={() => setVisible(true)}
                  >
                    <Text style={{ color: colors.textPrimary, fontSize: 28 }}>＋</Text>
                  </Pressable>
                ),
              }
            : {}),
        }}
      />
      {Platform.OS === 'ios' && hasWebSession ? (
        <Stack.Toolbar placement="right">
          <Stack.Toolbar.Button
            icon="plus"
            accessibilityLabel="添加屏蔽用户"
            onPress={() => promptAdd()}
          />
        </Stack.Toolbar>
      ) : null}
      <Modal
        visible={visible && hasWebSession}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!saving) setVisible(false);
        }}
      >
        <View
          style={{
            flex: 1,
            justifyContent: 'center',
            padding: 28,
            backgroundColor: 'rgba(0,0,0,0.5)',
          }}
        >
          <View style={{ backgroundColor: colors.card, borderRadius: 16, padding: 20, gap: 14 }}>
            <Text style={{ color: colors.textPrimary, fontSize: 18, fontWeight: '600' }}>
              添加屏蔽用户
            </Text>
            <Text style={{ color: colors.textSecondary }}>输入要屏蔽的 NodeSeek 用户名</Text>
            <TextInput
              accessibilityLabel="用户名"
              placeholder="用户名"
              placeholderTextColor={colors.textSecondary}
              value={username}
              onChangeText={(text) => {
                setUsername(text);
                setSubmitError('');
              }}
              editable={!saving}
              autoCapitalize="none"
              autoCorrect={false}
              style={{
                color: colors.textPrimary,
                borderColor: colors.divider,
                borderWidth: 1,
                borderRadius: 8,
                padding: 12,
              }}
            />
            {submitError ? (
              <Text accessibilityRole="alert" style={{ color: '#E5484D' }}>
                {submitError}
              </Text>
            ) : null}
            <View
              style={{
                flexDirection: 'row',
                justifyContent: 'flex-end',
                alignItems: 'center',
                gap: 24,
              }}
            >
              <Pressable
                accessibilityRole="button"
                disabled={saving}
                onPress={() => {
                  setVisible(false);
                  setSubmitError('');
                }}
              >
                <Text style={{ color: colors.textSecondary }}>取消</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ disabled: saving || !username.trim() }}
                disabled={saving || !username.trim()}
                onPress={() => void handleAdd()}
              >
                {saving ? (
                  <ActivityIndicator />
                ) : (
                  <Text style={{ color: colors.textPrimary, opacity: username.trim() ? 1 : 0.4 }}>
                    添加
                  </Text>
                )}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
      {!hasWebSession ? (
        <EmptyState
          icon="person-circle-outline"
          title="尚未登录 NodeSeek"
          description="登录后查看账号的屏蔽名单。"
          actionLabel="登录 NodeSeek"
          onAction={() => router.push('/web-signin')}
        />
      ) : isLoading ? (
        <ActivityIndicator style={{ marginTop: 40 }} />
      ) : error && !data ? (
        <EmptyState
          icon="cloud-offline-outline"
          title="读取屏蔽名单失败"
          description={error instanceof Error ? error.message : '请稍后重试'}
          actionLabel="重试"
          onAction={() => void refetch()}
        />
      ) : Platform.OS === 'ios' ? (
        <Host style={{ flex: 1 }} colorScheme={colors.isDark ? 'dark' : 'light'}>
          <Form modifiers={[tint(colors.brand)]}>
            <Section
              title={`已屏蔽用户 (${data?.length ?? 0})`}
              footer={
                <NativeText
                  modifiers={[
                    font({ textStyle: 'footnote' }),
                    foregroundStyle({ type: 'hierarchical', style: 'secondary' }),
                  ]}
                >
                  {`当前账号：@${webSession?.username ?? ''}。此名单保存在 NodeSeek，与本机屏蔽列表分开。向左滑动或点击右侧按钮解除屏蔽。`}
                </NativeText>
              }
            >
              {data?.length ? (
                data.map((member) => (
                  <SwipeActions key={member.block_member_id}>
                    <HStack spacing={12}>
                      <Button
                        onPress={() =>
                          router.push({
                            pathname: '/member/[username]',
                            params: { username: member.block_member_name },
                          })
                        }
                      >
                        <HStack spacing={12}>
                          <SettingsIcon systemName="person.crop.circle.badge.xmark" color="red" />
                          <VStack alignment="leading" spacing={2}>
                            <NativeText
                              modifiers={[
                                font({ weight: 'semibold' }),
                                foregroundStyle({ type: 'hierarchical', style: 'primary' }),
                              ]}
                            >{`@${member.block_member_name}`}</NativeText>
                            <NativeText
                              modifiers={[
                                font({ textStyle: 'caption' }),
                                foregroundStyle({ type: 'hierarchical', style: 'secondary' }),
                              ]}
                            >{`用户 ID：${member.block_member_id}`}</NativeText>
                          </VStack>
                        </HStack>
                      </Button>
                      <Spacer />
                      <Button
                        label={deletingId === member.block_member_id ? '处理中…' : '解除'}
                        modifiers={[disabled(deletingId !== null)]}
                        onPress={() => confirmRemove(member)}
                      />
                    </HStack>
                    <SwipeActions.Actions edge="trailing">
                      <Button
                        role="destructive"
                        label="解除屏蔽"
                        modifiers={[disabled(deletingId !== null)]}
                        onPress={() => confirmRemove(member)}
                      />
                    </SwipeActions.Actions>
                  </SwipeActions>
                ))
              ) : (
                <NativeText
                  modifiers={[foregroundStyle({ type: 'hierarchical', style: 'secondary' })]}
                >
                  暂无屏蔽用户
                </NativeText>
              )}
            </Section>
          </Form>
        </Host>
      ) : (
        <ScrollView contentContainerStyle={{ padding: 20, gap: 12 }}>
          <Text style={{ color: colors.textSecondary }}>当前账号：@{webSession?.username}</Text>
          <Text style={{ color: colors.textSecondary }}>
            此名单保存在 NodeSeek，与本机屏蔽列表分开。
          </Text>
          {data?.length ? (
            data.map((member) => (
              <View
                key={member.block_member_id}
                style={{ backgroundColor: colors.card, borderRadius: 12, padding: 16 }}
              >
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                  }}
                >
                  <Pressable
                    style={{ flex: 1 }}
                    accessibilityRole="button"
                    accessibilityLabel={`查看 ${member.block_member_name} 的个人主页`}
                    onPress={() =>
                      router.push({
                        pathname: '/member/[username]',
                        params: { username: member.block_member_name },
                      })
                    }
                  >
                    <Text style={{ color: colors.textPrimary, fontSize: 16 }}>
                      @{member.block_member_name}
                    </Text>
                    <Text style={{ color: colors.textSecondary, marginTop: 4 }}>
                      用户 ID：{member.block_member_id}
                    </Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`解除屏蔽 ${member.block_member_name}`}
                    disabled={deletingId !== null}
                    onPress={() => confirmRemove(member)}
                    hitSlop={8}
                  >
                    {deletingId === member.block_member_id ? (
                      <ActivityIndicator />
                    ) : (
                      <Text style={{ color: '#E5484D', opacity: deletingId !== null ? 0.4 : 1 }}>
                        解除屏蔽
                      </Text>
                    )}
                  </Pressable>
                </View>
              </View>
            ))
          ) : (
            <Text style={{ color: colors.textSecondary, marginTop: 24 }}>暂无服务端屏蔽用户</Text>
          )}
        </ScrollView>
      )}
    </SafeScreen>
  );
}
