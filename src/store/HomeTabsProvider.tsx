import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import {
  DEFAULT_HOME_TAB_KEY,
  getNodeSeekCategory,
  HOME_FEED_TABS,
  LATEST_FEED_TAB,
  type FeedTabConfig,
} from '@/api';
import { useAuth } from '@/store/AuthProvider';
import { getScopedPrefItem, setScopedPrefItem, STORAGE_KEYS } from '@/store/storage';

interface HomeTabsContextValue {
  tabs: FeedTabConfig[];
  defaultTabKey: string;
  isLoaded: boolean;
  saveTabs: (nextTabs: FeedTabConfig[], nextDefaultTabKey?: string) => Promise<void>;
  resetTabs: () => Promise<void>;
}

const HomeTabsContext = createContext<HomeTabsContextValue>({
  tabs: HOME_FEED_TABS,
  defaultTabKey: DEFAULT_HOME_TAB_KEY,
  isLoaded: false,
  saveTabs: async () => {},
  resetTabs: async () => {},
});

export function resolveDefaultTabKey(
  tabs: readonly FeedTabConfig[],
  candidate?: string | null,
): string {
  if (candidate && tabs.some((t) => t.key === candidate)) {
    return candidate;
  }
  if (tabs.some((t) => t.key === DEFAULT_HOME_TAB_KEY)) {
    return DEFAULT_HOME_TAB_KEY;
  }
  return tabs[0]?.key ?? LATEST_FEED_TAB.key;
}

function ensurePinnedLatestTab(list: FeedTabConfig[]): FeedTabConfig[] {
  return [
    LATEST_FEED_TAB,
    ...list.filter((item) => item.key !== LATEST_FEED_TAB.key && item.type !== 'latest'),
  ];
}

function sanitizeTabs(raw: unknown): FeedTabConfig[] | null {
  if (!Array.isArray(raw) || raw.length === 0) return null;

  const seen = new Set<string>();
  const valid: FeedTabConfig[] = [];

  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const candidate = item as Partial<FeedTabConfig>;
    if (
      typeof candidate.key !== 'string' ||
      !candidate.key.trim() ||
      typeof candidate.label !== 'string' ||
      !candidate.label.trim()
    ) {
      continue;
    }
    if (candidate.type !== 'latest' && candidate.type !== 'hot' && candidate.type !== 'node') {
      continue;
    }
    if (
      candidate.type === 'node' &&
      (!candidate.nodeName ||
        typeof candidate.nodeName !== 'string' ||
        !getNodeSeekCategory(candidate.nodeName))
    ) {
      continue;
    }
    const resolvedCategory =
      candidate.type === 'node' ? getNodeSeekCategory(candidate.nodeName) : undefined;
    const nodeName = resolvedCategory?.name ?? candidate.nodeName;
    const key = candidate.type === 'node' && nodeName ? `node:${nodeName}` : candidate.key;
    if (seen.has(key)) continue;
    seen.add(key);

    valid.push({
      key,
      label: resolvedCategory?.title ?? candidate.label,
      type: candidate.type,
      nodeName: candidate.type === 'node' ? nodeName : undefined,
    });
  }

  return valid.length > 0 ? ensurePinnedLatestTab(valid) : null;
}

export function HomeTabsProvider({ children }: { children: React.ReactNode }) {
  const { accountKey, isHydrated } = useAuth();
  const [tabs, setTabs] = useState<FeedTabConfig[]>(HOME_FEED_TABS);
  const [defaultTabKey, setDefaultTabKey] = useState<string>(DEFAULT_HOME_TAB_KEY);
  const [isLoaded, setIsLoaded] = useState(false);

  useEffect(() => {
    if (!isHydrated) return;
    let active = true;
    (async () => {
      try {
        const [saved, savedDefault] = await Promise.all([
          getScopedPrefItem(STORAGE_KEYS.HOME_TABS, accountKey),
          getScopedPrefItem(STORAGE_KEYS.HOME_DEFAULT_TAB, accountKey),
        ]);
        if (!active) return;
        const parsed = saved ? sanitizeTabs(JSON.parse(saved)) : null;
        const nextTabs = parsed ?? HOME_FEED_TABS;
        setTabs(nextTabs);
        setDefaultTabKey(resolveDefaultTabKey(nextTabs, savedDefault));
      } catch {
        if (active) {
          setTabs(HOME_FEED_TABS);
          setDefaultTabKey(DEFAULT_HOME_TAB_KEY);
        }
      } finally {
        if (active) {
          setIsLoaded(true);
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [accountKey, isHydrated]);

  const saveTabs = useCallback(
    async (nextTabs: FeedTabConfig[], nextDefaultTabKey?: string) => {
      const sanitized = sanitizeTabs(nextTabs) ?? HOME_FEED_TABS;
      const resolvedDefault = resolveDefaultTabKey(sanitized, nextDefaultTabKey ?? defaultTabKey);
      setTabs(sanitized);
      setDefaultTabKey(resolvedDefault);
      await Promise.all([
        setScopedPrefItem(STORAGE_KEYS.HOME_TABS, accountKey, JSON.stringify(sanitized)),
        setScopedPrefItem(STORAGE_KEYS.HOME_DEFAULT_TAB, accountKey, resolvedDefault),
      ]);
    },
    [accountKey, defaultTabKey],
  );

  const resetTabs = useCallback(async () => {
    setTabs(HOME_FEED_TABS);
    setDefaultTabKey(DEFAULT_HOME_TAB_KEY);
    await Promise.all([
      setScopedPrefItem(STORAGE_KEYS.HOME_TABS, accountKey, JSON.stringify(HOME_FEED_TABS)),
      setScopedPrefItem(STORAGE_KEYS.HOME_DEFAULT_TAB, accountKey, DEFAULT_HOME_TAB_KEY),
    ]);
  }, [accountKey]);

  const value = useMemo<HomeTabsContextValue>(
    () => ({
      tabs,
      defaultTabKey,
      isLoaded,
      saveTabs,
      resetTabs,
    }),
    [tabs, defaultTabKey, isLoaded, saveTabs, resetTabs],
  );

  return <HomeTabsContext.Provider value={value}>{children}</HomeTabsContext.Provider>;
}

export function useHomeTabs() {
  return useContext(HomeTabsContext);
}
