import { onlineManager } from '@tanstack/react-query';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useIsTabFocused } from 'react-native-collapsible-tab';

import { topics, type TopicSummary } from '@/api';
import { canPrefetchFeed } from '@/api/client';
import { countFeedUpdates, type FeedUpdateCount } from '@/utils/feedUpdates';

/** 后台轻量检查首页第一页是否有新帖 / 新回复的间隔。 */
export const FEED_UPDATE_CHECK_INTERVAL_MS = 2 * 60 * 1000;

interface FeedUpdateState {
  /** 计数基于哪一次列表数据（dataUpdatedAt）；列表刷新后旧计数自动失效。 */
  baseline: number;
  count: FeedUpdateCount;
}

/**
 * 只在当前标签可见、App 在前台、网络在线、且没有被限流时轮询第一页，
 * 拉到的数据不写入缓存，只用来计数，点击提示后再由列表正常刷新。
 */
export function useFeedUpdateCheck(
  feedKey: string,
  firstPage: readonly TopicSummary[] | undefined,
  dataUpdatedAt: number,
  enabled: boolean,
): FeedUpdateCount | null {
  const focused = useIsTabFocused(feedKey);
  const [state, setState] = useState<FeedUpdateState | null>(null);
  const firstPageRef = useRef(firstPage);
  useEffect(() => {
    firstPageRef.current = firstPage;
  }, [firstPage]);

  useFocusEffect(
    useCallback(() => {
      if (!focused || !enabled || !dataUpdatedAt) return;
      let controller: AbortController | null = null;
      const check = async () => {
        if (AppState.currentState !== 'active') return;
        if (!onlineManager.isOnline() || !canPrefetchFeed()) return;
        const current = firstPageRef.current;
        if (!current?.length) return;
        controller?.abort();
        controller = new AbortController();
        try {
          const fresh = await topics.feed(feedKey, 1, controller.signal);
          const count = countFeedUpdates(current, fresh.items);
          setState({ baseline: dataUpdatedAt, count });
        } catch {
          // 静默失败：下一轮再试，不打扰用户
        }
      };
      const timer = setInterval(() => void check(), FEED_UPDATE_CHECK_INTERVAL_MS);
      return () => {
        clearInterval(timer);
        controller?.abort();
      };
    }, [dataUpdatedAt, enabled, feedKey, focused]),
  );

  if (!state || state.baseline !== dataUpdatedAt || state.count.total === 0) return null;
  return state.count;
}
