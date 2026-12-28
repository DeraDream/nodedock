import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';

import type { NotificationItem } from '@/api/types';
import { MESSAGE_LIST_CACHE_PREFIX } from '@/store/messageListCacheKeys';

interface CachedConversation {
  uid: number;
  name: string;
  avatar?: string;
  messageId: number;
  preview: string;
  created: number;
  isSentByMe: boolean;
}

export interface MessageListCacheStats {
  accounts: number;
  /** UTF-16 estimate; storage engine overhead is not included. */
  bytes: number;
}

const cache = new Map<string, CachedConversation[]>();
const listeners = new Set<() => void>();
let queue: Promise<void> = Promise.resolve();

function serialize<T>(operation: () => Promise<T>): Promise<T> {
  const result = queue.then(operation);
  queue = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
}

function notify() {
  for (const listener of listeners) listener();
}

export function subscribeMessageListCache(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function isValidScope(scope: string): boolean {
  return scope.startsWith('user:') && scope.length > 5;
}

function keyFor(scope: string): string {
  return `${MESSAGE_LIST_CACHE_PREFIX}${encodeURIComponent(scope)}`;
}

function parseArchive(raw: string | null): CachedConversation[] {
  if (!raw) return [];
  const root: unknown = JSON.parse(raw);
  if (
    !root ||
    typeof root !== 'object' ||
    !Array.isArray((root as { conversations?: unknown }).conversations)
  ) {
    throw new Error('私信列表缓存格式异常');
  }
  const result: CachedConversation[] = [];
  const seen = new Set<number>();
  for (const value of (root as { conversations: unknown[] }).conversations) {
    if (!value || typeof value !== 'object') continue;
    const c = value as Partial<CachedConversation>;
    if (
      !Number.isSafeInteger(c.uid) ||
      (c.uid ?? 0) <= 0 ||
      seen.has(c.uid!) ||
      typeof c.name !== 'string' ||
      !c.name.trim() ||
      !Number.isSafeInteger(c.messageId) ||
      (c.messageId ?? 0) <= 0 ||
      !Number.isSafeInteger((c.messageId ?? 0) + 200_000_000) ||
      typeof c.created !== 'number' ||
      !Number.isFinite(c.created)
    )
      continue;
    seen.add(c.uid!);
    result.push({
      uid: c.uid!,
      name: c.name.slice(0, 256),
      ...(typeof c.avatar === 'string' && c.avatar ? { avatar: c.avatar.slice(0, 2048) } : {}),
      messageId: c.messageId!,
      preview: typeof c.preview === 'string' ? c.preview.slice(0, 2048) : '',
      created: c.created,
      isSentByMe: c.isSentByMe === true,
    });
  }
  return result;
}

function fromServer(item: NotificationItem): CachedConversation | null {
  if (item.tab !== 'message' || !Number.isSafeInteger(item.actorUid) || (item.actorUid ?? 0) <= 0)
    return null;
  const match = /^message:(\d+)$/.exec(item.once ?? '');
  const messageId = match ? Number(match[1]) : 0;
  if (
    !Number.isSafeInteger(messageId) ||
    !Number.isSafeInteger(messageId + 200_000_000) ||
    messageId <= 0 ||
    !item.actorUsername.trim()
  )
    return null;
  return {
    uid: item.actorUid!,
    name: item.actorUsername.slice(0, 256),
    ...(item.actorAvatar ? { avatar: item.actorAvatar.slice(0, 2048) } : {}),
    messageId,
    preview: (item.payload ?? '').slice(0, 2048),
    created: Number.isFinite(item.created) ? item.created : 0,
    isSentByMe: item.isSentByMe === true,
  };
}

function toNotification(item: CachedConversation): NotificationItem {
  return {
    id: 200_000_000 + item.messageId,
    tab: 'message',
    kind: 'other',
    actorUsername: item.name,
    actorUid: item.uid,
    actorAvatar: item.avatar,
    summary: item.isSentByMe ? `发给 ${item.name} 的私信` : `${item.name} 发来私信`,
    payload: item.preview || undefined,
    rawText: item.preview,
    created: item.created,
    isSentByMe: item.isSentByMe,
    isUnread: false,
    isCachedConversation: true,
  };
}

async function readScope(scope: string): Promise<CachedConversation[]> {
  const existing = cache.get(scope);
  if (existing) return existing;
  const loaded = parseArchive(await AsyncStorage.getItem(keyFor(scope)));
  cache.set(scope, loaded);
  return loaded;
}

export function loadMessageListCache(scope: string): Promise<NotificationItem[]> {
  if (!isValidScope(scope)) return Promise.resolve([]);
  return serialize(async () => (await readScope(scope)).map(toNotification));
}

/** A successful server list adds/updates peers; omitted peers are never evicted. */
export function mergeMessageListCache(
  scope: string,
  items: readonly NotificationItem[],
): Promise<void> {
  if (!isValidScope(scope)) return Promise.resolve();
  return serialize(async () => {
    const previous = await readScope(scope);
    const byUid = new Map(previous.map((item) => [item.uid, item]));
    for (const item of items) {
      const next = fromServer(item);
      if (!next) continue;
      const old = byUid.get(next.uid);
      if (!old || next.messageId >= old.messageId) byUid.set(next.uid, next);
    }
    const updated = [...byUid.values()].sort(
      (a, b) => b.created - a.created || b.messageId - a.messageId,
    );
    const before = JSON.stringify(previous);
    const after = JSON.stringify(updated);
    if (before === after) return;
    // No automatic size limit or eviction: on storage failure keep the old archive intact.
    await AsyncStorage.setItem(
      keyFor(scope),
      JSON.stringify({ version: 1, conversations: updated }),
    );
    cache.set(scope, updated);
    notify();
  });
}

export function inspectMessageListCache(): Promise<MessageListCacheStats> {
  return serialize(async () => {
    const keys = (await AsyncStorage.getAllKeys()).filter((key) =>
      key.startsWith(MESSAGE_LIST_CACHE_PREFIX),
    );
    const entries = await AsyncStorage.multiGet(keys);
    let bytes = 0;
    for (const [, raw] of entries) bytes += (raw?.length ?? 0) * 2;
    return { accounts: keys.length, bytes };
  });
}

/** The sole automatic-data deletion entry point; called only from the explicit storage control. */
export function clearMessageListCache(): Promise<void> {
  return serialize(async () => {
    const keys = (await AsyncStorage.getAllKeys()).filter((key) =>
      key.startsWith(MESSAGE_LIST_CACHE_PREFIX),
    );
    if (keys.length) await AsyncStorage.multiRemove(keys);
    cache.clear();
    notify();
  });
}

export function useMessageListCache(scope: string): { items: NotificationItem[]; error: boolean } {
  const [state, setState] = useState<{ scope: string; items: NotificationItem[]; error: boolean }>({
    scope: '',
    items: [],
    error: false,
  });
  useEffect(() => {
    let active = true;
    const reload = () => {
      void loadMessageListCache(scope)
        .then((items) => {
          if (active) setState({ scope, items, error: false });
        })
        .catch(() => {
          if (active) setState({ scope, items: [], error: true });
        });
    };
    const unsubscribe = subscribeMessageListCache(reload);
    reload();
    return () => {
      active = false;
      unsubscribe();
    };
  }, [scope]);
  return state.scope === scope
    ? { items: state.items, error: state.error }
    : { items: [], error: false };
}

/** Combine fresh server records with older locally indexed conversations. */
export function combineMessageConversations(
  recent: readonly NotificationItem[],
  archived: readonly NotificationItem[],
): NotificationItem[] {
  const seen = new Set(
    recent.map((item) => item.actorUid).filter((uid): uid is number => Boolean(uid)),
  );
  const combined = [...recent];
  for (const item of archived) {
    if (!item.actorUid || seen.has(item.actorUid)) continue;
    seen.add(item.actorUid);
    combined.push(item);
  }
  return combined.sort((a, b) => b.created - a.created || b.id - a.id);
}
