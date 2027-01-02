import { useSyncExternalStore } from 'react';

import { getPrefItem, setPrefItem, STORAGE_KEYS } from '@/store/storage';

export type NodeSortMode = 'replyTime' | 'postTime';

export type NodeSortPrefsMap = Record<string, NodeSortMode>;

const EMPTY_PREFS: NodeSortPrefsMap = {};

let snapshot: NodeSortPrefsMap = EMPTY_PREFS;
let loaded = false;
let loadPromise: Promise<NodeSortPrefsMap> | null = null;
let pendingChanges: ((prefs: NodeSortPrefsMap) => NodeSortPrefsMap)[] = [];
let writePromise: Promise<unknown> = Promise.resolve();
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) {
    listener();
  }
}

export function normalizeNodeSlugForSort(nodeName?: string | null): string {
  const raw = (nodeName ?? '').trim().toLowerCase();
  if (!raw) return '';
  return raw === 'df' ? 'dev' : raw;
}

export function supportsNodeSortToggle(nodeName?: string | null): boolean {
  const slug = normalizeNodeSlugForSort(nodeName);
  return Boolean(slug) && slug !== 'award' && slug !== 'all';
}

export function parseNodeSortPrefs(raw: string | null): NodeSortPrefsMap {
  if (!raw) return EMPTY_PREFS;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return EMPTY_PREFS;
    }
    const clean: NodeSortPrefsMap = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      const slug = normalizeNodeSlugForSort(k);
      if (!slug || !supportsNodeSortToggle(slug)) continue;
      if (v === 'postTime') {
        clean[slug] = 'postTime';
      }
    }
    return Object.keys(clean).length > 0 ? clean : EMPTY_PREFS;
  } catch {
    return EMPTY_PREFS;
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!loaded) void loadNodeSortPrefs();
  return () => {
    listeners.delete(listener);
  };
}

export function loadNodeSortPrefs(): Promise<NodeSortPrefsMap> {
  if (loadPromise) return loadPromise;
  loadPromise = (async () => {
    const raw = await getPrefItem(STORAGE_KEYS.NODE_SORT_PREFS);
    snapshot = pendingChanges.reduce((prefs, change) => change(prefs), parseNodeSortPrefs(raw));
    const changed = pendingChanges.length > 0;
    pendingChanges = [];
    loaded = true;
    if (changed) queueWrite(snapshot);
    emit();
    return snapshot;
  })();
  return loadPromise;
}

export function getNodeSortPrefs(): NodeSortPrefsMap {
  return snapshot;
}

export function getNodeSortMode(
  nodeName?: string | null,
  prefs: NodeSortPrefsMap = snapshot,
): NodeSortMode {
  const slug = normalizeNodeSlugForSort(nodeName);
  if (!slug || !supportsNodeSortToggle(slug)) return 'replyTime';
  return prefs[slug] === 'postTime' ? 'postTime' : 'replyTime';
}

export function getFeedSortMode(feedKey: string, prefs: NodeSortPrefsMap = snapshot): NodeSortMode {
  if (feedKey === 'hot') return 'postTime';
  if (feedKey === 'latest') return 'replyTime';
  const nodeName = feedKey.startsWith('node:') ? feedKey.slice(5) : feedKey;
  return getNodeSortMode(nodeName, prefs);
}

function queueWrite(prefs: NodeSortPrefsMap) {
  const value = JSON.stringify(prefs);
  writePromise = writePromise
    .catch(() => {})
    .then(() => setPrefItem(STORAGE_KEYS.NODE_SORT_PREFS, value));
}

function cleanPrefs(next: NodeSortPrefsMap): NodeSortPrefsMap {
  const clean: NodeSortPrefsMap = {};
  for (const [k, v] of Object.entries(next)) {
    const slug = normalizeNodeSlugForSort(k);
    if (slug && supportsNodeSortToggle(slug) && v === 'postTime') {
      clean[slug] = 'postTime';
    }
  }
  return Object.keys(clean).length > 0 ? clean : EMPTY_PREFS;
}

function applyChange(change: (prefs: NodeSortPrefsMap) => NodeSortPrefsMap) {
  if (!loaded) {
    pendingChanges.push(change);
    void loadNodeSortPrefs();
  }
  snapshot = change(snapshot);
  emit();
  if (loaded) queueWrite(snapshot);
}

export function setNodeSortMode(nodeName: string, mode: NodeSortMode): void {
  const slug = normalizeNodeSlugForSort(nodeName);
  if (!slug || !supportsNodeSortToggle(slug)) return;
  if (loaded && getNodeSortMode(slug) === mode) return;
  applyChange((prefs) => {
    const next = { ...prefs };
    if (mode === 'postTime') {
      next[slug] = 'postTime';
    } else {
      delete next[slug];
    }
    return cleanPrefs(next);
  });
}

export function setNodeSortPrefsBatch(nextMap: NodeSortPrefsMap): void {
  const clean = cleanPrefs(nextMap);
  applyChange(() => clean);
}

export function useNodeSortPrefs(): NodeSortPrefsMap {
  return useSyncExternalStore(subscribe, getNodeSortPrefs, getNodeSortPrefs);
}

export function useNodeSortMode(nodeName?: string | null): NodeSortMode {
  const prefs = useNodeSortPrefs();
  return getNodeSortMode(nodeName, prefs);
}
