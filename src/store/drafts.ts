import { useEffect, useRef } from 'react';

import {
  deletePrefItem,
  getScopedPrefItem,
  scopedPrefKey,
  setScopedPrefItem,
  STORAGE_KEYS,
} from '@/store/storage';

/** 自动保存草稿的防抖时间。 */
export const DRAFT_SAVE_DEBOUNCE_MS = 600;
/** 回复草稿最多保留的主题数，以及过期天数。 */
export const MAX_REPLY_DRAFTS = 50;
export const REPLY_DRAFT_TTL_MS = 14 * 24 * 60 * 60 * 1000;

export interface TopicDraft {
  title: string;
  content: string;
  nodeName: string;
  nodeTitle: string;
  syntax: 'default' | 'markdown';
  updatedAt: number;
}

export interface ReplyDraftEntry {
  text: string;
  updatedAt: number;
}

export type ReplyDraftMap = Record<string, ReplyDraftEntry>;

export function isDraftEmpty(draft: Pick<TopicDraft, 'title' | 'content'>): boolean {
  return !draft.title.trim() && !draft.content.trim();
}

export function sanitizeTopicDraft(raw: unknown): TopicDraft | null {
  if (!raw || typeof raw !== 'object') return null;
  const d = raw as Partial<TopicDraft>;
  const draft: TopicDraft = {
    title: typeof d.title === 'string' ? d.title : '',
    content: typeof d.content === 'string' ? d.content : '',
    nodeName: typeof d.nodeName === 'string' ? d.nodeName : '',
    nodeTitle: typeof d.nodeTitle === 'string' ? d.nodeTitle : '',
    syntax: d.syntax === 'default' ? 'default' : 'markdown',
    updatedAt: typeof d.updatedAt === 'number' ? d.updatedAt : 0,
  };
  return isDraftEmpty(draft) ? null : draft;
}

export function sanitizeReplyDrafts(raw: unknown, now: number): ReplyDraftMap {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: ReplyDraftMap = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!/^\d+$/.test(key) || !value || typeof value !== 'object') continue;
    const entry = value as Partial<ReplyDraftEntry>;
    const text = typeof entry.text === 'string' ? entry.text : '';
    const updatedAt = typeof entry.updatedAt === 'number' ? entry.updatedAt : 0;
    if (!text.trim() || now - updatedAt > REPLY_DRAFT_TTL_MS) continue;
    out[key] = { text, updatedAt };
  }
  return out;
}

/** 写入或删除一条回复草稿，并按最近更新时间裁剪。返回新对象。 */
export function upsertReplyDraft(
  map: ReplyDraftMap,
  topicId: number,
  text: string,
  now: number,
  max = MAX_REPLY_DRAFTS,
): ReplyDraftMap {
  const next: ReplyDraftMap = { ...map };
  const key = String(topicId);
  if (text.trim()) {
    next[key] = { text, updatedAt: now };
  } else {
    delete next[key];
  }
  const keys = Object.keys(next);
  if (keys.length > max) {
    keys
      .sort((a, b) => next[b].updatedAt - next[a].updatedAt)
      .slice(max)
      .forEach((k) => {
        delete next[k];
      });
  }
  return next;
}

// MARK: 发帖草稿（每个账号一份）

export async function loadTopicDraft(accountKey: string): Promise<TopicDraft | null> {
  try {
    const saved = await getScopedPrefItem(STORAGE_KEYS.CREATE_TOPIC_DRAFT, accountKey);
    return saved ? sanitizeTopicDraft(JSON.parse(saved)) : null;
  } catch {
    return null;
  }
}

export async function saveTopicDraft(accountKey: string, draft: TopicDraft): Promise<void> {
  if (isDraftEmpty(draft)) {
    await clearTopicDraft(accountKey);
    return;
  }
  await setScopedPrefItem(STORAGE_KEYS.CREATE_TOPIC_DRAFT, accountKey, JSON.stringify(draft));
}

export async function clearTopicDraft(accountKey: string): Promise<void> {
  await deletePrefItem(scopedPrefKey(STORAGE_KEYS.CREATE_TOPIC_DRAFT, accountKey));
}

// MARK: 回复草稿（每个账号一张表，按主题 ID 存）

const replyDraftCache = new Map<string, Promise<ReplyDraftMap>>();

function loadReplyDraftMap(accountKey: string): Promise<ReplyDraftMap> {
  let entry = replyDraftCache.get(accountKey);
  if (!entry) {
    entry = getScopedPrefItem(STORAGE_KEYS.REPLY_DRAFTS, accountKey)
      .then((saved) => (saved ? sanitizeReplyDrafts(JSON.parse(saved), Date.now()) : {}))
      .catch(() => ({}));
    replyDraftCache.set(accountKey, entry);
  }
  return entry;
}

export async function loadReplyDraft(accountKey: string, topicId: number): Promise<string> {
  const map = await loadReplyDraftMap(accountKey);
  return map[String(topicId)]?.text ?? '';
}

export async function saveReplyDraft(
  accountKey: string,
  topicId: number,
  text: string,
): Promise<void> {
  const updated = loadReplyDraftMap(accountKey).then((map) =>
    upsertReplyDraft(map, topicId, text, Date.now()),
  );
  replyDraftCache.set(accountKey, updated);
  const map = await updated;
  await setScopedPrefItem(STORAGE_KEYS.REPLY_DRAFTS, accountKey, JSON.stringify(map));
}

export function clearReplyDraft(accountKey: string, topicId: number): Promise<void> {
  return saveReplyDraft(accountKey, topicId, '');
}

/**
 * 防抖自动保存：value 变化后 delay 毫秒内没有新的变化才调用 save。
 * 组件卸载或 key 变化时立即补写最后一次未保存的值，避免丢字。
 * key 为 null 时暂停保存（例如草稿还没恢复完成）。
 */
export function useDebouncedDraftSave<T>(
  key: string | null,
  value: T,
  save: (value: T) => void,
  delay = DRAFT_SAVE_DEBOUNCE_MS,
): void {
  const saveRef = useRef(save);
  const pendingRef = useRef<{ value: T } | null>(null);

  useEffect(() => {
    saveRef.current = save;
  }, [save]);

  useEffect(() => {
    if (key === null) return;
    pendingRef.current = { value };
    const timer = setTimeout(() => {
      if (pendingRef.current) {
        saveRef.current(pendingRef.current.value);
        pendingRef.current = null;
      }
    }, delay);
    return () => clearTimeout(timer);
  }, [key, value, delay]);

  useEffect(() => {
    if (key === null) return;
    return () => {
      if (pendingRef.current) {
        saveRef.current(pendingRef.current.value);
        pendingRef.current = null;
      }
    };
  }, [key]);
}
