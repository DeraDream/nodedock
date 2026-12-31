import { LegendList } from '@legendapp/list/react-native';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { Stack, useLocalSearchParams } from 'expo-router';
import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { fetchRulingPage, RULING_MAX_PAGE } from '@/api/rulings';
import { EmptyState } from '@/components/EmptyState';
import { ListFooter } from '@/components/ListFooter';
import { RefreshFeedbackPill } from '@/components/RefreshFeedbackPill';
import { RulingRow } from '@/components/RulingRow';
import { SafeScreen } from '@/components/SafeScreen';
import { usePullToRefresh } from '@/hooks/usePullToRefresh';
import { useAuth } from '@/store/AuthProvider';
import { useAppTheme } from '@/theme/ThemeProvider';
import { spacing, typography } from '@/theme/tokens';

function parseInitialPage(value: string | string[] | undefined): number {
  const raw = Array.isArray(value) ? value[0] : value;
  const page = Number(raw);
  return Number.isInteger(page) && page >= 1 && page <= RULING_MAX_PAGE ? page : 1;
}

export default function RulingsScreen() {
  const { page: pageParam } = useLocalSearchParams<{ page?: string }>();
  const initialPage = parseInitialPage(pageParam);
  const { accountKey } = useAuth();
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const queryKey = ['rulings', accountKey, initialPage] as const;
  const {
    data,
    error,
    isLoading,
    isRefetching,
    hasNextPage,
    isFetchingNextPage,
    isFetchNextPageError,
    fetchNextPage,
    refetch,
  } = useInfiniteQuery({
    queryKey,
    initialPageParam: initialPage,
    queryFn: ({ pageParam }) => fetchRulingPage(pageParam),
    getNextPageParam: (last) => (last.hasMore ? last.page + 1 : undefined),
  });
  const rows = useMemo(() => {
    const seen = new Set<number>();
    return (data?.pages.flatMap((page) => page.items) ?? []).filter((item) => {
      if (seen.has(item.id)) return false;
      seen.add(item.id);
      return true;
    });
  }, [data]);
  const pullToRefresh = usePullToRefresh({
    onRefresh: () => queryClient.resetQueries({ queryKey, exact: true }),
  });
  const total = data?.pages[0]?.total;
  return (
    <SafeScreen>
      <Stack.Screen options={{ title: '管理记录' }} />
      <LegendList
        data={rows}
        keyExtractor={(item) => String(item.id)}
        estimatedItemSize={110}
        style={{ flex: 1, backgroundColor: colors.canvas }}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ paddingBottom: insets.bottom + spacing.xl }}
        refreshControl={pullToRefresh.refreshControl}
        ListHeaderComponent={
          total !== undefined ? (
            <View style={styles.summary}>
              <Text style={[typography.metadata, { color: colors.textSecondary }]}>
                共 {total} 条记录
              </Text>
              <Text style={[typography.metadata, { color: colors.textTertiary }]}>
                最多查看前 100 页
              </Text>
            </View>
          ) : null
        }
        renderItem={({ item }) => <RulingRow key={item.id} item={item} />}
        onEndReached={() => {
          if (hasNextPage && !isFetchingNextPage && !isFetchNextPageError)
            void fetchNextPage({ cancelRefetch: false });
        }}
        onEndReachedThreshold={0.5}
        ListEmptyComponent={
          isLoading || isRefetching ? (
            <EmptyState loading align="top" title="正在加载管理记录..." />
          ) : error ? (
            <EmptyState
              align="top"
              icon="cloud-offline-outline"
              title="加载失败"
              description={error instanceof Error ? error.message : '请稍后重试'}
              actionLabel="重试"
              onAction={() => void refetch()}
            />
          ) : (
            <EmptyState align="top" icon="document-text-outline" title="暂无管理记录" />
          )
        }
        ListFooterComponent={
          <ListFooter
            isLoadingMore={isFetchingNextPage}
            hasMore={Boolean(hasNextPage) && !isFetchNextPageError}
            hasItems={rows.length > 0}
            actionLabel={isFetchNextPageError ? '加载失败，点击重试' : undefined}
            onAction={() => void fetchNextPage()}
            endLabel={
              data?.pages[data.pages.length - 1]?.page === RULING_MAX_PAGE
                ? '已到接口支持的第 100 页'
                : '已加载全部记录'
            }
          />
        }
      />
      <RefreshFeedbackPill
        refreshing={pullToRefresh.refreshing}
        feedback={pullToRefresh.feedback}
        onHidden={pullToRefresh.clearFeedback}
      />
    </SafeScreen>
  );
}

const styles = StyleSheet.create({
  summary: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    columnGap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.xs,
  },
});
