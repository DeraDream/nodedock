import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import { useAuth } from '@/store/AuthProvider';
import {
  EMPTY_MODERATION_STATE,
  isTopicModeratedSnapshot,
  loadModerationSnapshot,
  sanitizeModerationState,
  setTitleFilterSnapshot,
  syncModerationSnapshot,
  type BlockedUserRecord,
  type HiddenTopicRecord,
  type ModerationState,
} from '@/store/moderationSnapshot';
import {
  deletePrefItem,
  getPrefItem,
  getScopedPrefItem,
  setPrefItem,
  setScopedPrefItem,
  STORAGE_KEYS,
} from '@/store/storage';
import {
  compileTitleFilters,
  MAX_TITLE_FILTER_RULES,
  sanitizeTitleFilterRules,
  validateTitleFilterPattern,
  type TitleFilterRule,
} from '@/utils/titleFilter';

export { isTopicModeratedSnapshot, loadModerationSnapshot };
export type { BlockedUserRecord, HiddenTopicRecord };

interface ModerationContextValue {
  blockedUsers: BlockedUserRecord[];
  hiddenTopics: HiddenTopicRecord[];
  hiddenReplyIds: number[];
  eulaAccepted: boolean;
  isLoaded: boolean;
  isUserBlocked: (username?: string | null) => boolean;
  isTopicHidden: (topicId: number) => boolean;
  isReplyHidden: (replyId: number) => boolean;
  blockUser: (username: string) => Promise<void>;
  unblockUser: (username: string) => Promise<void>;
  hideTopic: (topicId: number, title?: string) => Promise<void>;
  unhideTopic: (topicId: number) => Promise<void>;
  hideReply: (replyId: number) => Promise<void>;
  acceptEula: () => Promise<void>;
  resetEula: () => Promise<void>;
  clearAllModeration: () => Promise<void>;
  /** 当前账号的标题正则屏蔽规则。 */
  titleFilterRules: TitleFilterRule[];
  /** 无效（无法编译）的规则原文，界面上标红提示。 */
  invalidTitleFilterPatterns: string[];
  isTitleBlocked: (title?: string | null) => boolean;
  /** 添加规则；返回错误信息，成功返回 null。 */
  addTitleFilterRule: (pattern: string) => Promise<string | null>;
  removeTitleFilterRule: (pattern: string) => Promise<void>;
}

const ModerationContext = createContext<ModerationContextValue>({
  ...EMPTY_MODERATION_STATE,
  eulaAccepted: false,
  isLoaded: false,
  isUserBlocked: () => false,
  isTopicHidden: () => false,
  isReplyHidden: () => false,
  blockUser: async () => {},
  unblockUser: async () => {},
  hideTopic: async () => {},
  unhideTopic: async () => {},
  hideReply: async () => {},
  acceptEula: async () => {},
  resetEula: async () => {},
  clearAllModeration: async () => {},
  titleFilterRules: [],
  invalidTitleFilterPatterns: [],
  isTitleBlocked: () => false,
  addTitleFilterRule: async () => null,
  removeTitleFilterRule: async () => {},
});

export function ModerationProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<ModerationState>(EMPTY_MODERATION_STATE);
  const [eulaAccepted, setEulaAccepted] = useState(false);
  const [isLoaded, setIsLoaded] = useState(false);
  const { accountKey } = useAuth();
  const [titleRuleState, setTitleRuleState] = useState<{
    accountKey: string;
    rules: TitleFilterRule[];
  } | null>(null);
  const titleFilterRules = useMemo(
    () => (titleRuleState?.accountKey === accountKey ? titleRuleState.rules : []),
    [titleRuleState, accountKey],
  );
  // 只在规则变化时编译一次
  const compiledTitleFilter = useMemo(
    () => compileTitleFilters(titleFilterRules),
    [titleFilterRules],
  );

  useEffect(() => {
    setTitleFilterSnapshot(compiledTitleFilter);
  }, [compiledTitleFilter]);

  useEffect(() => {
    let active = true;
    (async () => {
      let rules: TitleFilterRule[] = [];
      try {
        const raw = await getScopedPrefItem(STORAGE_KEYS.TITLE_FILTER_RULES, accountKey);
        rules = raw ? sanitizeTitleFilterRules(JSON.parse(raw)) : [];
      } catch {
        rules = [];
      }
      if (active) setTitleRuleState({ accountKey, rules });
    })();
    return () => {
      active = false;
    };
  }, [accountKey]);

  const persistTitleRules = useCallback(
    async (next: TitleFilterRule[]) => {
      setTitleRuleState({ accountKey, rules: next });
      await setScopedPrefItem(STORAGE_KEYS.TITLE_FILTER_RULES, accountKey, JSON.stringify(next));
    },
    [accountKey],
  );

  const addTitleFilterRule = useCallback(
    async (pattern: string) => {
      const error = validateTitleFilterPattern(pattern);
      if (error) return error;
      const trimmed = pattern.trim();
      if (titleFilterRules.some((rule) => rule.pattern === trimmed)) return '这条规则已存在';
      if (titleFilterRules.length >= MAX_TITLE_FILTER_RULES) {
        return `最多保存 ${MAX_TITLE_FILTER_RULES} 条规则`;
      }
      await persistTitleRules([{ pattern: trimmed, createdAt: Date.now() }, ...titleFilterRules]);
      return null;
    },
    [titleFilterRules, persistTitleRules],
  );

  const removeTitleFilterRule = useCallback(
    async (pattern: string) => {
      await persistTitleRules(titleFilterRules.filter((rule) => rule.pattern !== pattern));
    },
    [titleFilterRules, persistTitleRules],
  );

  const isTitleBlocked = useCallback(
    (title?: string | null) => compiledTitleFilter.test(title),
    [compiledTitleFilter],
  );

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [rawMod, rawEula] = await Promise.all([
          getPrefItem(STORAGE_KEYS.MODERATION),
          getPrefItem(STORAGE_KEYS.EULA_ACCEPTED),
        ]);
        if (!active) return;
        if (rawMod) {
          const parsed = sanitizeModerationState(JSON.parse(rawMod));
          syncModerationSnapshot(parsed);
          setState(parsed);
        } else {
          syncModerationSnapshot(EMPTY_MODERATION_STATE);
        }
        setEulaAccepted(rawEula === 'true');
      } catch {
        if (active) {
          syncModerationSnapshot(EMPTY_MODERATION_STATE);
          setState(EMPTY_MODERATION_STATE);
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
  }, []);

  const persistState = useCallback(async (next: ModerationState) => {
    syncModerationSnapshot(next);
    setState(next);
    await setPrefItem(STORAGE_KEYS.MODERATION, JSON.stringify(next));
  }, []);

  const blockedUserSet = useMemo(
    () => new Set(state.blockedUsers.map((u) => u.username.toLowerCase())),
    [state.blockedUsers],
  );

  const hiddenTopicSet = useMemo(
    () => new Set(state.hiddenTopics.map((t) => t.id)),
    [state.hiddenTopics],
  );

  const hiddenReplySet = useMemo(() => new Set(state.hiddenReplyIds), [state.hiddenReplyIds]);

  const isUserBlocked = useCallback(
    (username?: string | null) => {
      if (!username) return false;
      return blockedUserSet.has(username.trim().toLowerCase());
    },
    [blockedUserSet],
  );

  const isTopicHidden = useCallback(
    (topicId: number) => hiddenTopicSet.has(topicId),
    [hiddenTopicSet],
  );

  const isReplyHidden = useCallback(
    (replyId: number) => hiddenReplySet.has(replyId),
    [hiddenReplySet],
  );

  const blockUser = useCallback(
    async (username: string) => {
      const trimmed = username.trim();
      if (!trimmed) return;
      const lower = trimmed.toLowerCase();
      if (state.blockedUsers.some((u) => u.username.toLowerCase() === lower)) return;
      await persistState({
        ...state,
        blockedUsers: [{ username: trimmed, blockedAt: Date.now() }, ...state.blockedUsers],
      });
    },
    [state, persistState],
  );

  const unblockUser = useCallback(
    async (username: string) => {
      const lower = username.trim().toLowerCase();
      await persistState({
        ...state,
        blockedUsers: state.blockedUsers.filter((u) => u.username.toLowerCase() !== lower),
      });
    },
    [state, persistState],
  );

  const hideTopic = useCallback(
    async (topicId: number, title?: string) => {
      if (topicId <= 0) return;
      if (state.hiddenTopics.some((t) => t.id === topicId)) return;
      await persistState({
        ...state,
        hiddenTopics: [{ id: topicId, title, hiddenAt: Date.now() }, ...state.hiddenTopics],
      });
    },
    [state, persistState],
  );

  const unhideTopic = useCallback(
    async (topicId: number) => {
      await persistState({
        ...state,
        hiddenTopics: state.hiddenTopics.filter((t) => t.id !== topicId),
      });
    },
    [state, persistState],
  );

  const hideReply = useCallback(
    async (replyId: number) => {
      if (replyId <= 0 || state.hiddenReplyIds.includes(replyId)) return;
      await persistState({
        ...state,
        hiddenReplyIds: [replyId, ...state.hiddenReplyIds],
      });
    },
    [state, persistState],
  );

  const acceptEula = useCallback(async () => {
    setEulaAccepted(true);
    await setPrefItem(STORAGE_KEYS.EULA_ACCEPTED, 'true');
  }, []);

  const resetEula = useCallback(async () => {
    setEulaAccepted(false);
    await deletePrefItem(STORAGE_KEYS.EULA_ACCEPTED);
  }, []);

  const clearAllModeration = useCallback(async () => {
    await persistState(EMPTY_MODERATION_STATE);
  }, [persistState]);

  const value = useMemo<ModerationContextValue>(
    () => ({
      blockedUsers: state.blockedUsers,
      hiddenTopics: state.hiddenTopics,
      hiddenReplyIds: state.hiddenReplyIds,
      eulaAccepted,
      isLoaded,
      isUserBlocked,
      isTopicHidden,
      isReplyHidden,
      blockUser,
      unblockUser,
      hideTopic,
      unhideTopic,
      hideReply,
      acceptEula,
      resetEula,
      clearAllModeration,
      titleFilterRules,
      invalidTitleFilterPatterns: compiledTitleFilter.invalidPatterns,
      isTitleBlocked,
      addTitleFilterRule,
      removeTitleFilterRule,
    }),
    [
      state.blockedUsers,
      state.hiddenTopics,
      state.hiddenReplyIds,
      eulaAccepted,
      isLoaded,
      isUserBlocked,
      isTopicHidden,
      isReplyHidden,
      blockUser,
      unblockUser,
      hideTopic,
      unhideTopic,
      hideReply,
      acceptEula,
      resetEula,
      clearAllModeration,
      titleFilterRules,
      compiledTitleFilter.invalidPatterns,
      isTitleBlocked,
      addTitleFilterRule,
      removeTitleFilterRule,
    ],
  );

  return <ModerationContext.Provider value={value}>{children}</ModerationContext.Provider>;
}

export function useModeration() {
  return useContext(ModerationContext);
}
