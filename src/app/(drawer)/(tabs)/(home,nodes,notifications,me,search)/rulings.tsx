import { LegendList } from '@legendapp/list/react-native';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { describeRuling, fetchRulingPage, RULING_MAX_PAGE, type RulingRecord } from '@/api/rulings';
import { EmptyState } from '@/components/EmptyState';
import { ListFooter } from '@/components/ListFooter';
import { openRichContentLink } from '@/components/rich-content/linkHandler';
import { SafeScreen } from '@/components/SafeScreen';
import { useOpenTopic } from '@/hooks/useOpenTopic';
import { usePullToRefresh } from '@/hooks/usePullToRefresh';
import { useAuth } from '@/store/AuthProvider';
import { useAppTheme } from '@/theme/ThemeProvider';
import { radius, spacing, typography } from '@/theme/tokens';

function parseInitialPage(value: string | string[] | undefined): number {
  const raw = Array.isArray(value) ? value[0] : value;
  const page = Number(raw);
  return Number.isInteger(page) && page >= 1 && page <= RULING_MAX_PAGE ? page : 1;
}

function formatTime(value: string): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return value;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function ReasonText({ text, label = '原因' }: { text: string; label?: string }) {
  const [expanded, setExpanded] = useState(false);
  const [truncated, setTruncated] = useState(false);
  const { colors } = useAppTheme();
  const parts = text.split(/(https?:\/\/[^\s<>"“”]+)/g);
  return (
    <View>
      <Text
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={[typography.metadata, styles.reason, styles.reasonMeasure]}
        onTextLayout={(event) => setTruncated(event.nativeEvent.lines.length > 2)}
      >
        {label}：{text}
      </Text>
      <Text
        style={[typography.metadata, styles.reason, { color: colors.textSecondary }]}
        numberOfLines={expanded ? undefined : 2}
      >
        {label}：
        {parts.map((part, index) =>
          /^https?:\/\//.test(part)
            ? (() => {
                const match = /^(.*?)([.,!?;:，。；！？）】]*)$/.exec(part);
                const url = match?.[1] ?? part;
                const suffix = match?.[2] ?? '';
                return (
                  <Text key={index}>
                    <Text style={{ color: colors.link }} onPress={() => openRichContentLink(url)}>
                      {url}
                    </Text>
                    {suffix}
                  </Text>
                );
              })()
            : part,
        )}
      </Text>
      {truncated ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => setExpanded((previous) => !previous)}
          hitSlop={6}
        >
          <Text style={[typography.metadata, { color: colors.link }]}>
            {expanded ? '收起' : '展开'}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function RulingRow({ item }: { item: RulingRecord }) {
  const { colors, viewMode } = useAppTheme();
  const openTopic = useOpenTopic();
  const details = useMemo(() => describeRuling(item.request), [item.request]);
  const hasPost = Number.isSafeInteger(item.post_id) && item.post_id > 0;
  const hasFloor = Number.isSafeInteger(item.floor_index) && item.floor_index > 0;
  const openMember = (username: string) => {
    if (username.trim()) router.push({ pathname: '/member/[username]', params: { username } });
  };
  return (
    <View
      style={[
        styles.row,
        viewMode === 'card' ? styles.card : styles.classic,
        { backgroundColor: colors.card, borderBottomColor: colors.divider },
      ]}
    >
      <View style={styles.top}>
        <Text
          style={[typography.body, styles.target, { color: colors.textPrimary }]}
          numberOfLines={2}
        >
          <Text
            accessibilityRole="link"
            style={[styles.link, { color: colors.link }]}
            onPress={() => openMember(item.target_member_name)}
          >
            @{item.target_member_name}
          </Text>
          {hasPost ? (
            <>
              {' '}
              的{' '}
              <Text
                accessibilityRole="link"
                style={[styles.link, { color: colors.link }]}
                onPress={() => openTopic(item.post_id, { floor: hasFloor ? item.floor_index : 0 })}
              >
                {hasFloor ? `评论 #${item.floor_index}` : '帖子'}
              </Text>
            </>
          ) : null}
        </Text>
        <Text style={[typography.metadata, { color: colors.textTertiary }]}>#{item.id}</Text>
      </View>
      {details.actions.length ? (
        <Text style={[typography.body, { color: colors.textPrimary }]}>
          {details.actions.map((action, index) => (
            <Text
              key={index}
              style={{
                color:
                  action.kind === 'negative'
                    ? colors.alert
                    : action.kind === 'positive'
                      ? colors.brand
                      : colors.textPrimary,
              }}
            >
              {index ? ' · ' : ''}
              {action.text}
            </Text>
          ))}
        </Text>
      ) : null}
      {details.reason ? <ReasonText key={item.id} text={details.reason} /> : null}
      {details.extra ? (
        <ReasonText key={`extra-${item.id}`} label="其他字段" text={details.extra} />
      ) : null}
      {!details.actions.length && !details.reason && !details.extra ? (
        <Text style={[typography.metadata, { color: colors.textTertiary }]}>无可显示的动作</Text>
      ) : null}
      <Text style={[typography.metadata, { color: colors.textTertiary }]}>
        管理员{' '}
        <Text
          accessibilityRole="link"
          style={[styles.link, { color: colors.link }]}
          onPress={() => openMember(item.admin_member_name)}
        >
          {item.admin_member_name}
        </Text>{' '}
        · {formatTime(item.created_at)}
      </Text>
    </View>
  );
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
  const { refreshControl } = usePullToRefresh({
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
        refreshControl={refreshControl}
        ListHeaderComponent={
          total !== undefined ? (
            <Text style={[typography.metadata, styles.summary, { color: colors.textSecondary }]}>
              共 {total} 条记录 · 最多查看前 100 页
            </Text>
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
    </SafeScreen>
  );
}

const styles = StyleSheet.create({
  row: { gap: 5, padding: spacing.md },
  card: { marginHorizontal: spacing.sm, marginVertical: spacing.xs, borderRadius: radius.card },
  classic: { borderBottomWidth: StyleSheet.hairlineWidth },
  top: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  target: { flex: 1 },
  link: { fontWeight: '600' },
  reason: { lineHeight: 19 },
  reasonMeasure: { position: 'absolute', width: '100%', opacity: 0 },
  summary: { paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
});
