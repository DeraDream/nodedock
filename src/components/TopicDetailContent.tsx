import {
  LegendList,
  type LegendListRef,
  type OnViewableItemsChangedInfo,
} from '@legendapp/list/react-native';
import { isLiquidGlassAvailable } from 'expo-glass-effect';
import * as Haptics from 'expo-haptics';
import { router, Stack } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Keyboard,
  Platform,
  TextInput,
  View,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import {
  cancelAnimation,
  Easing,
  useAnimatedKeyboard,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  useCreateReply,
  useEditReply,
  useEditTopic,
  useThankReply,
  useThankTopic,
  useToggleFavoriteTopic,
  useTopicActionState,
  useTopicDetail,
  useTopicReplies,
  NodeSeekApiError,
  type Reply,
} from '@/api';
import { Base64EncodeModal } from '@/components/Base64EncodeModal';
import { EditContentModal, type EditContentModalTarget } from '@/components/EditContentModal';
import { EmptyState } from '@/components/EmptyState';
import { ListFooter } from '@/components/ListFooter';
import { NODESEEK_STICKER_PANEL_BODY_HEIGHT } from '@/components/NodeSeekStickerPanel';
import { ReplyItem } from '@/components/ReplyItem';
import { SafeScreen } from '@/components/SafeScreen';
import { TopicHeaderBackdrop } from '@/components/TopicHeaderBackdrop';
import { createHeaderTitleModeStore, TopicHeaderTitle } from '@/components/TopicHeaderTitle';
import { TopicComposerBar } from '@/components/topic-detail/TopicComposerBar';
import { TopicEmbeddedHeader } from '@/components/topic-detail/TopicEmbeddedHeader';
import { TopicFindBar } from '@/components/topic-detail/TopicFindBar';
import { TopicHeader } from '@/components/topic-detail/TopicHeader';
import { TopicToolbars } from '@/components/topic-detail/TopicToolbars';
import { styles } from '@/components/topic-detail/styles';
import {
  promptWebLoginForAction,
  useTopicActions,
} from '@/components/topic-detail/useTopicActions';
import { useDuo } from '@/hooks/useDuo';
import { useFloorPrompt } from '@/hooks/useFloorPrompt';
import { useNodeImageUpload } from '@/hooks/useNodeImageUpload';
import { usePullToRefresh } from '@/hooks/usePullToRefresh';
import { prewarmNodeSeekActionPage } from '@/services/nodeseekWebActionBridge';
import { useAuth } from '@/store/AuthProvider';
import { useBrowsingHistoryActions } from '@/store/BrowsingHistoryProvider';
import {
  clearReplyDraft,
  loadReplyDraft,
  saveReplyDraft,
  useDebouncedDraftSave,
} from '@/store/drafts';
import { useModeration } from '@/store/ModerationProvider';
import { getReadingPosition, saveReadingPosition } from '@/store/readingPosition';
import { useAppTheme, type ReplyDisplayMode } from '@/theme/ThemeProvider';
import { spacing } from '@/theme/tokens';
import { extractOutline, formatOutlineLabel } from '@/utils/markdownOutline';
import { promptEulaConsent, showActionMenu } from '@/utils/moderationActions';
import {
  insertNodeSeekStickerToken,
  type NodeSeekStickerItem,
  type TextSelectionRange,
} from '@/utils/nodeseekStickers';
import { buildReplyQuotesMap, type QuotedReply } from '@/utils/replyQuotes';
import { buildReplyThreadRows, type ReplyThreadRow } from '@/utils/replyThreading';
import { toastError, toastInfo, toastSuccess } from '@/utils/toast';
import { findInFloors, toPlainText, type SearchableFloor } from '@/utils/topicSearch';

const HEADER_HIDE_OFFSET = 36;
const HEADER_SHOW_TOP_OFFSET = 24;
const HEADER_HIDE_DELTA = 12;
const HEADER_SHOW_DELTA = 16;
const HEADER_FADE_DURATION_MS = 200;
const IOS_NAV_BAR_ESTIMATED_HEIGHT = 44;
const DEFAULT_TOPIC_TITLE_BOTTOM_OFFSET = 96;
const HEADER_TITLE_SWITCH_HYSTERESIS = 16;
const HEADER_BACKDROP_SHOW_OFFSET = 16;
const HEADER_BACKDROP_HIDE_OFFSET = 8;
const HEADER_BACKDROP_FEATHER_TAIL = 36;
/** 跳楼层 / 恢复阅读位置时最多连续加载的回复页数。 */
const MAX_JUMP_PAGE_FETCHES = 40;
/** 只看楼主时，筛选结果少于该数量会自动继续加载下一页。 */
const OP_ONLY_MIN_ROWS = 20;
const OP_ONLY_MAX_AUTO_FETCHES = 20;
const VIEWABILITY_CONFIG = { itemVisiblePercentThreshold: 40, minimumViewTime: 250 };

interface DisplayRow {
  reply: Reply;
  floor: number;
  threadRow?: ReplyThreadRow;
}

interface PendingJump {
  floor: number;
  reason: 'user' | 'restore';
  fetches: number;
}

export interface TopicDetailContentProps {
  topicId: number;
  /** Render inside the right pane of iPhone Duo split view (no Stack.Screen / outer SafeScreen). */
  embedded?: boolean;
  /** Optional back handler when drilled down inside an embedded split pane (e.g. Nodes -> Node -> Topic). */
  onEmbeddedBack?: () => void;
  embeddedBackLabel?: string;
}

export function TopicDetailContent({
  topicId,
  embedded = false,
  onEmbeddedBack,
  embeddedBackLabel,
}: TopicDetailContentProps) {
  const {
    colors,
    typography,
    replyDisplayMode,
    setReplyDisplayMode,
  } = useAppTheme();
  const { hasWebSession, webSession, accountKey } = useAuth();
  const { recordTopicView } = useBrowsingHistoryActions();
  const {
    eulaAccepted,
    acceptEula,
    isTopicHidden,
    isUserBlocked,
    isReplyHidden,
    blockUser,
    hideTopic,
    hideReply,
  } = useModeration();
  const { isDuo } = useDuo();
  const insets = useSafeAreaInsets();

  const handleLeaveTopic = useCallback(() => {
    if (embedded) {
      onEmbeddedBack?.();
      return;
    }
    if (router.canGoBack()) {
      router.back();
    }
  }, [embedded, onEmbeddedBack]);
  const useLiquidGlass = Platform.OS === 'ios' && isLiquidGlassAvailable();
  const useFrostedIosHeader = !embedded && Platform.OS === 'ios';
  const glassColorScheme = colors.isDark ? 'dark' : 'light';
  const headerTitleVisibility = useSharedValue(1);
  const headerBackdropVisibility = useSharedValue(0);
  const [headerTitleModeStore] = useState(createHeaderTitleModeStore);
  const isHeaderTitleHiddenRef = useRef(false);
  const isScrolledPastTopRef = useRef(false);
  const isHeaderBackdropVisibleRef = useRef(false);
  const topicTitleBottomYRef = useRef<number | null>(null);
  const hasTopicTitleRef = useRef(false);
  const restScrollOffsetYRef = useRef<number | null>(null);
  const lastScrollYRef = useRef<number | null>(null);
  const scrollDeltaRef = useRef(0);

  const [prevTopicId, setPrevTopicId] = useState(topicId);
  const [replyText, setReplyText] = useState('');
  const [composerOpen, setComposerOpen] = useState(false);
  const [stickerPanelOpen, setStickerPanelOpen] = useState(false);
  const [encodeModalOpen, setEncodeModalOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<EditContentModalTarget | null>(null);
  const [highlightedReplyId, setHighlightedReplyId] = useState<number | null>(null);
  const [collapsedThreadIds, setCollapsedThreadIds] = useState<Set<number>>(() => new Set());
  const [opOnly, setOpOnly] = useState(false);
  const [replyDraftReadyKey, setReplyDraftReadyKey] = useState<string | null>(null);
  const { promptFloor, promptText, floorPromptElement } = useFloorPrompt();
  const [findState, setFindState] = useState<{ query: string; index: number } | null>(null);

  if (prevTopicId !== topicId) {
    setPrevTopicId(topicId);
    setReplyText('');
    setComposerOpen(false);
    setStickerPanelOpen(false);
    setEditTarget(null);
    setHighlightedReplyId(null);
    setCollapsedThreadIds(new Set());
    setOpOnly(false);
    setFindState(null);
  }
  const inputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const replySelectionRef = useRef<TextSelectionRange | null>(null);
  const listRef = useRef<LegendListRef>(null);
  const highlightTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const submittingReplyRef = useRef(false);
  const recordedTopicIdRef = useRef<number | null>(null);

  // MARK: 回复草稿：按账号 + 主题自动保存，重新打开主题时恢复
  const replyDraftKey = `${accountKey}:${topicId}`;
  useEffect(() => {
    if (topicId <= 0) return;
    let active = true;
    void loadReplyDraft(accountKey, topicId).then((saved) => {
      if (!active) return;
      if (saved) {
        setReplyText((prev) => prev || saved);
      }
      setReplyDraftReadyKey(replyDraftKey);
    });
    return () => {
      active = false;
    };
  }, [accountKey, topicId, replyDraftKey]);

  const persistReplyDraft = useCallback(
    (text: string) => {
      void saveReplyDraft(accountKey, topicId, text);
    },
    [accountKey, topicId],
  );
  // 草稿恢复完成前不保存，避免切换主题时用空内容覆盖已有草稿
  useDebouncedDraftSave(
    replyDraftReadyKey === replyDraftKey ? replyDraftKey : null,
    replyText,
    persistReplyDraft,
  );

  useEffect(() => {
    if (hasWebSession && topicId > 0) {
      prewarmNodeSeekActionPage(`/post-${topicId}-1`);
    }
  }, [hasWebSession, topicId]);

  const handleReplyImageUploaded = useCallback((imageUrl: string) => {
    setReplyText((prev) => {
      if (!prev) return imageUrl;
      return prev.endsWith('\n') ? `${prev}${imageUrl}` : `${prev}\n${imageUrl}`;
    });
    setTimeout(() => inputRef.current?.focus(), 60);
  }, []);

  const { isUploading: isUploadingImage, pickAndUpload: pickAndUploadImage } = useNodeImageUpload({
    onUploaded: handleReplyImageUploaded,
  });

  useEffect(() => {
    listRef.current?.scrollToOffset({ offset: 0, animated: false });
  }, [topicId]);

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current) {
        clearTimeout(highlightTimerRef.current);
      }
    };
  }, []);

  const keyboard = useAnimatedKeyboard();
  const bottomSafeInset = Math.max(insets.bottom, spacing.sm);
  const stickerPanelTotalHeight = NODESEEK_STICKER_PANEL_BODY_HEIGHT + bottomSafeInset;
  const composerAnimatedStyle = useAnimatedStyle(() => {
    const kbHeight = keyboard.height.value;
    const extraGap = Math.min(1, kbHeight / 24) * spacing.md;
    const kbPadding = kbHeight + extraGap;
    if (composerOpen && stickerPanelOpen) {
      return {
        paddingBottom: Math.max(0, kbPadding - stickerPanelTotalHeight),
      };
    }
    return {
      paddingBottom: Math.max(bottomSafeInset, kbPadding),
    };
  }, [bottomSafeInset, composerOpen, stickerPanelOpen, stickerPanelTotalHeight]);

  const handleInsertReplySticker = useCallback((item: NodeSeekStickerItem) => {
    setReplyText((prev) => {
      const next = insertNodeSeekStickerToken(prev, item.token, replySelectionRef.current);
      replySelectionRef.current = { start: next.caretOffset, end: next.caretOffset };
      return next.text;
    });
  }, []);

  const handleToggleReplyStickerPanel = useCallback(() => {
    void Haptics.selectionAsync();
    if (stickerPanelOpen) {
      setStickerPanelOpen(false);
      setTimeout(() => inputRef.current?.focus(), 40);
    } else {
      Keyboard.dismiss();
      setStickerPanelOpen(true);
    }
  }, [stickerPanelOpen]);

  const {
    data: topic,
    isLoading: isLoadingTopic,
    isPlaceholderData: isTopicPreview,
    isPaused: isTopicPaused,
    error: topicError,
    refetch: refetchTopic,
  } = useTopicDetail(topicId);

  const {
    data: repliesData,
    isLoading: isLoadingReplies,
    isRefetching: isRefetchingReplies,
    isFetchingNextPage,
    hasNextPage,
    error: repliesError,
    refetch: refetchReplies,
    fetchNextPage,
  } = useTopicReplies(topicId);

  const createReplyMutation = useCreateReply(topicId);
  const editReplyMutation = useEditReply(topicId);
  const editTopicMutation = useEditTopic(topicId);
  const { data: actionState, refetch: refetchActionState } = useTopicActionState(topicId);
  const toggleFavoriteMutation = useToggleFavoriteTopic(topicId);
  const thankTopicMutation = useThankTopic(topicId);
  const thankReplyMutation = useThankReply(topicId);

  const { refreshControl } = usePullToRefresh({
    onRefresh: async () => {
      const tasks: Promise<unknown>[] = [refetchTopic(), refetchReplies()];
      if (hasWebSession) {
        tasks.push(refetchActionState());
      }
      await Promise.allSettled(tasks);
    },
  });

  const isSelfReply = useCallback(
    (reply: Reply): boolean => {
      if (reply.isMe) return true;
      if (webSession?.uid && reply.member.id && webSession.uid === reply.member.id) {
        return true;
      }
      if (
        webSession?.username &&
        reply.member.username &&
        reply.member.username.toLowerCase() === webSession.username.toLowerCase()
      ) {
        return true;
      }
      return false;
    },
    [webSession?.uid, webSession?.username],
  );

  const isSelfTopic = useMemo(() => {
    if (!topic) return false;
    if (topic.isMe) return true;
    if (webSession?.uid && topic.member?.id && webSession.uid === topic.member.id) {
      return true;
    }
    if (
      webSession?.username &&
      topic.member?.username &&
      topic.member.username.toLowerCase() === webSession.username.toLowerCase()
    ) {
      return true;
    }
    return false;
  }, [topic, webSession?.uid, webSession?.username]);

  const isHiddenTopic = topicId > 0 && isTopicHidden(topicId);
  const isAuthorBlocked = Boolean(topic?.member?.username && isUserBlocked(topic.member.username));
  const isTopicModerated = isHiddenTopic || isAuthorBlocked;

  useEffect(() => {
    if (isTopicPreview || !topic || topic.id !== topicId || isTopicModerated) return;
    if (recordedTopicIdRef.current === topic.id) return;
    recordedTopicIdRef.current = topic.id;
    recordTopicView(topic);
  }, [topic, topicId, isTopicPreview, isTopicModerated, recordTopicView]);

  const syncHeaderBackdropVisibility = useCallback(() => {
    const shouldShow =
      useFrostedIosHeader && !isHeaderTitleHiddenRef.current && isScrolledPastTopRef.current;
    if (isHeaderBackdropVisibleRef.current === shouldShow) return;
    isHeaderBackdropVisibleRef.current = shouldShow;
    headerBackdropVisibility.set(
      withTiming(shouldShow ? 1 : 0, {
        duration: HEADER_FADE_DURATION_MS,
        easing: Easing.out(Easing.cubic),
      }),
    );
  }, [headerBackdropVisibility, useFrostedIosHeader]);

  const setHeaderTitleHidden = useCallback(
    (hidden: boolean) => {
      if (isHeaderTitleHiddenRef.current !== hidden) {
        isHeaderTitleHiddenRef.current = hidden;
        headerTitleVisibility.set(
          withTiming(hidden ? 0 : 1, {
            duration: HEADER_FADE_DURATION_MS,
            easing: Easing.out(Easing.cubic),
          }),
        );
      }
      syncHeaderBackdropVisibility();
    },
    [headerTitleVisibility, syncHeaderBackdropVisibility],
  );

  useEffect(() => {
    hasTopicTitleRef.current = Boolean(topic?.title?.trim());
    if (!hasTopicTitleRef.current) {
      headerTitleModeStore.setShowTopicTitle(false);
    }
  }, [topic?.title, headerTitleModeStore]);

  useEffect(() => {
    isHeaderTitleHiddenRef.current = false;
    isScrolledPastTopRef.current = false;
    isHeaderBackdropVisibleRef.current = false;
    topicTitleBottomYRef.current = null;
    restScrollOffsetYRef.current = null;
    lastScrollYRef.current = null;
    scrollDeltaRef.current = 0;
    headerTitleModeStore.setShowTopicTitle(false);
    cancelAnimation(headerTitleVisibility);
    cancelAnimation(headerBackdropVisibility);
    headerTitleVisibility.set(1);
    headerBackdropVisibility.set(0);
    return () => {
      cancelAnimation(headerTitleVisibility);
      cancelAnimation(headerBackdropVisibility);
    };
  }, [
    topicId,
    embedded,
    headerTitleVisibility,
    headerBackdropVisibility,
    headerTitleModeStore,
  ]);

  const handleTopicTitleLayout = useCallback(
    (event: LayoutChangeEvent) => {
      if (embedded) return;
      const { y, height } = event.nativeEvent.layout;
      if (height > 0) {
        topicTitleBottomYRef.current = y + height;
      }
    },
    [embedded],
  );

  const handleTopicScrollBeginDrag = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      if (embedded) return;
      const y = event.nativeEvent.contentOffset.y;
      const expectedRestY = useFrostedIosHeader
        ? -(insets.top + IOS_NAV_BAR_ESTIMATED_HEIGHT)
        : 0;
      if (restScrollOffsetYRef.current === null && Math.abs(y - expectedRestY) <= 28) {
        restScrollOffsetYRef.current = y;
      }
      lastScrollYRef.current = y;
      scrollDeltaRef.current = 0;
    },
    [embedded, insets.top, useFrostedIosHeader],
  );

  const handleTopicScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      if (embedded) return;
      const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
      const y = contentOffset.y;
      const expectedRestY = useFrostedIosHeader
        ? -(insets.top + IOS_NAV_BAR_ESTIMATED_HEIGHT)
        : 0;
      const restY = restScrollOffsetYRef.current ?? expectedRestY;
      const topInset = Math.max(0, -restY);
      const scrolledY = y - restY;

      if (contentSize.height + topInset <= layoutMeasurement.height + 24) {
        isScrolledPastTopRef.current = false;
        headerTitleModeStore.setShowTopicTitle(false);
        setHeaderTitleHidden(false);
        syncHeaderBackdropVisibility();
        lastScrollYRef.current = y;
        scrollDeltaRef.current = 0;
        return;
      }

      if (scrolledY <= HEADER_BACKDROP_HIDE_OFFSET) {
        isScrolledPastTopRef.current = false;
      } else if (scrolledY >= HEADER_BACKDROP_SHOW_OFFSET) {
        isScrolledPastTopRef.current = true;
      }
      syncHeaderBackdropVisibility();

      const titleSwitchOffset = Math.max(
        HEADER_HIDE_OFFSET,
        topicTitleBottomYRef.current ?? DEFAULT_TOPIC_TITLE_BOTTOM_OFFSET,
      );
      if (
        !hasTopicTitleRef.current ||
        scrolledY <= titleSwitchOffset - HEADER_TITLE_SWITCH_HYSTERESIS
      ) {
        headerTitleModeStore.setShowTopicTitle(false);
      } else if (scrolledY >= titleSwitchOffset) {
        headerTitleModeStore.setShowTopicTitle(true);
      }

      if (scrolledY <= HEADER_SHOW_TOP_OFFSET) {
        headerTitleModeStore.setShowTopicTitle(false);
        setHeaderTitleHidden(false);
        syncHeaderBackdropVisibility();
        lastScrollYRef.current = y;
        scrollDeltaRef.current = 0;
        return;
      }

      const prevY = lastScrollYRef.current;
      lastScrollYRef.current = y;
      if (prevY === null) return;

      const dy = y - prevY;
      if (Math.abs(dy) < 0.5) return;

      const maxRestingOffsetY = Math.max(
        restY,
        contentSize.height - layoutMeasurement.height + insets.bottom,
      );
      if (dy < 0 && y > maxRestingOffsetY) {
        scrollDeltaRef.current = 0;
        return;
      }

      if ((dy > 0 && scrollDeltaRef.current < 0) || (dy < 0 && scrollDeltaRef.current > 0)) {
        scrollDeltaRef.current = dy;
      } else {
        scrollDeltaRef.current += dy;
      }

      if (
        !isHeaderTitleHiddenRef.current &&
        scrolledY > HEADER_HIDE_OFFSET &&
        scrollDeltaRef.current > HEADER_HIDE_DELTA
      ) {
        setHeaderTitleHidden(true);
        scrollDeltaRef.current = 0;
      } else if (isHeaderTitleHiddenRef.current && scrollDeltaRef.current < -HEADER_SHOW_DELTA) {
        setHeaderTitleHidden(false);
        scrollDeltaRef.current = 0;
      }
    },
    [
      embedded,
      headerTitleModeStore,
      insets.bottom,
      insets.top,
      setHeaderTitleHidden,
      syncHeaderBackdropVisibility,
      useFrostedIosHeader,
    ],
  );

  const handleTopicScrollToTop = useCallback(() => {
    if (embedded) return;
    scrollDeltaRef.current = 0;
    isScrolledPastTopRef.current = false;
    headerTitleModeStore.setShowTopicTitle(false);
    setHeaderTitleHidden(false);
    syncHeaderBackdropVisibility();
  }, [embedded, headerTitleModeStore, setHeaderTitleHidden, syncHeaderBackdropVisibility]);

  const headerTitleText = topic?.node?.title || '主题详情';
  const topicTitleText = topic?.title;
  const renderHeaderTitle = useCallback(
    () => (
      <TopicHeaderTitle
        nodeTitle={headerTitleText}
        topicTitle={topicTitleText}
        color={colors.textPrimary}
        visibility={headerTitleVisibility}
        modeStore={headerTitleModeStore}
      />
    ),
    [colors.textPrimary, headerTitleModeStore, headerTitleText, headerTitleVisibility, topicTitleText],
  );

  const isCollected = Boolean(actionState?.isCollected);
  const isTopicThanked = Boolean(actionState?.isThanked);
  const thankedReplySet = useMemo(
    () => new Set(actionState?.thankedReplyIds ?? []),
    [actionState?.thankedReplyIds],
  );

  const replies = useMemo<Reply[]>(
    () =>
      (repliesData?.pages.flatMap((p) => p.items) ?? []).filter(
        (item) => !isReplyHidden(item.id) && !isUserBlocked(item.member.username),
      ),
    [repliesData, isReplyHidden, isUserBlocked],
  );

  const opUsername = topic?.member?.username;
  // 只看楼主时统一按平铺显示：引用 / 树状依赖完整列表的下标，筛选后会错位
  const effectiveDisplayMode: ReplyDisplayMode = opOnly ? 'flat' : replyDisplayMode;

  const visibleReplies = useMemo<Reply[]>(() => {
    if (!opOnly) return replies;
    const opLower = opUsername?.toLowerCase();
    return replies.filter(
      (item) =>
        Boolean(item.isPoster) ||
        Boolean(opLower && item.member.username.toLowerCase() === opLower),
    );
  }, [opOnly, opUsername, replies]);

  const quotedRepliesMap = useMemo(
    () =>
      effectiveDisplayMode === 'quote' ? buildReplyQuotesMap(replies, topic?.member?.username) : null,
    [effectiveDisplayMode, replies, topic?.member?.username],
  );

  const threadBundle = useMemo(
    () =>
      effectiveDisplayMode === 'thread'
        ? buildReplyThreadRows(replies, topic?.member?.username, collapsedThreadIds)
        : null,
    [effectiveDisplayMode, replies, topic?.member?.username, collapsedThreadIds],
  );

  const displayRows = useMemo<DisplayRow[]>(() => {
    if (effectiveDisplayMode === 'thread' && threadBundle) {
      return threadBundle.rows.map((r) => ({
        reply: r.reply,
        floor: r.floor,
        threadRow: r,
      }));
    }
    return visibleReplies.map((r, idx) => ({
      reply: r,
      floor: r.floor ?? idx + 1,
    }));
  }, [visibleReplies, effectiveDisplayMode, threadBundle]);

  const handleToggleThreadCollapse = useCallback((replyId: number) => {
    setCollapsedThreadIds((prev) => {
      const next = new Set(prev);
      if (next.has(replyId)) {
        next.delete(replyId);
      } else {
        next.add(replyId);
      }
      return next;
    });
  }, []);

  const listExtraData = useMemo(
    () => ({
      actionState,
      replyDisplayMode: effectiveDisplayMode,
      highlightedReplyId,
      quotedRepliesMap,
      collapsedThreadIds,
      currentUsername: webSession?.username,
    }),
    [
      actionState,
      effectiveDisplayMode,
      highlightedReplyId,
      quotedRepliesMap,
      collapsedThreadIds,
      webSession?.username,
    ],
  );

  const handleSelectReplyMode = useCallback(
    (nextMode: ReplyDisplayMode) => {
      if (nextMode === replyDisplayMode) return;
      setReplyDisplayMode(nextMode);
    },
    [replyDisplayMode, setReplyDisplayMode],
  );

  const handlePressQuotedReply = useCallback((quoted: QuotedReply) => {
    listRef.current?.scrollToIndex({
      index: quoted.listIndex,
      animated: true,
      viewPosition: 0.2,
    });
    setHighlightedReplyId(quoted.reply.id);
    if (highlightTimerRef.current) {
      clearTimeout(highlightTimerRef.current);
    }
    highlightTimerRef.current = setTimeout(() => {
      setHighlightedReplyId((curr) => (curr === quoted.reply.id ? null : curr));
    }, 1400);
  }, []);

  // MARK: 跳到楼层 / 恢复阅读位置
  // 目标楼层可能在还没加载的页里：记下待跳转目标，每次列表数据变化后再尝试一次，
  // 找不到就继续加载下一页，直到找到或没有更多页。
  const pendingJumpRef = useRef<PendingJump | null>(null);
  const positionTrackingTopicRef = useRef<number | null>(null);
  const restoreCheckedTopicRef = useRef<number | null>(null);
  const lastSavedFloorRef = useRef<number | null>(null);
  const currentTopicIdRef = useRef(topicId);
  const opOnlyAutoFetchesRef = useRef(0);

  useEffect(() => {
    currentTopicIdRef.current = topicId;
    pendingJumpRef.current = null;
    positionTrackingTopicRef.current = null;
    lastSavedFloorRef.current = null;
  }, [topicId]);

  const flashHighlightReply = useCallback((replyId: number) => {
    setHighlightedReplyId(replyId);
    if (highlightTimerRef.current) {
      clearTimeout(highlightTimerRef.current);
    }
    highlightTimerRef.current = setTimeout(() => {
      setHighlightedReplyId((curr) => (curr === replyId ? null : curr));
    }, 1400);
  }, []);

  const resolvePendingJump = useCallback(() => {
    const pending = pendingJumpRef.current;
    if (!pending) return;
    const finish = () => {
      pendingJumpRef.current = null;
      if (pending.reason === 'restore') {
        positionTrackingTopicRef.current = topicId;
      }
    };

    if (pending.floor <= 0) {
      finish();
      listRef.current?.scrollToOffset({ offset: 0, animated: pending.reason === 'user' });
      return;
    }

    const index = displayRows.findIndex((row) => row.floor >= pending.floor);
    if (index >= 0) {
      const target = displayRows[index];
      finish();
      listRef.current?.scrollToIndex({
        index,
        animated: pending.reason === 'user',
        viewPosition: 0.08,
      });
      flashHighlightReply(target.reply.id);
      if (pending.reason === 'restore') {
        toastSuccess(`已回到上次读到的 #${target.floor}`, { iosIcon: 'bookmark.fill' });
      } else if (target.floor !== pending.floor) {
        toastSuccess(
          opOnly ? `已跳到楼主的 #${target.floor}` : `#${pending.floor} 不可见，已跳到 #${target.floor}`,
        );
      }
      return;
    }

    if (hasNextPage && !repliesError) {
      if (isFetchingNextPage) return;
      if (pending.fetches < MAX_JUMP_PAGE_FETCHES) {
        pending.fetches += 1;
        void fetchNextPage({ cancelRefetch: false });
        return;
      }
    }

    finish();
    if (pending.reason === 'user') {
      if (displayRows.length > 0) {
        listRef.current?.scrollToIndex({
          index: displayRows.length - 1,
          animated: true,
          viewPosition: 0.08,
        });
      }
      toastError(`没有找到 #${pending.floor}`, opOnly ? '楼主没有更后面的回复' : '已跳到最后一楼');
    }
  }, [
    displayRows,
    fetchNextPage,
    flashHighlightReply,
    hasNextPage,
    isFetchingNextPage,
    opOnly,
    repliesError,
    topicId,
  ]);

  useEffect(() => {
    if (!pendingJumpRef.current) return;
    const frame = requestAnimationFrame(resolvePendingJump);
    return () => cancelAnimationFrame(frame);
  }, [resolvePendingJump]);

  const requestJumpToFloor = useCallback(
    (floor: number, reason: PendingJump['reason']) => {
      pendingJumpRef.current = { floor, reason, fetches: 0 };
      requestAnimationFrame(resolvePendingJump);
    },
    [resolvePendingJump],
  );

  const handlePromptJumpToFloor = useCallback(() => {
    void Haptics.selectionAsync();
    promptFloor({
      onSubmit: (floor) => requestJumpToFloor(floor, 'user'),
    });
  }, [promptFloor, requestJumpToFloor]);

  const handleToggleOpOnly = useCallback(() => {
    void Haptics.selectionAsync();
    opOnlyAutoFetchesRef.current = 0;
    const next = !opOnly;
    setOpOnly(next);
    toastSuccess(next ? '只看楼主' : '已显示全部回复', {
      iosIcon: next ? 'person.fill' : 'person.2.fill',
    });
    listRef.current?.scrollToOffset({ offset: 0, animated: false });
  }, [opOnly]);

  // 只看楼主：筛选后太少时自动往后加载，直到够一屏或已到最后一页
  useEffect(() => {
    if (!opOnly || !hasNextPage || isFetchingNextPage || repliesError) return;
    if (displayRows.length >= OP_ONLY_MIN_ROWS) return;
    if (opOnlyAutoFetchesRef.current >= OP_ONLY_MAX_AUTO_FETCHES) return;
    opOnlyAutoFetchesRef.current += 1;
    void fetchNextPage({ cancelRefetch: false });
  }, [opOnly, hasNextPage, isFetchingNextPage, repliesError, displayRows.length, fetchNextPage]);

  // 首次加载出回复后，检查是否有上次的阅读位置
  const hasFirstReplies = replies.length > 0;
  useEffect(() => {
    if (!topic || isTopicPreview || topic.id !== topicId || isTopicModerated) return;
    if (!hasFirstReplies) return;
    if (restoreCheckedTopicRef.current === topicId) return;
    restoreCheckedTopicRef.current = topicId;
    const targetTopicId = topicId;
    void getReadingPosition(accountKey, targetTopicId).then((floor) => {
      if (currentTopicIdRef.current !== targetTopicId) return;
      if (floor && floor > 1) {
        requestJumpToFloor(floor, 'restore');
      } else {
        positionTrackingTopicRef.current = targetTopicId;
      }
    });
  }, [
    accountKey,
    hasFirstReplies,
    isTopicModerated,
    isTopicPreview,
    requestJumpToFloor,
    topic,
    topicId,
  ]);

  // 记录当前屏幕顶部的楼层；回到前两楼视为从头读，清除记录
  const handleViewableItemsChanged = useCallback(
    ({ viewableItems }: OnViewableItemsChangedInfo<DisplayRow>) => {
      if (positionTrackingTopicRef.current !== topicId || pendingJumpRef.current) return;
      let topFloor: number | null = null;
      for (const token of viewableItems) {
        const row = token.item;
        if (!token.isViewable || !row) continue;
        if (topFloor === null || row.floor < topFloor) {
          topFloor = row.floor;
        }
      }
      if (topFloor === null) return;
      const floorToSave = topFloor <= 1 ? 0 : topFloor;
      if (lastSavedFloorRef.current === floorToSave) return;
      lastSavedFloorRef.current = floorToSave;
      saveReadingPosition(accountKey, topicId, floorToSave);
    },
    [accountKey, topicId],
  );

  // MARK: 帖内查找 / 目录
  const buildSearchableFloors = useCallback((): SearchableFloor[] => {
    const floors: SearchableFloor[] = [];
    if (topic) {
      floors.push({
        floor: 0,
        text: `${topic.title ?? ''}\n${topic.content || topic.contentRendered || ''}`,
        author: topic.member?.username,
      });
    }
    for (const row of displayRows) {
      floors.push({
        floor: row.floor,
        text: row.reply.rawMarkdown || row.reply.content || row.reply.contentRendered || '',
        author: row.reply.member.username,
      });
    }
    return floors;
  }, [displayRows, topic]);

  const findMatches = useMemo(
    () => (findState ? findInFloors(buildSearchableFloors(), findState.query) : []),
    [buildSearchableFloors, findState],
  );
  const activeFindMatch = findState ? findMatches[findState.index] : undefined;

  const goToFindMatch = useCallback(
    (nextIndex: number) => {
      if (!findState || findMatches.length === 0) return;
      const index = (nextIndex + findMatches.length) % findMatches.length;
      setFindState({ query: findState.query, index });
      requestJumpToFloor(findMatches[index].floor, 'user');
    },
    [findMatches, findState, requestJumpToFloor],
  );

  const handleOpenFind = useCallback(() => {
    void Haptics.selectionAsync();
    promptText({
      title: '帖内查找',
      message: hasNextPage ? '在已加载的楼层中查找' : undefined,
      placeholder: '关键词或用户名',
      defaultValue: findState?.query,
      confirmLabel: '查找',
      onSubmit: (query) => {
        const matches = findInFloors(buildSearchableFloors(), query);
        setFindState({ query, index: 0 });
        if (matches.length > 0) {
          requestJumpToFloor(matches[0].floor, 'user');
        }
      },
    });
  }, [buildSearchableFloors, findState?.query, hasNextPage, promptText, requestJumpToFloor]);

  const handleShowOutline = useCallback(() => {
    void Haptics.selectionAsync();
    const headings = extractOutline(topic?.content, topic?.contentRendered);
    const minLevel = headings.reduce((min, h) => Math.min(min, h.level), 6);
    const opLower = opUsername?.toLowerCase();
    const opRows = displayRows
      .filter(
        (row) =>
          row.reply.isPoster ||
          Boolean(opLower && row.reply.member.username.toLowerCase() === opLower),
      )
      .slice(0, 15);
    const options = [
      ...headings.map((heading) => ({
        label: formatOutlineLabel(heading, minLevel),
        onPress: () => requestJumpToFloor(0, 'user'),
      })),
      ...opRows.map((row) => {
        const excerpt = toPlainText(row.reply.rawMarkdown || row.reply.content || '').slice(0, 18);
        return {
          label: `#${row.floor} 楼主补充：${excerpt || '（图片或附件）'}`,
          onPress: () => requestJumpToFloor(row.floor, 'user'),
        };
      }),
    ];
    if (options.length === 0) {
      toastInfo('没有可用的目录', '主楼没有标题，已加载的回复里也没有楼主补充');
      return;
    }
    showActionMenu(
      '目录',
      headings.length > 0 ? '主楼标题会跳到主楼开头' : undefined,
      options,
    );
  }, [displayRows, opUsername, requestJumpToFloor, topic?.content, topic?.contentRendered]);

  const readingMenuOptions = useMemo(
    () => [
      { label: '跳到楼层…', onPress: handlePromptJumpToFloor },
      { label: '帖内查找…', onPress: handleOpenFind },
      { label: '目录', onPress: handleShowOutline },
      { label: opOnly ? '显示全部回复' : '只看楼主', onPress: handleToggleOpOnly },
    ],
    [handleOpenFind, handlePromptJumpToFloor, handleShowOutline, handleToggleOpOnly, opOnly],
  );

  const hasBody = Boolean(topic?.content?.trim() || topic?.contentRendered?.trim());

  const collapseComposer = () => {
    replySelectionRef.current = null;
    setStickerPanelOpen(false);
    setComposerOpen(false);
  };

  // 关闭回复框时默认保留草稿；用户也可以选择直接删除
  const handleCloseComposer = () => {
    if (!replyText.trim()) {
      setReplyText('');
      collapseComposer();
      return;
    }
    Alert.alert('关闭回复框', '回复内容已自动保存为草稿，下次打开此主题时会恢复。', [
      { text: '继续编辑', style: 'cancel' },
      { text: '保留草稿', onPress: collapseComposer },
      {
        text: '删除草稿',
        style: 'destructive',
        onPress: () => {
          setReplyText('');
          void clearReplyDraft(accountKey, topicId);
          collapseComposer();
        },
      },
    ]);
  };

  const handleOpenComposer = () => {
    if (!hasWebSession) {
      promptWebLoginForAction('发表回复');
      return;
    }
    setComposerOpen(true);
  };

  const handleReplyToUser = (username: string, floor?: number) => {
    if (!hasWebSession) {
      promptWebLoginForAction('发表回复');
      return;
    }
    const pageNum =
      floor && floor > 0 ? Math.max(1, Math.ceil(floor / (topic?.commentsPerPage ?? 10))) : 1;
    const mention =
      floor && floor > 0
        ? `@${username} [#${floor}](https://www.nodeseek.com/post-${topicId}-${pageNum}#${floor}) `
        : `@${username} `;
    setReplyText((prev) => {
      const marker = floor && floor > 0 ? `[#${floor}](` : `@${username} `;
      return prev.includes(marker) ? prev : `${prev}${mention}`;
    });
    if (!composerOpen) {
      setComposerOpen(true);
    } else {
      inputRef.current?.focus();
    }
  };

  const {
    topicMenu,
    topicAuthorName,
    isSelfTopicAuthor,
    handleOpenEditReply,
    handleOpenEditTopic,
    handleSubmitEdit,
    handleTopicMore,
    handleShareTopic,
    handleCopyTopicLink,
    handleOpenTopicInBrowser,
    handleHideCurrentTopic,
    handleReportTopicWithReason,
    handleBlockTopicAuthor,
    handleReplyMore,
    handleCopyReplyContent,
    handleReportReplyWithReason,
    handleBlockReplyAuthor,
    handleToggleFavorite,
    handleThankTopic,
    handleThankReply,
  } = useTopicActions({
    topicId,
    topic,
    actionState,
    colors,
    hasWebSession,
    webSession,
    editTarget,
    setEditTarget,
    isCollected,
    isTopicThanked,
    thankedReplySet,
    isSelfReply,
    handleLeaveTopic,
    handleReplyToUser,
    refetchTopic,
    refetchReplies,
    hideTopic,
    hideReply,
    blockUser,
    editTopicMutation,
    editReplyMutation,
    toggleFavoriteMutation,
    thankTopicMutation,
    thankReplyMutation,
    readingMenuOptions,
  });

  const submitReplyNow = async (trimmed: string) => {
    if (submittingReplyRef.current || createReplyMutation.isPending) return;
    submittingReplyRef.current = true;
    try {
      await createReplyMutation.mutateAsync(trimmed);
      setReplyText('');
      void clearReplyDraft(accountKey, topicId);
      replySelectionRef.current = null;
      setStickerPanelOpen(false);
      setComposerOpen(false);
      Keyboard.dismiss();
      toastSuccess('回复已发布', {
        iosIcon: 'bubble.left.fill',
        iosIconColor: colors.brand,
      });
    } catch (err) {
      if (
        err instanceof NodeSeekApiError &&
        (err.code === 'CHALLENGE_REQUIRED' || err.code === 'UNAUTHORIZED')
      ) {
        Alert.alert('需要验证登录态', err.message, [
          { text: '取消', style: 'cancel' },
          { text: '前往验证', onPress: () => router.push('/web-signin') },
        ]);
      } else {
        toastError('回复失败', err instanceof Error ? err.message : '请稍后重试');
      }
    } finally {
      submittingReplyRef.current = false;
    }
  };

  const handleSubmitReply = async () => {
    if (submittingReplyRef.current || createReplyMutation.isPending) return;
    const trimmed = replyText.trim();
    if (!trimmed) return;
    if (!hasWebSession) {
      promptWebLoginForAction('发表回复');
      return;
    }

    if (!eulaAccepted) {
      promptEulaConsent(
        () => {
          void acceptEula().then(() => submitReplyNow(trimmed));
        },
        () => {
          router.push({ pathname: '/legal', params: { tab: 'terms' } });
        },
      );
      return;
    }

    await submitReplyNow(trimmed);
  };

  const handleOpenMember = (username?: string) => {
    if (!username) return;
    router.push({ pathname: '/member/[username]', params: { username } });
  };

  const headerComponent = topic ? (
    <TopicHeader
      topic={topic}
      colors={colors}
      typography={typography}
      isSelfTopic={isSelfTopic}
      hasBody={hasBody}
      isTopicPreview={isTopicPreview}
      isTopicPaused={isTopicPaused}
      useFrostedIosHeader={useFrostedIosHeader}
      replyDisplayMode={replyDisplayMode}
      onTitleLayout={embedded ? undefined : handleTopicTitleLayout}
      onOpenMember={handleOpenMember}
      onOpenEditTopic={handleOpenEditTopic}
      onSelectReplyMode={handleSelectReplyMode}
    />
  ) : null;

  const showInlineBottomBar = !isTopicModerated && (!isDuo || embedded || composerOpen);

  const mainBody = (
    <>
      {isTopicModerated ? (
        <EmptyState
          icon="eye-off-outline"
          title={isAuthorBlocked ? '已屏蔽该作者' : '已隐藏该主题'}
          description={
            isAuthorBlocked
              ? '你已屏蔽该主题作者，相关内容已从界面中隐藏。可在「设置 → 屏蔽管理」中取消屏蔽。'
              : '你已隐藏或举报该主题，相关内容已从界面中隐藏。可在「设置 → 屏蔽管理」中恢复显示。'
          }
          actionLabel={embedded && !onEmbeddedBack ? undefined : '返回'}
          onAction={embedded && !onEmbeddedBack ? undefined : handleLeaveTopic}
        />
      ) : isLoadingTopic && !topic ? (
        <EmptyState loading title="正在加载主题..." />
      ) : topicError && !topic ? (
        <EmptyState
          icon="cloud-offline-outline"
          title="加载主题失败"
          description={topicError instanceof Error ? topicError.message : '请稍后重试'}
          actionLabel="重试"
          onAction={() => void refetchTopic()}
        />
      ) : (
        <LegendList
          key={topicId}
          ref={listRef}
          data={displayRows}
          extraData={listExtraData}
          keyExtractor={(item) => `${effectiveDisplayMode}-${item.reply.id}`}
          maintainVisibleContentPosition={effectiveDisplayMode === 'thread'}
          onViewableItemsChanged={handleViewableItemsChanged}
          viewabilityConfig={VIEWABILITY_CONFIG}
          estimatedItemSize={96}
          recycleItems
          contentInsetAdjustmentBehavior={embedded ? 'never' : 'automatic'}
          keyboardDismissMode="interactive"
          keyboardShouldPersistTaps="handled"
          onScroll={embedded ? undefined : handleTopicScroll}
          onScrollBeginDrag={embedded ? undefined : handleTopicScrollBeginDrag}
          onScrollToTop={embedded ? undefined : handleTopicScrollToTop}
          scrollEventThrottle={embedded ? undefined : 16}
          ListHeaderComponent={headerComponent}
          contentContainerStyle={[
            styles.listContent,
            useLiquidGlass && showInlineBottomBar
              ? { paddingBottom: Math.max(insets.bottom, spacing.md) + (composerOpen ? 120 : 76) }
              : null,
          ]}
          refreshControl={refreshControl}
          renderItem={({ item }) => (
            <ReplyItem
              reply={item.reply}
              floor={item.floor}
              isOp={Boolean(
                topic?.member?.username && item.reply.member.username === topic.member.username,
              )}
              isThanked={Boolean(item.reply.thanked) || thankedReplySet.has(item.reply.id)}
              thanksCount={Math.max(
                item.reply.thanks ?? 0,
                actionState?.replyThanksMap?.[item.reply.id] ?? 0,
              )}
              quotedReplies={quotedRepliesMap?.get(item.reply.id)}
              threadRow={item.threadRow}
              onToggleThreadCollapse={handleToggleThreadCollapse}
              isHighlighted={highlightedReplyId === item.reply.id}
              onPressQuotedReply={handlePressQuotedReply}
              onReplyToUser={handleReplyToUser}
              onThankReply={handleThankReply}
              canEdit={isSelfReply(item.reply) && !topic?.isLocked}
              isSelf={isSelfReply(item.reply)}
              onEditReply={handleOpenEditReply}
              onPressMember={handleOpenMember}
              onMore={handleReplyMore}
              onCopyReply={handleCopyReplyContent}
              onReportReply={handleReportReplyWithReason}
              onBlockAuthor={handleBlockReplyAuthor}
              onLongPress={handleReplyMore}
            />
          )}
          onEndReached={() => {
            if (hasNextPage && !isFetchingNextPage && !isRefetchingReplies && !repliesError) {
              void fetchNextPage({ cancelRefetch: false });
            }
          }}
          onEndReachedThreshold={1}
          ListEmptyComponent={
            isLoadingReplies ? (
              <EmptyState loading title="正在加载回复..." />
            ) : repliesError ? (
              <EmptyState
                icon="cloud-offline-outline"
                title="加载回复失败"
                description={repliesError instanceof Error ? repliesError.message : '请稍后重试'}
                actionLabel="重试"
                onAction={() => void refetchReplies()}
              />
            ) : opOnly && replies.length > 0 ? (
              hasNextPage ? (
                <EmptyState loading title="正在查找楼主的回复..." />
              ) : (
                <EmptyState
                  icon="person-outline"
                  title="楼主没有回复"
                  actionLabel="显示全部回复"
                  onAction={handleToggleOpOnly}
                />
              )
            ) : (
              <EmptyState icon="chatbubble-outline" title="暂无回复" description="来抢占沙发吧" />
            )
          }
          ListFooterComponent={
            <ListFooter
              isLoadingMore={isFetchingNextPage}
              hasMore={Boolean(hasNextPage)}
              hasItems={displayRows.length > 0}
              endLabel={opOnly ? '已加载楼主的全部回复' : '已加载全部回复'}
            />
          }
        />
      )}

      {findState && !composerOpen ? (
        <TopicFindBar
          colors={colors}
          query={findState.query}
          index={findState.index}
          total={findMatches.length}
          floor={activeFindMatch?.floor}
          excerpt={activeFindMatch?.excerpt}
          hasMorePages={Boolean(hasNextPage)}
          isLoadingMore={isFetchingNextPage}
          bottomOffset={bottomSafeInset + 72}
          onPrev={() => goToFindMatch(findState.index - 1)}
          onNext={() => goToFindMatch(findState.index + 1)}
          onEdit={handleOpenFind}
          onLoadMore={() => void fetchNextPage({ cancelRefetch: false })}
          onClose={() => setFindState(null)}
        />
      ) : null}

      {/* Bottom action / reply bar: shows compact Reply + Favorite + Thank until user taps Reply */}
      {showInlineBottomBar ? (
        <TopicComposerBar
          colors={colors}
          useLiquidGlass={useLiquidGlass}
          glassColorScheme={glassColorScheme}
          composerOpen={composerOpen}
          stickerPanelOpen={stickerPanelOpen}
          replyText={replyText}
          isUploadingImage={isUploadingImage}
          isSubmittingReply={createReplyMutation.isPending}
          isCollected={isCollected}
          isTogglingFavorite={toggleFavoriteMutation.isPending}
          isTopicThanked={isTopicThanked}
          isThankingTopic={thankTopicMutation.isPending}
          bottomSafeInset={bottomSafeInset}
          composerAnimatedStyle={composerAnimatedStyle}
          inputRef={inputRef}
          replySelectionRef={replySelectionRef}
          onChangeReplyText={setReplyText}
          hasReplyDraft={Boolean(replyText.trim())}
          onCloseComposer={handleCloseComposer}
          onOpenComposer={handleOpenComposer}
          onFocusInput={() => setStickerPanelOpen(false)}
          onToggleStickerPanel={handleToggleReplyStickerPanel}
          onCloseStickerPanel={() => setStickerPanelOpen(false)}
          onSelectSticker={handleInsertReplySticker}
          onPickAndUploadImage={() => void pickAndUploadImage()}
          onOpenEncodeModal={() => setEncodeModalOpen(true)}
          onSubmitReply={() => void handleSubmitReply()}
          onToggleFavorite={() => void handleToggleFavorite()}
          onThankTopic={handleThankTopic}
        />
      ) : null}
      <Base64EncodeModal
        visible={encodeModalOpen}
        onClose={() => setEncodeModalOpen(false)}
        onConfirm={(encoded) => {
          setReplyText((prev) =>
            prev && !/\s$/.test(prev) ? `${prev} ${encoded}` : `${prev}${encoded}`,
          );
          setTimeout(() => inputRef.current?.focus(), 60);
        }}
      />
      <EditContentModal
        target={editTarget}
        submitting={editReplyMutation.isPending || editTopicMutation.isPending}
        onClose={() => setEditTarget(null)}
        onSubmit={(payload) => void handleSubmitEdit(payload)}
      />
      {topicMenu}
      {floorPromptElement}
    </>
  );

  if (embedded) {
    return (
      <View style={[styles.embeddedRoot, { backgroundColor: colors.canvas }]}>
        <TopicEmbeddedHeader
          topicId={topicId}
          title={topic?.node?.title || '主题详情'}
          colors={colors}
          typography={typography}
          isTopicModerated={isTopicModerated}
          onEmbeddedBack={onEmbeddedBack}
          embeddedBackLabel={embeddedBackLabel}
          onTopicMore={handleTopicMore}
        />
        <View style={styles.embeddedBody}>{mainBody}</View>
      </View>
    );
  }

  return (
    <SafeScreen>
      <Stack.Screen
        options={{
          title: headerTitleText,
          headerTitle: renderHeaderTitle,
          ...(useFrostedIosHeader
            ? {
                headerTransparent: true,
                headerStyle: { backgroundColor: 'transparent' },
                headerShadowVisible: false,
                scrollEdgeEffects: { top: 'hidden' },
              }
            : {}),
        }}
      />
      <TopicToolbars
        colors={colors}
        isTopicModerated={isTopicModerated}
        isDuo={isDuo}
        composerOpen={composerOpen}
        isCollected={isCollected}
        isTogglingFavorite={toggleFavoriteMutation.isPending}
        isTopicThanked={isTopicThanked}
        isThankingTopic={thankTopicMutation.isPending}
        canEditTopic={Boolean(isSelfTopicAuthor && topic && !topic.isLocked)}
        topicAuthorName={topicAuthorName}
        isSelfTopicAuthor={isSelfTopicAuthor}
        onTopicMore={handleTopicMore}
        onEditTopic={handleOpenEditTopic}
        onShareTopic={handleShareTopic}
        onCopyTopicLink={handleCopyTopicLink}
        onOpenTopicInBrowser={handleOpenTopicInBrowser}
        onHideTopic={handleHideCurrentTopic}
        onReportTopic={handleReportTopicWithReason}
        onBlockTopicAuthor={handleBlockTopicAuthor}
        onOpenComposer={handleOpenComposer}
        onToggleFavorite={() => void handleToggleFavorite()}
        onThankTopic={handleThankTopic}
        isOpOnly={opOnly}
        hasReplyDraft={Boolean(replyText.trim())}
        onJumpToFloor={handlePromptJumpToFloor}
        onToggleOpOnly={handleToggleOpOnly}
        onFind={handleOpenFind}
        onShowOutline={handleShowOutline}
      />
      {mainBody}
      {useFrostedIosHeader ? (
        <TopicHeaderBackdrop
          visibility={headerBackdropVisibility}
          isDark={colors.isDark}
          surfaceColor={colors.card}
          height={insets.top + IOS_NAV_BAR_ESTIMATED_HEIGHT + HEADER_BACKDROP_FEATHER_TAIL}
        />
      ) : null}
    </SafeScreen>
  );
}
