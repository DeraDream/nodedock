import type { QueryClient } from '@tanstack/react-query';
import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';

import { inspectAppStorage, type StorageBreakdown } from '@/utils/storageCache';

const EMPTY: StorageBreakdown = {
  imageCacheBytes: 0,
  otherCacheBytes: 0,
  queryCacheBytes: 0,
  queryCacheCount: 0,
  clearableBytes: 0,
};

export function useStorageStats(queryClient: QueryClient) {
  const [breakdown, setBreakdown] = useState(EMPTY);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const generation = useRef(0);
  const reloadStats = useCallback(async () => {
    const request = ++generation.current;
    setStatus('loading');
    try {
      const result = await inspectAppStorage(queryClient);
      if (generation.current !== request) return;
      if (!result) {
        setStatus('error');
        return;
      }
      setBreakdown(result);
      setStatus('ready');
    } catch {
      if (generation.current === request) setStatus('error');
    }
  }, [queryClient]);
  useFocusEffect(
    useCallback(() => {
      void reloadStats();
      return () => {
        generation.current += 1;
      };
    }, [reloadStats]),
  );
  return { breakdown, status, reloadStats };
}
