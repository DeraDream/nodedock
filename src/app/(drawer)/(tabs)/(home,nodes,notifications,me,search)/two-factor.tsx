import {
  Button,
  Form,
  HStack,
  Host,
  Section,
  SecureField,
  Spacer,
  Text as NativeText,
} from '@expo/ui/swift-ui';
import { disabled, font, foregroundStyle, tint } from '@expo/ui/swift-ui/modifiers';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Clipboard from 'expo-clipboard';
import { router, Stack, usePreventRemove } from 'expo-router';
import createQrCode from 'qrcode-generator';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';

import { changeTwoFactor, fetchTwoFactorStatus } from '@/api/account';
import { EmptyState } from '@/components/EmptyState';
import { SafeScreen } from '@/components/SafeScreen';
import { getIosNativeFormScreenOptions, SettingsIcon } from '@/components/settings/SettingsRows';
import { useAuth } from '@/store/AuthProvider';
import { useAppTheme } from '@/theme/ThemeProvider';

function SetupQr({ uri }: { uri: string }) {
  const qr = useMemo(() => {
    const code = createQrCode(0, 'M');
    try {
      code.addData(uri, 'Byte');
      code.make();
    } catch {
      return null;
    }
    const size = code.getModuleCount();
    const runs: { row: number; start: number; length: number }[] = [];
    for (let row = 0; row < size; row++) {
      for (let col = 0; col < size;) {
        if (!code.isDark(row, col)) {
          col++;
          continue;
        }
        const start = col;
        while (col < size && code.isDark(row, col)) col++;
        runs.push({ row, start, length: col - start });
      }
    }
    return { size, runs };
  }, [uri]);
  if (!qr) return <Text>二维码生成失败，请使用手动密钥。</Text>;
  const moduleSize = 256 / (qr.size + 8);
  return (
    <View
      accessibilityLabel="双因素认证二维码，请勿分享"
      style={{ width: 256, height: 256, backgroundColor: 'white' }}
    >
      {qr.runs.map((run) => (
        <View
          key={`${run.row}-${run.start}`}
          style={{
            position: 'absolute',
            left: (run.start + 4) * moduleSize,
            top: (run.row + 4) * moduleSize,
            width: run.length * moduleSize + 0.2,
            height: moduleSize + 0.2,
            backgroundColor: 'black',
          }}
        />
      ))}
    </View>
  );
}

export default function TwoFactorScreen() {
  const { accountKey } = useAuth();
  return <TwoFactorContent key={accountKey} />;
}

function TwoFactorContent() {
  const { accountKey, hasWebSession, webSession } = useAuth();
  const { colors } = useAppTheme();
  const queryClient = useQueryClient();
  const key = ['account', accountKey, 'otp-status'] as const;
  const {
    data: enabled,
    error,
    isLoading,
    refetch,
  } = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => fetchTwoFactorStatus(signal),
    enabled: hasWebSession,
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });
  const [password, setPassword] = useState('');
  const [passwordFieldKey, setPasswordFieldKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [setup, setSetup] = useState<{ secret: string; uri: string } | null>(null);
  const [showSecret, setShowSecret] = useState(false);
  const active = useRef(true);
  const running = useRef(false);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);

  const closeSetup = () =>
    Alert.alert(
      '离开配置页面？',
      '密钥和二维码可能无法再次查看。请先将密钥添加到验证器并安全备份。',
      [
        { text: '继续配置', style: 'cancel' },
        {
          text: '已备份，离开',
          style: 'destructive',
          onPress: () => {
            setSetup(null);
            setShowSecret(false);
          },
        },
      ],
    );

  usePreventRemove(busy || Boolean(setup), ({ repeat }) => {
    if (busy) return;
    Alert.alert(
      '离开配置页面？',
      '密钥和二维码可能无法再次查看。请先将密钥添加到验证器并安全备份。',
      [
        { text: '继续配置', style: 'cancel' },
        {
          text: '已备份，离开',
          style: 'destructive',
          onPress: () => {
            setSetup(null);
            repeat();
          },
        },
      ],
    );
  });

  const submit = async (action: 'create' | 'remove') => {
    if (!password || running.current || uncertain) return;
    running.current = true;
    setBusy(true);
    try {
      const current = await refetch();
      if (!active.current) return;
      if (current.error || typeof current.data !== 'boolean') {
        Alert.alert('无法确认状态', '请检查网络并刷新状态后再操作。');
        return;
      }
      if (current.data !== (action === 'remove')) {
        Alert.alert('状态已变化', '当前账号的双因素认证状态已更新，请重新确认。');
        return;
      }
      const result = await changeTwoFactor(action, password);
      if (!active.current) return;
      setPassword('');
      if (action === 'create') {
        if (!result.secret) {
          setUncertain(true);
          queryClient.setQueryData(key, true);
          Alert.alert(
            '已启用，但未收到完整配置',
            '请勿重复启用。请前往官网检查状态，并按照官网流程重新配置。',
          );
          return;
        }
        const safeUri = result.uri?.startsWith('otpauth://totp/') ? result.uri : '';
        setSetup({ secret: result.secret, uri: safeUri });
        queryClient.setQueryData(key, true);
      } else {
        queryClient.setQueryData(key, false);
        Alert.alert('已关闭', '双因素认证已关闭。');
      }
    } catch {
      if (!active.current) return;
      setPassword('');
      setUncertain(true);
      Alert.alert(
        '操作结果尚未确认',
        '请求失败或中断，服务端状态可能已改变。请先刷新状态并核对，尤其启用时可能无法再次获取密钥；必要时前往官网检查。',
      );
    } finally {
      running.current = false;
      if (active.current) {
        setPassword('');
        setPasswordFieldKey((previous) => previous + 1);
        setBusy(false);
      }
    }
  };

  const confirmSubmit = () => {
    if (typeof enabled !== 'boolean' || !password || busy || uncertain) return;
    const action = enabled ? 'remove' : 'create';
    Alert.alert(
      enabled ? '关闭双因素认证？' : '启用双因素认证？',
      enabled
        ? '关闭后账号安全性会降低。'
        : '官网生成密钥后会立即启用，不会校验动态码。请准备验证器并安全备份密钥，否则可能无法登录。',
      [
        { text: '取消', style: 'cancel' },
        {
          text: enabled ? '确认关闭' : '确认启用',
          style: enabled ? 'destructive' : 'default',
          onPress: () => void submit(action),
        },
      ],
    );
  };
  const refreshStatus = async () => {
    const result = await refetch();
    if (!active.current) return;
    if (typeof result.data === 'boolean' && !result.error) {
      setUncertain(false);
      Alert.alert(
        '状态已刷新',
        result.data
          ? '双因素认证已启用。如果此前未收到密钥，请前往官网检查并按官网流程重新配置。'
          : '双因素认证未启用。',
      );
    } else Alert.alert('刷新失败', '请检查网络后重试。');
  };
  const openAuthenticator = () => {
    if (!setup?.uri) return;
    Alert.alert('打开验证器？', '将把包含密钥的链接交给设备上的验证器 App，请确认使用可信应用。', [
      { text: '取消', style: 'cancel' },
      {
        text: '打开',
        onPress: () =>
          void Linking.openURL(setup.uri).catch(() =>
            Alert.alert('无法打开验证器', '请使用验证器扫描二维码或手动输入密钥。'),
          ),
      },
    ]);
  };
  const copySecret = () => {
    if (!setup) return;
    Alert.alert('复制密钥？', '其他应用可能读取剪贴板，请只粘贴到可信验证器并及时清除。', [
      { text: '取消', style: 'cancel' },
      {
        text: '复制',
        onPress: () =>
          void Clipboard.setStringAsync(setup.secret)
            .then(() => Alert.alert('已复制', '请妥善保护密钥，并在使用后清除剪贴板。'))
            .catch(() => Alert.alert('复制失败')),
      },
    ]);
  };
  const stateText = isLoading
    ? '正在读取…'
    : error || typeof enabled !== 'boolean'
      ? '状态读取失败'
      : enabled
        ? '已启用'
        : '未启用';
  const canSubmit =
    Boolean(password) && !busy && !uncertain && !error && typeof enabled === 'boolean';

  return (
    <SafeScreen>
      <Stack.Screen
        options={
          Platform.OS === 'ios'
            ? getIosNativeFormScreenOptions('双因素认证', colors.isDark)
            : { title: '双因素认证' }
        }
      />
      <Modal visible={Boolean(setup)} animationType="slide" onRequestClose={closeSetup}>
        <SafeScreen>
          <ScrollView contentContainerStyle={{ padding: 24, alignItems: 'center', gap: 18 }}>
            <Text style={{ color: colors.textPrimary, fontSize: 22, fontWeight: '600' }}>
              双因素认证已启用
            </Text>
            <Text style={{ color: colors.textSecondary }}>
              请立即添加到验证器并安全备份。离开后可能无法再次查看密钥。
            </Text>
            {setup?.uri ? (
              <SetupQr uri={setup.uri} />
            ) : (
              <Text style={{ color: colors.textSecondary }}>二维码不可用，请使用手动密钥。</Text>
            )}
            <Text style={{ color: colors.textSecondary }}>
              使用可信验证器扫描二维码，或手动输入密钥。
            </Text>
            <View
              style={{
                alignSelf: 'stretch',
                backgroundColor: colors.card,
                borderRadius: 12,
                padding: 16,
                gap: 12,
              }}
            >
              <Text style={{ color: colors.textPrimary }}>手动设置密钥</Text>
              <Text selectable={showSecret} style={{ color: colors.textPrimary }}>
                {showSecret ? setup?.secret : '••••••••••••••••'}
              </Text>
              <View style={{ flexDirection: 'row', gap: 24 }}>
                <Pressable onPress={() => setShowSecret(!showSecret)} accessibilityRole="button">
                  <Text style={{ color: colors.brand }}>{showSecret ? '隐藏' : '显示'}</Text>
                </Pressable>
                <Pressable onPress={copySecret} accessibilityRole="button">
                  <Text style={{ color: colors.brand }}>复制</Text>
                </Pressable>
              </View>
            </View>
            <Pressable
              accessibilityRole="button"
              disabled={!setup?.uri}
              onPress={openAuthenticator}
            >
              <Text style={{ color: colors.brand, fontSize: 16 }}>在验证器中打开</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={closeSetup}>
              <Text style={{ color: colors.brand, fontSize: 16 }}>完成</Text>
            </Pressable>
          </ScrollView>
        </SafeScreen>
      </Modal>
      {!hasWebSession ? (
        <EmptyState
          icon="person-circle-outline"
          title="尚未登录 NodeSeek"
          description="登录后管理双因素认证。"
          actionLabel="登录 NodeSeek"
          onAction={() => router.push('/web-signin')}
        />
      ) : Platform.OS === 'ios' ? (
        <Host style={{ flex: 1 }} colorScheme={colors.isDark ? 'dark' : 'light'}>
          <Form modifiers={[tint(colors.brand)]}>
            <Section
              title="账号安全"
              footer={
                <NativeText
                  modifiers={[
                    font({ textStyle: 'footnote' }),
                    foregroundStyle({ type: 'hierarchical', style: 'secondary' }),
                  ]}
                >{`当前账号：@${webSession?.username ?? ''}。开启后登录需要验证器生成的动态码。`}</NativeText>
              }
            >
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
                  {stateText}
                </NativeText>
              </HStack>
            </Section>
            {uncertain || error ? (
              <Section
                footer={
                  <NativeText
                    modifiers={[
                      font({ textStyle: 'footnote' }),
                      foregroundStyle({ type: 'hierarchical', style: 'secondary' }),
                    ]}
                  >
                    {uncertain
                      ? '上次操作结果尚未确认，请先刷新状态；如未收到启用密钥，请前往官网检查。'
                      : '无法获取状态，请检查网络后重试。'}
                  </NativeText>
                }
              >
                <Button label="刷新状态" onPress={() => void refreshStatus()} />
              </Section>
            ) : null}
            {typeof enabled === 'boolean' && !error ? (
              <Section
                footer={
                  <NativeText
                    modifiers={[
                      font({ textStyle: 'footnote' }),
                      foregroundStyle({ type: 'hierarchical', style: 'secondary' }),
                    ]}
                  >
                    启用后密钥只在成功时展示，请确保有可用验证器并做好备份。
                  </NativeText>
                }
              >
                <SecureField
                  key={passwordFieldKey}
                  placeholder="请输入账号密码"
                  onTextChange={setPassword}
                />
                <Button
                  label={busy ? '处理中…' : enabled ? '关闭双因素认证' : '启用双因素认证'}
                  role={enabled ? 'destructive' : undefined}
                  modifiers={[disabled(!canSubmit)]}
                  onPress={confirmSubmit}
                />
              </Section>
            ) : null}
          </Form>
        </Host>
      ) : (
        <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }}>
          <Text style={{ color: colors.textSecondary }}>当前账号：@{webSession?.username}</Text>
          <View style={{ backgroundColor: colors.card, padding: 16, borderRadius: 12, gap: 16 }}>
            <Text style={{ color: colors.textPrimary }}>双因素认证：{stateText}</Text>
            {uncertain || error ? (
              <Pressable onPress={() => void refreshStatus()}>
                <Text style={{ color: colors.brand }}>刷新状态</Text>
              </Pressable>
            ) : null}
            {typeof enabled === 'boolean' && !error ? (
              <>
                <TextInput
                  secureTextEntry
                  value={password}
                  onChangeText={setPassword}
                  placeholder="请输入账号密码"
                  placeholderTextColor={colors.textSecondary}
                  style={{
                    color: colors.textPrimary,
                    borderWidth: 1,
                    borderColor: colors.divider,
                    borderRadius: 8,
                    padding: 12,
                  }}
                />
                <Pressable disabled={!canSubmit} onPress={confirmSubmit}>
                  <Text style={{ color: colors.brand, opacity: canSubmit ? 1 : 0.4 }}>
                    {busy ? '处理中…' : enabled ? '关闭双因素认证' : '启用双因素认证'}
                  </Text>
                </Pressable>
              </>
            ) : null}
          </View>
          <Text style={{ color: colors.textSecondary }}>
            启用后密钥只在成功时展示，请确保有可用验证器并做好备份。
          </Text>
        </ScrollView>
      )}
    </SafeScreen>
  );
}
