import { LegendList } from '@legendapp/list/react-native';
import { router } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text } from 'react-native';

import { NodeSeekApiError } from '@/api/client';
import { useMemberFind } from '@/api/accountHooks';
import { MemberListRow } from '@/components/account/MemberListRow';
import { EmptyState } from '@/components/EmptyState';
import { useAuth } from '@/store/AuthProvider';
import { useAppTheme } from '@/theme/ThemeProvider';
import { spacing } from '@/theme/tokens';
import type { MemberListItem } from '@/utils/accountParsers';

/** 用户搜索的额外防抖：站点限制约 2 秒一次，停止输入 0.8 秒后才发请求 */
const MEMBER_SEARCH_DEBOUNCE_MS = 800;

export function MemberSearchResults({
  query,
  header,
  bottomPadding,
}: {
  query: string;
  header: React.ReactElement;
  bottomPadding: number;
}) {
  const { colors } = useAppTheme();
  const { hasWebSession } = useAuth();
  const [debounced, setDebounced] = useState(query);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(query), MEMBER_SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [query]);

  const { data = [], error, isFetching, refetch } = useMemberFind(debounced, hasWebSession);

  const openMember = useCallback((member: MemberListItem) => {
    router.push({ pathname: '/member/[username]', params: { username: member.username } });
  }, []);

  const pending = query.trim() !== debounced.trim() || isFetching;

  return (
    <LegendList
      data={data}
      keyExtractor={(item) => String(item.uid)}
      estimatedItemSize={72}
      recycleItems
      contentInsetAdjustmentBehavior="automatic"
      keyboardDismissMode="on-drag"
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ paddingBottom: bottomPadding }}
      ListHeaderComponent={header}
      renderItem={({ item }) => <MemberListRow member={item} onPress={openMember} />}
      ListEmptyComponent={
        !hasWebSession ? (
          <EmptyState
            align="top"
            icon="person-circle-outline"
            title="登录后可搜索用户"
            actionLabel="登录 NodeSeek"
            onAction={() => router.push('/web-signin')}
          />
        ) : !query.trim() ? (
          <EmptyState
            align="top"
            icon="search-outline"
            title="搜索论坛用户"
            description="输入用户名开始搜索"
          />
        ) : pending ? (
          <EmptyState loading align="top" title="正在搜索用户…" />
        ) : error ? (
          <EmptyState
            align="top"
            icon="cloud-offline-outline"
            title="搜索失败"
            description={
              error instanceof NodeSeekApiError && error.code === 'RATE_LIMITED'
                ? '搜索太频繁了，请过几秒再试'
                : error instanceof Error
                  ? error.message
                  : '请稍后重试'
            }
            actionLabel="重试"
            onAction={() => void refetch()}
          />
        ) : (
          <EmptyState
            align="top"
            icon="people-outline"
            title="未找到相关用户"
            description={`没有用户名匹配「${debounced.trim()}」的用户`}
          />
        )
      }
      ListFooterComponent={
        data.length > 0 ? (
          <Text style={[styles.footer, { color: colors.textTertiary }]}>
            共 {data.length} 位用户
          </Text>
        ) : null
      }
    />
  );
}

const styles = StyleSheet.create({
  footer: {
    textAlign: 'center',
    fontSize: 12.5,
    paddingVertical: spacing.lg,
  },
});
