import type { QueryClient } from '@tanstack/react-query';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { invalidatePostPageCache } from '@/api/web';
import { prepareFreshTopicEntry } from '@/components/topic-detail/freshTopicEntry';

export function useFreshTopicEntry(
  client: QueryClient,
  topicId: number,
  accountKey: string,
  isAuthenticated: boolean,
  isHydrated: boolean,
) {
  const [readyKey, setReadyKey] = useState<string | null>(null);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const key = `${accountKey}:${isAuthenticated}:${topicId}:${attempt}`;
  const [revision, setRevision] = useState(0);
  useFocusEffect(
    useCallback(() => {
      if (!isHydrated || topicId <= 0) return;
      let active = true;
      setReadyKey(null);
      setErrorKey(null);
      void prepareFreshTopicEntry(client, topicId, invalidatePostPageCache, () => active)
        .then((prepared) => {
          if (active && prepared) {
            setRevision((value) => value + 1);
            setReadyKey(key);
          }
        })
        .catch(() => {
          if (active) setErrorKey(key);
        });
      return () => {
        active = false;
        setReadyKey(null);
      };
    }, [client, isHydrated, key, topicId]),
  );
  const retry = useCallback(() => setAttempt((value) => value + 1), []);
  return { ready: isHydrated && readyKey === key, error: errorKey === key, retry, revision };
}
