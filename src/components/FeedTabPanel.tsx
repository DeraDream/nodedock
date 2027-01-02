import { useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { router, useIsFocused } from 'expo-router';
import type { LegendListRef } from '@legendapp/list/react-native';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, StyleSheet } from 'react-native';
import { useCurrentTabScrollY, useIsTabFocused } from 'react-native-collapsible-tab';
import { TabLegendList } from 'react-native-collapsible-tab/legend-list';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTopicsFeed, queryKeys, type TopicSummary } from '@/api';
import { AdjacentFeedPrefetch } from '@/components/AdjacentFeedPrefetch';
import { EmptyState } from '@/components/EmptyState';
import { renderFeedScrollView } from '@/components/FeedScrollView';
import { FeedUpdatesBanner } from '@/components/FeedUpdatesBanner';
import { useHomeListActionController } from '@/components/HomeListActionProvider';
import { ListFooter } from '@/components/ListFooter';
import { ListErrorBanner } from '@/components/ListErrorBanner';
import { SwipeableTopicCard } from '@/components/SwipeableTopicCard';
import { TopicListSkeleton } from '@/components/TopicListSkeleton';
import { useFeedUpdateCheck } from '@/hooks/useFeedUpdateCheck';
import { useFillEmptyFilteredList } from '@/hooks/useFillEmptyFilteredList';
import { useOpenTopic } from '@/hooks/useOpenTopic';
import { usePullToRefresh } from '@/hooks/usePullToRefresh';
import { useDevicePrefs } from '@/store/devicePrefs';
import { useAuth } from '@/store/AuthProvider';
import type { NodeSortMode } from '@/store/nodeSortPrefs';
import { useModeration } from '@/store/ModerationProvider';
import { filterTopicList } from '@/utils/topicListFilter';
import { isChallengeRequiredError, openChallengeVerificationPage } from '@/utils/challengeRecovery';
import { useAppTheme } from '@/theme/ThemeProvider';
import { spacing } from '@/theme/tokens';
import { subscribeHomeTabRetap } from '@/utils/homeTabRetapBus';
import { performHomeListAction } from '@/utils/homeListAction';
import { countFeedUpdates } from '@/utils/feedUpdates';
import { ensureTabBarScrollViewBound } from '@/utils/tabBarScrollSync';
import { toastInfo, toastSuccess } from '@/utils/toast';
import { shouldRecoverRefreshOverscroll } from '@/utils/refreshRecovery';

/** 非热门 Tab 下拉刷新时，联动刷新顶部「今日热议」的最小冷却间隔，避免连续下拉触发限流 */
const HOT_PULL_REFRESH_COOLDOWN_MS = 30 * 1000;
const FEED_REFRESH_UI_TIMEOUT_MS = 18_000;

interface FeedTabPanelProps {
  feedKey: string;
  selectedTopicId?: number | null;
  onSelectTopic?: (topic: TopicSummary) => void;
}

export function FeedTabPanel({
  feedKey,
  selectedTopicId = null,
  onSelectTopic,
}: FeedTabPanelProps) {
  const { colors, viewMode } = useAppTheme();
  const { isUserBlocked, isTopicHidden, isTitleBlocked } = useModeration();
  const { showPinnedTopics, autoMinimizeTabBar } = useDevicePrefs();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const { isAuthenticated } = useAuth();
  const isTabFocused = useIsTabFocused(feedKey);
  const isScreenFocused = useIsFocused();
  const currentTabScrollY = useCurrentTabScrollY();

  const listRef = useRef<LegendListRef>(null);
  const {
    data,
    dataUpdatedAt,
    isLoading,
    isFetching,
    isRefetching,
    isFetchingNextPage,
    isFetchNextPageError,
    hasNextPage,
    error,
    refetch,
    fetchNextPage,
  } = useTopicsFeed(feedKey);

  const ready = Boolean(data) && !error && !isFetching;

  const visibleTopics = useCallback(
    (feed: typeof data) =>
      filterTopicList(feed?.pages.flatMap((page) => page.items) ?? [], {
        isTopicHidden,
        isUserBlocked,
        isTitleBlocked,
        showPinnedTopics,
      }),
    [isTopicHidden, isUserBlocked, isTitleBlocked, showPinnedTopics],
  );
  const topics = useMemo(() => visibleTopics(data), [data, visibleTopics]);
  const updatedCount = useRef(0);
  const refreshSequence = useRef(0);
  const isDraggingRef = useRef(false);
  const pendingBounceRecovery = useRef(false);
  const [refreshTimedOut, setRefreshTimedOut] = useState(false);

  const handleRefresh = useCallback(async () => {
    // Keep the active query's sort preset; today's trending list is not part of the count.
    const sequence = ++refreshSequence.current;
    setRefreshTimedOut(false);
    const feedRequest = refetch();

    const trendingKey = queryKeys.trending(10);
    const trendingState = queryClient.getQueryState(trendingKey);
    const isFetching = trendingState?.fetchStatus === 'fetching';
    const isCoolingDown =
      trendingState?.status === 'success' &&
      Date.now() - trendingState.dataUpdatedAt < HOT_PULL_REFRESH_COOLDOWN_MS;

    if (!isFetching && !isCoolingDown) {
      // A slow hot-topics request must not hold the feed's refresh control open.
      void queryClient.refetchQueries({ queryKey: trendingKey, type: 'active' }).catch(() => {});
    }
    const [feedResult] = await Promise.allSettled([feedRequest]);
    if (
      sequence === refreshSequence.current &&
      feedResult.status === 'fulfilled' &&
      feedResult.value.isSuccess
    ) {
      setRefreshTimedOut(false);
      updatedCount.current = countFeedUpdates(topics, visibleTopics(feedResult.value.data)).total;
    }
    return feedResult;
  }, [queryClient, refetch, topics, visibleTopics]);

  const {
    refreshControl,
    refreshing,
    feedback,
    clearFeedback,
    onRefresh: refreshCurrentList,
  } = usePullToRefresh({
    onRefresh: handleRefresh,
    // Button refresh must expose the actual native pull-to-refresh animation too.
    hideIosNativeSpinner: false,
    maxDurationMs: FEED_REFRESH_UI_TIMEOUT_MS,
    onTimeout: () => {
      setRefreshTimedOut(true);
    },
  });

  useEffect(() => {
    if (!isTabFocused || !isScreenFocused) isDraggingRef.current = false;
    if (refreshing) {
      pendingBounceRecovery.current = true;
      return;
    }
    if (!pendingBounceRecovery.current || !isTabFocused || !isScreenFocused) return;
    const repair = () => {
      if (!pendingBounceRecovery.current) return;
      if (
        shouldRecoverRefreshOverscroll({
          platform: Platform.OS,
          isFocused: isTabFocused && isScreenFocused,
          isDragging: isDraggingRef.current,
          offset: currentTabScrollY.value,
        })
      ) {
        listRef.current?.scrollToOffset({ offset: 0, animated: false });
      }
    };
    // Let UIKit finish its normal rebound first. Recheck once if its refresh inset lingers.
    const first = setTimeout(repair, 650);
    const last = setTimeout(() => {
      repair();
      pendingBounceRecovery.current = false;
    }, 1400);
    return () => {
      clearTimeout(first);
      clearTimeout(last);
    };
  }, [currentTabScrollY, isScreenFocused, isTabFocused, refreshing]);

  useEffect(() => {
    if (!feedback) return;
    if (isTabFocused && isScreenFocused) {
      const count = updatedCount.current;
      if (count > 0) {
        toastSuccess(`更新了 ${count} 条`, { iosIcon: 'arrow.clockwise' });
      } else {
        toastInfo('已是最新', undefined, 2.0, 'checkmark');
      }
    }
    // Consume once, including when the user switched feeds while this request was running.
    clearFeedback(feedback.id);
  }, [feedback, isTabFocused, isScreenFocused, clearFeedback]);

  const loadedCount = data?.pages.reduce((sum, p) => sum + p.items.length, 0) ?? 0;
  const emptyFill = useFillEmptyFilteredList(
    {
      visibleCount: topics.length,
      loadedCount,
      pageCount: data?.pages.length ?? 0,
      hasNextPage: Boolean(hasNextPage),
      isFetching: isFetchingNextPage || isRefetching || isLoading,
      hasError: Boolean(error),
    },
    () => fetchNextPage({ cancelRefetch: false }),
  );
  const fillingEmptyList =
    topics.length === 0 &&
    loadedCount > 0 &&
    Boolean(hasNextPage) &&
    !isRefetching &&
    !error &&
    !emptyFill.capped;

  const feedUpdates = useFeedUpdateCheck(
    feedKey,
    data?.pages[0]?.items,
    dataUpdatedAt,
    ready && !onSelectTopic,
  );

  const handleShowFeedUpdates = useCallback(() => {
    listRef.current?.scrollToOffset({ offset: 0, animated: false });
    refreshCurrentList();
  }, [refreshCurrentList]);

  const hasTopics = topics.length > 0;
  useEffect(() => {
    if (!isTabFocused || !hasTopics || !autoMinimizeTabBar) return;
    ensureTabBarScrollViewBound();
  }, [autoMinimizeTabBar, hasTopics, isTabFocused]);

  const handleHomeListAction = useCallback(() => {
    if (!isTabFocused) return;
    performHomeListAction(currentTabScrollY.value, {
      scrollToTop: (animated) => {
        if (animated) void Haptics.selectionAsync();
        listRef.current?.scrollToOffset({ offset: 0, animated });
      },
      refresh: refreshCurrentList,
    });
  }, [currentTabScrollY, isTabFocused, refreshCurrentList]);

  useEffect(() => {
    if (!isTabFocused) return;
    return subscribeHomeTabRetap(handleHomeListAction);
  }, [handleHomeListAction, isTabFocused]);

  const handleSortChange = useCallback(
    (next: NodeSortMode) => {
      // Mark the target cache stale before switching observers: cached items stay visible
      // while the new ordering is refreshed in the background.
      void queryClient.invalidateQueries({
        queryKey: queryKeys.feed(feedKey, isAuthenticated, next),
        exact: true,
        refetchType: 'none',
      });
      listRef.current?.scrollToOffset({ offset: 0, animated: false });
    },
    [feedKey, isAuthenticated, queryClient],
  );

  useHomeListActionController({
    enabled: isTabFocused,
    scrollY: currentTabScrollY,
    refreshing: refreshing || isLoading,
    onPress: handleHomeListAction,
    nodeName: feedKey.startsWith('node:') ? feedKey.slice(5) : undefined,
    onSortChange: handleSortChange,
  });

  const handleOpenTopic = useOpenTopic(onSelectTopic);

  const handleOpenNode = (nodeName: string) => {
    router.push({ pathname: '/node/[name]', params: { name: nodeName } });
  };

  const handleOpenMember = (username: string, uid?: number) => {
    router.push({
      pathname: '/member/[username]',
      params: { username, ...(uid ? { uid: String(uid) } : {}) },
    });
  };

  const list = (
    <TabLegendList
      ref={listRef}
      renderScrollComponent={renderFeedScrollView}
      data={topics}
      extraData={`${selectedTopicId}:${isTabFocused}`}
      keyExtractor={(item) => String(item.id)}
      recycleItems
      estimatedItemSize={viewMode === 'card' ? 116 : 84}
      style={{ backgroundColor: colors.canvas }}
      contentContainerStyle={[
        viewMode === 'card' ? styles.cardListContent : styles.classicListContent,
        { paddingBottom: insets.bottom + spacing.lg },
      ]}
      refreshControl={refreshControl}
      ListHeaderComponent={
        (refreshTimedOut || (error && !isFetchNextPageError)) && topics.length > 0 ? (
          <ListErrorBanner
            error={error}
            timedOut={refreshTimedOut && !error}
            onRetry={refreshCurrentList}
          />
        ) : null
      }
      onScrollBeginDrag={() => {
        isDraggingRef.current = true;
        if (!refreshing) pendingBounceRecovery.current = false;
        if (autoMinimizeTabBar) {
          ensureTabBarScrollViewBound();
        }
      }}
      onScrollEndDrag={() => {
        isDraggingRef.current = false;
      }}
      renderItem={({ item }) => (
        <SwipeableTopicCard
          topic={item}
          fetchMemberMeta={isTabFocused}
          selected={selectedTopicId === item.id}
          onPress={handleOpenTopic}
          onPressNode={handleOpenNode}
          onPressMember={handleOpenMember}
        />
      )}
      onEndReached={() => {
        if (hasNextPage && !isFetchingNextPage && !isRefetching && !error) {
          void fetchNextPage({ cancelRefetch: false });
        }
      }}
      onEndReachedThreshold={1.2}
      ListEmptyComponent={
        isLoading ||
        isRefetching ||
        fillingEmptyList ||
        (topics.length === 0 && isFetchingNextPage) ? (
          <TopicListSkeleton count={6} />
        ) : error ? (
          <EmptyState
            icon="cloud-offline-outline"
            title="加载失败"
            description={error instanceof Error ? error.message : '请检查网络后重试'}
            actionLabel={isChallengeRequiredError(error) ? '打开网页完成验证' : '重新加载'}
            onAction={
              isChallengeRequiredError(error)
                ? () => openChallengeVerificationPage('/')
                : () => void refetch()
            }
            secondaryActionLabel={isChallengeRequiredError(error) ? '重试' : undefined}
            onSecondaryAction={isChallengeRequiredError(error) ? () => void refetch() : undefined}
          />
        ) : emptyFill.capped ? (
          <EmptyState
            icon="funnel-outline"
            title="已过滤掉较多内容"
            description="最近几页的主题都被置顶设置或屏蔽规则过滤了"
            actionLabel="继续加载"
            onAction={emptyFill.resume}
          />
        ) : (
          <EmptyState icon="newspaper-outline" title="暂无主题" description="稍后下拉刷新试试" />
        )
      }
      ListFooterComponent={
        <ListFooter
          isLoadingMore={isFetchingNextPage}
          hasMore={Boolean(error) || Boolean(hasNextPage)}
          hasItems={topics.length > 0}
          actionLabel={isFetchNextPageError ? '加载失败，点击重试' : undefined}
          onAction={
            isFetchNextPageError ? () => void fetchNextPage({ cancelRefetch: false }) : undefined
          }
        />
      }
    />
  );

  return (
    <>
      {list}
      {feedUpdates ? (
        <FeedUpdatesBanner count={feedUpdates} onPress={handleShowFeedUpdates} />
      ) : null}
      {ready && <AdjacentFeedPrefetch feedKey={feedKey} />}
    </>
  );
}

const styles = StyleSheet.create({
  cardListContent: {
    paddingVertical: spacing.sm,
  },
  classicListContent: {
    paddingBottom: spacing.lg,
  },
  footerLoading: {
    paddingVertical: spacing.lg,
    alignItems: 'center',
  },
});
