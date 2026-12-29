import type { QueryClient } from '@tanstack/react-query';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';

import { invalidatePostPageCache } from '@/api/web';
import { hasActiveReplyEditorSession } from '@/store/replyEditorSession';
import {
  canShowCachedTopic,
  getTopicEntryRefreshBaseline,
  prepareFreshTopicEntry,
  type TopicEntryRefreshBaseline,
} from '@/components/topic-detail/freshTopicEntry';

let badgeRefreshSequence = 0;

export function useFreshTopicEntry(
  client: QueryClient,
  topicId: number,
  accountKey: string,
  isAuthenticated: boolean,
  isHydrated: boolean,
  anchorPage: number,
) {
  const [readyKey, setReadyKey] = useState<string | null>(null);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const scope = `${accountKey}:${isAuthenticated}`;
  const key = `${scope}:${topicId}:${attempt}`;
  const canShowCached = isHydrated && canShowCachedTopic(client, topicId, scope);
  const [revision, setRevision] = useState(0);
  const [badgeRefreshScope, setBadgeRefreshScope] = useState<string | undefined>();
  const [baseline, setBaseline] = useState<TopicEntryRefreshBaseline | null>(null);
  const suspendedKeyRef = useRef<string | null>(null);
  const readyKeyRef = useRef(readyKey);
  useEffect(() => {
    readyKeyRef.current = readyKey;
  }, [readyKey]);
  const anchorPageRef = useRef(anchorPage);
  useEffect(() => {
    anchorPageRef.current = anchorPage;
  }, [anchorPage]);
  useFocusEffect(
    useCallback(() => {
      if (!isHydrated || topicId <= 0) return;
      if (suspendedKeyRef.current === key) {
        suspendedKeyRef.current = null;
        return () => {
          if (hasActiveReplyEditorSession() && readyKeyRef.current === key)
            suspendedKeyRef.current = key;
          else setReadyKey(null);
        };
      }
      suspendedKeyRef.current = null;
      let active = true;
      setBadgeRefreshScope(`topic-entry:${++badgeRefreshSequence}`);
      setReadyKey(null);
      setErrorKey(null);
      void prepareFreshTopicEntry(client, topicId, scope, invalidatePostPageCache, () => active)
        .then((prepared) => {
          if (active && prepared) {
            setBaseline(
              getTopicEntryRefreshBaseline(
                client,
                topicId,
                anchorPageRef.current,
                scope,
                isAuthenticated,
              ),
            );
            setRevision((value) => value + 1);
            setReadyKey(key);
          }
        })
        .catch(() => {
          if (active) setErrorKey(key);
        });
      return () => {
        active = false;
        if (hasActiveReplyEditorSession() && readyKeyRef.current === key)
          suspendedKeyRef.current = key;
        else setReadyKey(null);
      };
    }, [client, isAuthenticated, isHydrated, key, scope, topicId]),
  );
  const retry = useCallback(() => setAttempt((value) => value + 1), []);
  return {
    ready: isHydrated && readyKey === key,
    canShowCached,
    error: errorKey === key,
    retry,
    revision,
    badgeRefreshScope,
    baseline,
    scope,
  };
}
