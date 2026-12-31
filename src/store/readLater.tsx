import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import type { TopicSummary } from '@/api/types';
import { useAuth } from '@/store/AuthProvider';
import { getScopedPrefItem, setScopedPrefItem, STORAGE_KEYS } from '@/store/storage';
import { fillSavedTopicMember } from '@/utils/savedTopicMember';

/** 稍后阅读：只存在本机，按账号分开保存。 */
export const MAX_READ_LATER_ITEMS = 300;

export interface ReadLaterItem extends TopicSummary {
  addedAt: number;
}

function toReadLaterItem(topic: TopicSummary, addedAt: number): ReadLaterItem {
  return {
    id: topic.id,
    title: topic.title,
    url: topic.url,
    replies: Number.isFinite(topic.replies) ? topic.replies : 0,
    created: Number.isFinite(topic.created) ? topic.created : 0,
    lastTouched: topic.lastTouched,
    lastReplyBy: topic.lastReplyBy,
    isLocked: topic.isLocked,
    requiredReadingLevel: topic.requiredReadingLevel,
    member: topic.member
      ? {
          id: topic.member.id,
          username: topic.member.username,
          avatar: topic.member.avatar,
          isPro: topic.member.isPro,
        }
      : undefined,
    node: topic.node
      ? { name: topic.node.name, title: topic.node.title, avatar: topic.node.avatar }
      : undefined,
    addedAt,
  };
}

export function sanitizeReadLater(raw: unknown): ReadLaterItem[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<number>();
  const out: ReadLaterItem[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const item = entry as Partial<ReadLaterItem>;
    const id = typeof item.id === 'number' && Number.isSafeInteger(item.id) ? item.id : 0;
    const title = typeof item.title === 'string' ? item.title.trim() : '';
    if (id <= 0 || !title || seen.has(id)) continue;
    seen.add(id);
    out.push(
      toReadLaterItem(
        {
          ...(item as TopicSummary),
          id,
          title,
          replies: typeof item.replies === 'number' ? item.replies : 0,
          created: typeof item.created === 'number' ? item.created : 0,
          member: item.member && typeof item.member.username === 'string' ? item.member : undefined,
          node: item.node && typeof item.node.name === 'string' ? item.node : undefined,
        },
        typeof item.addedAt === 'number' ? item.addedAt : 0,
      ),
    );
    if (out.length >= MAX_READ_LATER_ITEMS) break;
  }
  return out;
}

/** 加入（已存在则移到最前）。返回新数组。 */
export function addReadLater(
  list: readonly ReadLaterItem[],
  topic: TopicSummary,
  now: number,
  max = MAX_READ_LATER_ITEMS,
): ReadLaterItem[] {
  const existing = list.find((item) => item.id === topic.id);
  const item = toReadLaterItem(topic, now);
  const rest = list.filter((entry) => entry.id !== topic.id);
  return [existing ? fillSavedTopicMember(item, existing) : item, ...rest].slice(0, max);
}

export function removeReadLater(list: readonly ReadLaterItem[], topicId: number): ReadLaterItem[] {
  return list.filter((item) => item.id !== topicId);
}

interface ReadLaterContextValue {
  items: ReadLaterItem[];
  isLoaded: boolean;
  isInReadLater: (topicId: number) => boolean;
  add: (topic: TopicSummary) => void;
  enrichTopicMember: (topic: TopicSummary) => void;
  remove: (topicId: number) => void;
  /** 已在列表则移除，否则加入；返回操作后是否在列表中。 */
  toggle: (topic: TopicSummary) => boolean;
  clear: () => void;
}

const ReadLaterContext = createContext<ReadLaterContextValue>({
  items: [],
  isLoaded: false,
  isInReadLater: () => false,
  add: () => {},
  enrichTopicMember: () => {},
  remove: () => {},
  toggle: () => false,
  clear: () => {},
});

export function ReadLaterProvider({ children }: { children: React.ReactNode }) {
  const { accountKey } = useAuth();
  const [state, setState] = useState<{ accountKey: string; items: ReadLaterItem[] } | null>(null);
  const items = useMemo(
    () => (state?.accountKey === accountKey ? state.items : []),
    [state, accountKey],
  );
  const isLoaded = state?.accountKey === accountKey;

  useEffect(() => {
    let active = true;
    (async () => {
      let next: ReadLaterItem[] = [];
      try {
        const raw = await getScopedPrefItem(STORAGE_KEYS.READ_LATER, accountKey);
        next = raw ? sanitizeReadLater(JSON.parse(raw)) : [];
      } catch {
        next = [];
      }
      if (active) setState({ accountKey, items: next });
    })();
    return () => {
      active = false;
    };
  }, [accountKey]);

  const commit = useCallback(
    (next: ReadLaterItem[]) => {
      setState({ accountKey, items: next });
      void setScopedPrefItem(STORAGE_KEYS.READ_LATER, accountKey, JSON.stringify(next));
    },
    [accountKey],
  );

  const idSet = useMemo(() => new Set(items.map((item) => item.id)), [items]);
  const isInReadLater = useCallback((topicId: number) => idSet.has(topicId), [idSet]);
  const add = useCallback(
    (topic: TopicSummary) => commit(addReadLater(items, topic, Date.now())),
    [items, commit],
  );
  const enrichTopicMember = useCallback(
    (topic: TopicSummary) => {
      setState((previous) => {
        if (!previous || previous.accountKey !== accountKey) return previous;
        const next = previous.items.map((item) => fillSavedTopicMember(item, topic));
        if (next.every((item, index) => item === previous.items[index])) return previous;
        void setScopedPrefItem(STORAGE_KEYS.READ_LATER, accountKey, JSON.stringify(next));
        return { accountKey, items: next };
      });
    },
    [accountKey],
  );
  const remove = useCallback(
    (topicId: number) => {
      if (!idSet.has(topicId)) return;
      commit(removeReadLater(items, topicId));
    },
    [items, idSet, commit],
  );
  const toggle = useCallback(
    (topic: TopicSummary) => {
      if (idSet.has(topic.id)) {
        commit(removeReadLater(items, topic.id));
        return false;
      }
      commit(addReadLater(items, topic, Date.now()));
      return true;
    },
    [items, idSet, commit],
  );
  const clear = useCallback(() => commit([]), [commit]);

  const value = useMemo(
    () => ({ items, isLoaded, isInReadLater, add, enrichTopicMember, remove, toggle, clear }),
    [items, isLoaded, isInReadLater, add, enrichTopicMember, remove, toggle, clear],
  );

  return <ReadLaterContext.Provider value={value}>{children}</ReadLaterContext.Provider>;
}

export function useReadLater() {
  return useContext(ReadLaterContext);
}
