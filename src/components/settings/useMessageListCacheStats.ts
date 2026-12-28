import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import {
  inspectMessageListCache,
  subscribeMessageListCache,
  type MessageListCacheStats,
} from '@/store/messageListCache';

export function useMessageListCacheStats() {
  const [stats, setStats] = useState<MessageListCacheStats | null>(null);
  const [error, setError] = useState(false);
  useFocusEffect(
    useCallback(() => {
      let active = true;
      const reload = () => {
        void inspectMessageListCache()
          .then((next) => {
            if (active) {
              setStats(next);
              setError(false);
            }
          })
          .catch(() => {
            if (active) {
              setStats(null);
              setError(true);
            }
          });
      };
      const unsubscribe = subscribeMessageListCache(reload);
      reload();
      return () => {
        active = false;
        unsubscribe();
      };
    }, []),
  );
  return { stats, error };
}
