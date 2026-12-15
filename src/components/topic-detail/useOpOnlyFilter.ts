import type { LegendListRef } from '@legendapp/list/react-native';
import * as Haptics from 'expo-haptics';
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';

import {
  isOpOnlyAutoLoadCapped,
  shouldAutoFetchOpOnly,
  type OpOnlyAutoFetchInput,
} from '@/utils/floorJump';
import { toastSuccess } from '@/utils/toast';

/** 「只看楼主」开关；切换主题时自动恢复为关闭。 */
export function useOpOnlyFilter(topicId: number, listRef: RefObject<LegendListRef | null>) {
  const [opOnly, setOpOnly] = useState(false);
  const [prevTopicId, setPrevTopicId] = useState(topicId);
  if (prevTopicId !== topicId) {
    setPrevTopicId(topicId);
    setOpOnly(false);
  }

  const toggleOpOnly = useCallback(() => {
    void Haptics.selectionAsync();
    const next = !opOnly;
    setOpOnly(next);
    toastSuccess(next ? '只看楼主' : '已显示全部回复', {
      iosIcon: next ? 'person.fill' : 'person.2.fill',
    });
    listRef.current?.scrollToOffset({ offset: 0, animated: false });
  }, [listRef, opOnly]);

  return { opOnly, toggleOpOnly };
}

interface OpOnlyAutoLoadOptions {
  topicId: number;
  opOnly: boolean;
  rowCount: number;
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  hasError: boolean;
  fetchNextPage: (options?: { cancelRefetch?: boolean }) => Promise<unknown>;
}

interface Counter {
  key: string;
  count: number;
}

/**
 * 只看楼主时，筛选结果太少会自动往后加载，但最多 OP_ONLY_MAX_AUTO_FETCHES 页；
 * 超过后停止，界面显示「加载更多」，由用户点按继续。
 * 计数按「主题 + 是否只看楼主」分组，切换时自然归零，不需要在 effect 里重置。
 */
export function useOpOnlyAutoLoad({
  topicId,
  opOnly,
  rowCount,
  hasNextPage,
  isFetchingNextPage,
  hasError,
  fetchNextPage,
}: OpOnlyAutoLoadOptions) {
  const key = `${topicId}:${opOnly}`;
  const counterRef = useRef<Counter>({ key, count: 0 });
  const [shown, setShown] = useState<Counter>({ key, count: 0 });
  const shownCount = shown.key === key ? shown.count : 0;

  const bump = useCallback(
    (currentKey: string) => {
      if (counterRef.current.key !== currentKey) counterRef.current = { key: currentKey, count: 0 };
      counterRef.current.count += 1;
      const next = counterRef.current.count;
      void fetchNextPage({ cancelRefetch: false }).finally(() =>
        setShown({ key: currentKey, count: next }),
      );
    },
    [fetchNextPage],
  );

  useEffect(() => {
    const autoFetches = counterRef.current.key === key ? counterRef.current.count : 0;
    const input: OpOnlyAutoFetchInput = {
      opOnly,
      hasNextPage,
      isFetching: isFetchingNextPage,
      hasError,
      rowCount,
      autoFetches,
    };
    if (shouldAutoFetchOpOnly(input)) bump(key);
  }, [bump, hasError, hasNextPage, isFetchingNextPage, key, opOnly, rowCount]);

  const capped = isOpOnlyAutoLoadCapped({
    opOnly,
    hasNextPage,
    isFetching: isFetchingNextPage,
    hasError,
    rowCount,
    autoFetches: shownCount,
  });

  /** 用户点「加载更多」：再加载一页，并重新给 5 页的自动额度。 */
  const loadMore = useCallback(() => {
    counterRef.current = { key, count: 0 };
    setShown({ key, count: 0 });
    void fetchNextPage({ cancelRefetch: false });
  }, [fetchNextPage, key]);

  return { capped, loadMore };
}
