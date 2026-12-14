import { useQueryClient } from '@tanstack/react-query';
import { useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { AppState } from 'react-native';
import { useIsTabFocused } from 'react-native-collapsible-tab';

import { prefetchAdjacentFeeds } from '@/api/feedPrefetch';
import { useAuth } from '@/store/AuthProvider';
import { useHomeTabs } from '@/store/HomeTabsProvider';

// 单独订阅标签焦点，切换时不让所有已挂载的列表跟着重新渲染。
export function AdjacentFeedPrefetch({ feedKey }: { feedKey: string }) {
  const client = useQueryClient();
  const { tabs } = useHomeTabs();
  const { isHydrated, isAuthenticated, accountKey, webSession } = useAuth();
  const webUsername = webSession?.username;
  const focused = useIsTabFocused(feedKey);

  useFocusEffect(
    useCallback(() => {
      if (!focused || !isHydrated) return;
      let active = true;
      const timer = setTimeout(() => {
        void prefetchAdjacentFeeds(
          client,
          tabs,
          feedKey,
          { isAuthenticated, accountKey },
          webUsername,
          () => active && AppState.currentState === 'active',
        );
      }, 500);
      return () => {
        active = false;
        clearTimeout(timer);
      };
    }, [focused, isHydrated, client, tabs, feedKey, isAuthenticated, accountKey, webUsername]),
  );
  return null;
}
