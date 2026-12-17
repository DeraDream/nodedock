import { onlineManager, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { AppState, type AppStateStatus } from 'react-native';

import { canPrefetchFeed, queryKeys, topics, type TopicSummary } from '@/api';
import { useAuth } from '@/store/AuthProvider';
import { useModeration } from '@/store/ModerationProvider';

import { syncHotTopicsToWidget } from './syncHotTopicsWidget';

/** App 切回前台时，距上次更新超过该阈值则静默刷新今日热议（同时更新首页顶部与桌面小组件） */
const HOT_FOREGROUND_REFRESH_MS = 5 * 60 * 1000;

/**
 * 统一管理「今日热议 / 今日热帖」在应用启动及回到前台时的自动刷新：
 * 通过 React Query 的真实热榜 `trending` 查询缓存单次同步首页热议与桌面小组件（不再误拉 0 回复新帖流）。
 */
export function useHotTopicsWidgetSync(): void {
  const queryClient = useQueryClient();
  const { isHydrated } = useAuth();
  const { blockedUsers, hiddenTopics, isLoaded: moderationLoaded } = useModeration();
  const prevAppStateRef = useRef<string | null | undefined>(AppState.currentState);

  useEffect(() => {
    if (!isHydrated) {
      return;
    }

    const trendingKey = queryKeys.trending(10);

    const refreshTrendingIfStale = () => {
      if (!onlineManager.isOnline() || !canPrefetchFeed()) {
        return;
      }

      const state = queryClient.getQueryState(trendingKey);
      if (state?.fetchStatus === 'fetching') {
        return;
      }

      const isFresh =
        state?.status === 'success' && Date.now() - state.dataUpdatedAt < HOT_FOREGROUND_REFRESH_MS;
      if (isFresh) {
        return;
      }

      const query = queryClient.getQueryCache().find({ queryKey: trendingKey });
      if (query && query.getObserversCount() > 0) {
        void queryClient.refetchQueries({ queryKey: trendingKey, type: 'active' });
      } else {
        void queryClient.prefetchQuery({
          queryKey: trendingKey,
          queryFn: () => topics.trending(10),
          staleTime: HOT_FOREGROUND_REFRESH_MS,
        });
      }
    };

    // 冷启动延后 8 秒再兜底预热小组件缓存，避免与首屏列表争抢网络带宽
    const launchTimer = setTimeout(refreshTrendingIfStale, 8_000);

    const subscription = AppState.addEventListener('change', (nextState: AppStateStatus) => {
      const prevState = prevAppStateRef.current;
      prevAppStateRef.current = nextState;

      if (prevState !== 'active' && nextState === 'active') {
        refreshTrendingIfStale();
      }
    });

    return () => {
      clearTimeout(launchTimer);
      subscription.remove();
    };
  }, [isHydrated, queryClient]);

  // 屏蔽词 / 隐藏主题加载或变更时，立即将真实热榜缓存重新同步给桌面小组件
  useEffect(() => {
    if (!isHydrated || !moderationLoaded) {
      return;
    }
    const cachedTrending = queryClient.getQueryData<TopicSummary[]>(queryKeys.trending(10));
    if (cachedTrending && cachedTrending.length > 0) {
      syncHotTopicsToWidget(cachedTrending);
    }
  }, [blockedUsers, hiddenTopics, moderationLoaded, isHydrated, queryClient]);
}
