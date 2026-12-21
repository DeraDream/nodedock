import { onlineManager, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Platform, type AppStateStatus } from 'react-native';

import {
  canPrefetchFeed,
  nodes,
  useAllNodes,
  useFavoriteNodes,
  NodeSeekApiError,
  queryKeys,
  type PaginatedResult,
  type TopicSummary,
} from '@/api';
import { useAuth } from '@/store/AuthProvider';
import { useHomeTabs } from '@/store/HomeTabsProvider';
import { useModeration } from '@/store/ModerationProvider';

import {
  getStaleWidgetNodesToRefresh,
  resyncNodeTopicsWidgetForModeration,
  syncNodeTopicsToWidget,
  syncNodeWidgetPickerOptions,
} from './syncNodeTopicsWidget';

const FOREGROUND_NODE_SYNC_LIMIT = 2;
const INITIAL_WIDGET_SYNC_DELAY_MS = 15_000;
const BETWEEN_NODE_PREFETCH_DELAY_MS = 1_500;
const NODE_QUERY_STALE_MS = 5 * 60 * 1000;

function isWidgetPlatform(): boolean {
  return Platform.OS === 'ios' || Platform.OS === 'android';
}

/**
 * 管理「节点主题」桌面小组件的动态节点选择项同步与前台自动刷新：
 * 1. 自动向 iOS 系统编辑菜单下发可选节点列表（收藏节点 > 首页标签 > 常用节点 > 热门节点 > 全站节点）
 * 2. 在应用冷启动与回到前台时按需静默刷新重点节点（受限于频率与在线状态，避免重复或过度请求）
 * 3. 在屏蔽规则变化时同步过滤小组件中的节点缓存
 */
export function useNodeTopicsWidgetSync(): void {
  const enabledPlatform = isWidgetPlatform();
  const queryClient = useQueryClient();
  const { isAuthenticated, isHydrated } = useAuth();
  const { tabs, isLoaded: tabsLoaded } = useHomeTabs();
  const { blockedUsers, hiddenTopics, isLoaded: moderationLoaded } = useModeration();
  const [deferredReady, setDeferredReady] = useState(false);
  const { data: allNodes } = useAllNodes(enabledPlatform && deferredReady);
  const { data: favoriteNodes } = useFavoriteNodes(enabledPlatform && deferredReady);

  useEffect(() => {
    if (!enabledPlatform || !isHydrated) return;
    const timer = setTimeout(() => {
      setDeferredReady(true);
    }, INITIAL_WIDGET_SYNC_DELAY_MS);
    return () => clearTimeout(timer);
  }, [enabledPlatform, isHydrated]);

  const prevAppStateRef = useRef<string | null | undefined>(AppState.currentState);
  const inFlightRefreshRef = useRef(false);

  const homeTabNodes = useMemo(
    () =>
      tabs
        .filter(
          (tab): tab is typeof tab & { nodeName: string } =>
            tab.type === 'node' && Boolean(tab.nodeName),
        )
        .map((tab) => ({ name: tab.nodeName, title: tab.label })),
    [tabs],
  );

  // 1. 保持系统「编辑小组件 -> 节点」动态选项与节点标题表最新
  useEffect(() => {
    if (!enabledPlatform || !isHydrated || !tabsLoaded) {
      return;
    }

    void syncNodeWidgetPickerOptions({
      favoriteNodes,
      homeTabNodes,
      allNodes,
    });
  }, [allNodes, enabledPlatform, favoriteNodes, homeTabNodes, isHydrated, tabsLoaded]);

  // 2. 启动错峰后与回到前台时静默同步重点节点（与 React Query 缓存共享，遇限流冷却立即跳过）
  useEffect(() => {
    if (!enabledPlatform || !deferredReady || !isHydrated || !tabsLoaded || !moderationLoaded) {
      return;
    }

    let active = true;
    const homeTabNodeNames = homeTabNodes.map((item) => item.name);
    const favoriteNodeNames = (favoriteNodes ?? []).map((item) => item.name);

    const refreshStaleNodes = async () => {
      if (
        !active ||
        inFlightRefreshRef.current ||
        !onlineManager.isOnline() ||
        !canPrefetchFeed()
      ) {
        return;
      }

      inFlightRefreshRef.current = true;
      try {
        const staleNodeNames = await getStaleWidgetNodesToRefresh({
          homeTabNodeNames,
          favoriteNodeNames,
          maxCount: FOREGROUND_NODE_SYNC_LIMIT,
        });

        let fetchedCount = 0;
        for (const nodeName of staleNodeNames) {
          if (!active || !onlineManager.isOnline() || !canPrefetchFeed()) {
            break;
          }

          if (fetchedCount > 0) {
            await new Promise((r) => setTimeout(r, BETWEEN_NODE_PREFETCH_DELAY_MS));
            if (!active || !canPrefetchFeed()) break;
          }

          const queryKey = queryKeys.nodeTopics(nodeName, isAuthenticated);
          const state = queryClient.getQueryState(queryKey);
          if (state?.fetchStatus === 'fetching') {
            continue;
          }

          try {
            const cached = queryClient.getQueryData<{
              pages: PaginatedResult<TopicSummary>[];
            }>(queryKey);
            const cachedItems = cached?.pages[0]?.items;
            const isQueryFresh =
              state?.status === 'success' &&
              Date.now() - state.dataUpdatedAt < NODE_QUERY_STALE_MS &&
              Boolean(cachedItems && cachedItems.length > 0);

            if (isQueryFresh && cachedItems) {
              await syncNodeTopicsToWidget(nodeName, cachedItems);
              continue;
            }

            const query = queryClient.getQueryCache().find({ queryKey });
            if (query && query.getObserversCount() > 0) {
              await queryClient.refetchQueries({ queryKey, type: 'active' });
            } else {
              await queryClient.prefetchInfiniteQuery({
                queryKey,
                queryFn: () => nodes.topics(nodeName, 1),
                initialPageParam: 1,
                getNextPageParam: () => undefined,
                staleTime: NODE_QUERY_STALE_MS,
              });
            }
            fetchedCount += 1;
          } catch (error) {
            if (
              error instanceof NodeSeekApiError &&
              (error.code === 'RATE_LIMITED' || error.code === 'NETWORK_ERROR')
            ) {
              break;
            }
          }
        }
      } finally {
        inFlightRefreshRef.current = false;
      }
    };

    void refreshStaleNodes();

    const subscription = AppState.addEventListener('change', (nextState: AppStateStatus) => {
      const prevState = prevAppStateRef.current;
      prevAppStateRef.current = nextState;

      if (prevState !== 'active' && nextState === 'active') {
        void refreshStaleNodes();
      }
    });

    return () => {
      active = false;
      subscription.remove();
    };
  }, [
    deferredReady,
    enabledPlatform,
    favoriteNodes,
    isAuthenticated,
    homeTabNodes,
    isHydrated,
    moderationLoaded,
    queryClient,
    tabsLoaded,
  ]);

  // 3. 屏蔽用户或隐藏主题规则更新时立即过滤小组件缓存
  useEffect(() => {
    if (!enabledPlatform || !isHydrated || !moderationLoaded) {
      return;
    }
    void resyncNodeTopicsWidgetForModeration();
  }, [blockedUsers, enabledPlatform, hiddenTopics, isHydrated, moderationLoaded]);
}
