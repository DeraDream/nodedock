import AsyncStorage from '@react-native-async-storage/async-storage';
import { LegendList } from '@legendapp/list/react-native';
import { useQuery } from '@tanstack/react-query';
import { Stack, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  fetchMemberRulings,
  fetchMemberRulingsUpdatedAt,
  MemberRulingError,
} from '@/api/memberRulings';
import { EmptyState } from '@/components/EmptyState';
import { RulingRow } from '@/components/RulingRow';
import { SafeScreen } from '@/components/SafeScreen';
import { useAppTheme } from '@/theme/ThemeProvider';
import { spacing, typography } from '@/theme/tokens';

const CONSENT_KEY = 'member-rulings-third-party-consent-v1';
const CACHE_MS = 10 * 60 * 1000;
const DESCRIPTION =
  '数据由第三方服务收集，约每 6 小时更新一次，可能存在延迟或遗漏。查询会向第三方发送被查询的用户名和网络请求信息，不发送 NodeSeek Cookie 或登录凭证。用户改名可能影响查询结果，请以官网记录为准。';

export default function MemberRulingsScreen() {
  const { username: rawUsername } = useLocalSearchParams<{ username?: string }>();
  const username = typeof rawUsername === 'string' ? rawUsername.trim() : '';
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();
  const [consent, setConsent] = useState<boolean | null>(null);
  const lastRetry = useRef(0);
  useEffect(() => {
    let active = true;
    void AsyncStorage.getItem(CONSENT_KEY)
      .then((value) => {
        if (active) setConsent(value === '1');
      })
      .catch(() => {
        if (active) setConsent(false);
      });
    return () => {
      active = false;
    };
  }, []);
  const results = useQuery({
    queryKey: ['member-rulings', username],
    queryFn: ({ signal }) => fetchMemberRulings(username, signal),
    enabled: consent === true && Boolean(username),
    staleTime: CACHE_MS,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const health = useQuery({
    queryKey: ['member-rulings-health'],
    queryFn: ({ signal }) => fetchMemberRulingsUpdatedAt(signal),
    enabled: consent === true && Boolean(username),
    staleTime: CACHE_MS,
    retry: false,
    refetchOnWindowFocus: false,
  });
  useEffect(() => {
    if (results.error instanceof MemberRulingError && results.error.retryAfter) {
      lastRetry.current = Date.now();
    }
  }, [results.error]);
  const accept = () => {
    setConsent(true);
    void AsyncStorage.setItem(CONSENT_KEY, '1').catch(() => {});
  };
  const retry = () => {
    const delay =
      results.error instanceof MemberRulingError
        ? Math.max(15, results.error.retryAfter ?? 0) * 1000
        : 15000;
    if (Date.now() - lastRetry.current < delay) {
      Alert.alert(
        '请稍后再试',
        `请等待约 ${Math.ceil((delay - (Date.now() - lastRetry.current)) / 1000)} 秒。`,
      );
      return;
    }
    lastRetry.current = Date.now();
    void results.refetch();
    if (health.isError) void health.refetch();
  };
  const updated = health.data ? new Date(health.data).toLocaleString() : '暂不可用';
  return (
    <SafeScreen>
      <Stack.Screen options={{ title: '管理记录' }} />
      {consent === false ? (
        <EmptyState
          icon="information-circle-outline"
          title="第三方管理记录查询"
          description={DESCRIPTION}
          actionLabel="同意并查询"
          onAction={accept}
        />
      ) : consent === null ? (
        <EmptyState loading title="正在加载..." />
      ) : !username ? (
        <EmptyState title="用户名无效" />
      ) : (
        <LegendList
          data={results.data ?? []}
          keyExtractor={(entry) => String(entry.item.id)}
          estimatedItemSize={120}
          style={{ flex: 1, backgroundColor: colors.canvas }}
          contentContainerStyle={{ paddingBottom: insets.bottom + spacing.xl }}
          ListHeaderComponent={
            <View style={styles.header}>
              <Text style={[typography.body, styles.title, { color: colors.textPrimary }]}>
                @{username} 的管理记录
              </Text>
              <View style={styles.meta}>
                <Text style={[typography.metadata, { color: colors.textSecondary, flexShrink: 1 }]}>
                  第三方收录 · 数据更新至 {updated}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="了解管理记录数据来源"
                  hitSlop={8}
                  onPress={() => Alert.alert('数据说明', DESCRIPTION)}
                >
                  <Text style={[typography.metadata, { color: colors.link }]}>数据说明</Text>
                </Pressable>
              </View>
              {results.data ? (
                <Text style={[typography.metadata, { color: colors.textTertiary }]}>
                  共 {results.data.length} 条记录
                </Text>
              ) : null}
            </View>
          }
          renderItem={({ item }) => <RulingRow item={item.item} suppliedDetails={item.details} />}
          ListEmptyComponent={
            results.isLoading ? (
              <EmptyState loading align="top" title="正在查询管理记录..." />
            ) : results.isError ? (
              <EmptyState
                align="top"
                icon="cloud-offline-outline"
                title="查询失败"
                description={results.error instanceof Error ? results.error.message : '请稍后重试'}
                actionLabel="重试"
                onAction={retry}
              />
            ) : (
              <EmptyState
                align="top"
                icon="document-text-outline"
                title="当前收录数据中未找到记录"
                description="第三方数据可能存在延迟或遗漏，并不代表该用户没有管理记录。"
              />
            )
          }
        />
      )}
    </SafeScreen>
  );
}

const styles = StyleSheet.create({
  header: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.xs,
    gap: spacing.xs,
  },
  title: { fontWeight: '600' },
  meta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
});
