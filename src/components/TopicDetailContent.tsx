import {
  LegendList,
  type LegendListRef,
  type OnViewableItemsChangedInfo,
} from '@legendapp/list/react-native';
import Ionicons from '@react-native-vector-icons/ionicons';
import { useQueryClient } from '@tanstack/react-query';
import { isLiquidGlassAvailable } from 'expo-glass-effect';
import * as Haptics from 'expo-haptics';
import { router, Stack, useIsFocused } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  Text,
  View,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { cancelAnimation, Easing, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  useCreateReply,
  useEditReply,
  useEditTopic,
  useDislikeTopic,
  useThankReply,
  useThankTopic,
  useToggleFavoriteTopic,
  useTopicActionState,
  useTopicDetail,
  useTopicReplies,
  invalidatePostPageCache,
  NodeSeekApiError,
  queryKeys,
  type Reply,
  type TopicDetail,
} from '@/api';
import { isChallengeRequiredError, openChallengeVerificationPage } from '@/utils/challengeRecovery';
import { EditContentModal, type EditContentModalTarget } from '@/components/EditContentModal';
import { EmptyState } from '@/components/EmptyState';
import { ListFooter } from '@/components/ListFooter';
import { RefreshFeedbackPill } from '@/components/RefreshFeedbackPill';
import { ReplyItem } from '@/components/ReplyItem';
import { MemberBadgeRefreshContext } from '@/components/UserMetaBadges';
import { TopicLinkContext } from '@/components/rich-content/TopicLinkContext';
import { SafeScreen } from '@/components/SafeScreen';
import { TopicHeaderBackdrop } from '@/components/TopicHeaderBackdrop';
import { createHeaderTitleModeStore, TopicHeaderTitle } from '@/components/TopicHeaderTitle';
import {
  TopicComposerBar,
  type TopicComposerBarHandle,
} from '@/components/topic-detail/TopicComposerBar';
import { TopicEmbeddedHeader } from '@/components/topic-detail/TopicEmbeddedHeader';
import { NewRepliesDivider } from '@/components/topic-detail/NewRepliesDivider';
import { ReadingBanners } from '@/components/topic-detail/ReadingBanners';
import { TopicFindBar } from '@/components/topic-detail/TopicFindBar';
import { TopicHeader } from '@/components/topic-detail/TopicHeader';
import { TopicReactions } from '@/components/topic-detail/TopicReactions';
import { ReactionConfirmModal } from '@/components/topic-detail/ReactionConfirmModal';
import { StardustTransferSheet } from '@/components/StardustTransferSheet';
import { TopicToolbars } from '@/components/topic-detail/TopicToolbars';
import { styles } from '@/components/topic-detail/styles';
import type { DisplayRow } from '@/components/topic-detail/types';
import { hasFreshTopicEntry } from '@/components/topic-detail/freshTopicEntry';
import { useFloorJump } from '@/components/topic-detail/useFloorJump';
import { useFreshTopicEntry } from '@/components/topic-detail/useFreshTopicEntry';
import { useInitialFloorJump } from '@/components/topic-detail/useInitialFloorJump';
import { useNewReplyTail } from '@/components/topic-detail/useNewReplyTail';
import { useInTopicFind } from '@/components/topic-detail/useInTopicFind';
import { useOpOnlyAutoLoad, useOpOnlyFilter } from '@/components/topic-detail/useOpOnlyFilter';
import { useReadingPosition } from '@/components/topic-detail/useReadingPosition';
import { useReplyHighlight } from '@/components/topic-detail/useReplyHighlight';
import { useReadingProgress } from '@/components/topic-detail/useReadingProgress';
import { useReplyTreePrefetch } from '@/components/topic-detail/useReplyTreePrefetch';
import { useStableReplyTrees } from '@/components/topic-detail/useStableReplyTrees';
import {
  promptWebLoginForAction,
  useTopicActions,
} from '@/components/topic-detail/useTopicActions';
import { useDuo } from '@/hooks/useDuo';
import { useFloorPrompt } from '@/hooks/useFloorPrompt';
import { useIosHeaderInset } from '@/hooks/useIosHeaderInset';
import { usePullToRefresh } from '@/hooks/usePullToRefresh';
import { prewarmNodeSeekActionPage } from '@/services/nodeseekWebActionBridge';
import { useAuth } from '@/store/AuthProvider';
import { useBrowsingHistoryActions } from '@/store/BrowsingHistoryProvider';
import { useModeration } from '@/store/ModerationProvider';
import { useAppTheme, type ReplyDisplayMode } from '@/theme/ThemeProvider';
import { spacing } from '@/theme/tokens';
import { promptEulaConsent } from '@/utils/moderationActions';
import { getReplyCardEdges } from '@/utils/replyCardLayout';
import { extractQueryDataIds } from '@/utils/refreshResult';
import { isUnconfirmedSubmission } from '@/utils/submissionOutcome';
import { toastError, toastInfo, toastSuccess } from '@/utils/toast';
import { orderReplyRows } from '@/utils/replyOrder';
import { mergeReplyPages } from '@/utils/mergeReplyPages';

const HEADER_HIDE_OFFSET = 36;
const HEADER_SHOW_TOP_OFFSET = 24;
const HEADER_HIDE_DELTA = 12;
const HEADER_SHOW_DELTA = 16;
const HEADER_FADE_DURATION_MS = 200;
const DEFAULT_TOPIC_TITLE_BOTTOM_OFFSET = 96;
const HEADER_TITLE_SWITCH_HYSTERESIS = 16;
const HEADER_BACKDROP_SHOW_OFFSET = 16;
const HEADER_BACKDROP_HIDE_OFFSET = 8;
const HEADER_BACKDROP_FEATHER_TAIL = 36;
const VIEWABILITY_CONFIG = { viewAreaCoveragePercentThreshold: 10, minimumViewTime: 0 };

function computeInitialAnchorPage(floor: number | null | undefined, perPage = 10): number {
  if (!floor || floor <= perPage) return 1;
  return Math.max(1, Math.ceil(floor / perPage));
}

export interface TopicDetailContentProps {
  topicId: number;
  /** 打开后要定位到的楼层（例如搜索框粘贴的带楼层链接）；走跳楼层逻辑。 */
  initialFloor?: number | null;
  /** Render inside the right pane of iPhone Duo split view (no Stack.Screen / outer SafeScreen). */
  embedded?: boolean;
  /** Optional back handler when drilled down inside an embedded split pane (e.g. Nodes -> Node -> Topic). */
  onEmbeddedBack?: () => void;
  embeddedBackLabel?: string;
}

export function TopicDetailContent({
  topicId,
  initialFloor = null,
  embedded = false,
  onEmbeddedBack,
  embeddedBackLabel,
}: TopicDetailContentProps) {
  const { colors, typography, viewMode, replyDisplayMode, setReplyDisplayMode } = useAppTheme();
  const queryClient = useQueryClient();
  const isFocused = useIsFocused();
  const { hasWebSession, webSession, accountKey, isAuthenticated, isHydrated } = useAuth();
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
  const frostedHeaderInset = useIosHeaderInset(useFrostedIosHeader);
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
  const [anchorPage, setAnchorPage] = useState(() => computeInitialAnchorPage(initialFloor));
  const [reverseReplies, setReverseReplies] = useState(false);
  const [composerOpen, setComposerOpen] = useState(false);
  const [reactionConfirmation, setReactionConfirmation] = useState<{
    topicId: number;
    accountKey: string;
    message: string;
    onConfirm: () => void;
  } | null>(null);
  const [transferTarget, setTransferTarget] = useState<{
    topicId: number;
    uid: number;
    username: string;
    avatar?: string;
    accountKey: string;
  } | null>(null);
  const [hasReplyDraft, setHasReplyDraft] = useState(false);
  const [replyBarExpanded, setReplyBarExpanded] = useState(false);
  const replyBarExpandedRef = useRef(false);
  const replyScrollAnchorYRef = useRef<number | null>(null);
  const [editTarget, setEditTarget] = useState<EditContentModalTarget | null>(null);
  const [collapsedThreadIds, setCollapsedThreadIds] = useState<Set<number>>(() => new Set());
  const [replyJumpTick, setReplyJumpTick] = useState(0);
  const [retryJump, setRetryJump] = useState<{ floor: number; seq: number } | null>(null);
  const [dismissedJumpError, setDismissedJumpError] = useState<number | null>(null);
  const [retryingJump, setRetryingJump] = useState(false);
  const pendingReplyJumpRef = useRef<{ topicId: number; floor: number } | null>(null);
  const activeTopicIdRef = useRef(topicId);
  const { promptFloor, promptText, floorPromptElement } = useFloorPrompt();

  const updateReplyBarExpanded = useCallback((next: boolean) => {
    if (replyBarExpandedRef.current === next) return;
    replyBarExpandedRef.current = next;
    setReplyBarExpanded(next);
  }, []);

  if (prevTopicId !== topicId) {
    setPrevTopicId(topicId);
    setAnchorPage(computeInitialAnchorPage(initialFloor));
    setReverseReplies(false);
    setComposerOpen(false);
    setReactionConfirmation(null);
    setHasReplyDraft(false);
    setReplyBarExpanded(false);
    setEditTarget(null);
    setCollapsedThreadIds(new Set());
    setRetryJump(null);
    setDismissedJumpError(null);
    setRetryingJump(false);
  }
  const composerRef = useRef<TopicComposerBarHandle>(null);
  const listRef = useRef<LegendListRef>(null);
  const headerHeightRef = useRef(0);
  const [headerMeasurement, setHeaderMeasurement] = useState<{ topicId: number } | null>(null);
  const recordReadingAtYRef = useRef<((scrolledY: number) => void) | null>(null);
  const cancelJumpSnapRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    activeTopicIdRef.current = topicId;
    pendingReplyJumpRef.current = null;
    headerHeightRef.current = 0;
    replyBarExpandedRef.current = false;
    replyScrollAnchorYRef.current = null;
  }, [topicId]);
  const { opOnly, toggleOpOnly } = useOpOnlyFilter(topicId, listRef);
  const { highlightedReplyId, flashHighlightReply } = useReplyHighlight(topicId);
  const submittingReplyRef = useRef(false);
  const recordedTopicIdRef = useRef<number | null>(null);

  // 仅在用户真正点开回复输入框时才在后台 WebView 预热当前帖子页，避免每次读帖都产生双倍 HTML + 静态资源请求导致 429 限流
  useEffect(() => {
    if (composerOpen && hasWebSession && topicId > 0) {
      prewarmNodeSeekActionPage(`/post-${topicId}-1`);
    }
  }, [composerOpen, hasWebSession, topicId]);

  useEffect(() => {
    listRef.current?.scrollToOffset({ offset: 0, animated: false });
  }, [topicId]);

  const bottomSafeInset = Math.max(insets.bottom, spacing.sm);
  const freshEntry = useFreshTopicEntry(
    queryClient,
    topicId,
    accountKey,
    isAuthenticated,
    isHydrated,
    anchorPage,
  );
  const entryReady = freshEntry.ready && isFocused;
  const showCachedEntry = isFocused && (entryReady || freshEntry.canShowCached);

  const {
    data: cachedTopic,
    isLoading: isLoadingTopic,
    isFetching: isFetchingTopic,
    isPlaceholderData: isTopicPreview,
    isPaused: isTopicPaused,
    error: topicError,
    refetch: refetchTopic,
  } = useTopicDetail(topicId, entryReady);
  const topic = showCachedEntry ? cachedTopic : undefined;

  const {
    data: cachedRepliesData,
    isLoading: isLoadingReplies,
    isFetching: isFetchingReplies,
    isRefetching: isRefetchingReplies,
    isFetchingNextPage,
    isFetchingPreviousPage,
    hasNextPage,
    hasPreviousPage,
    error: repliesError,
    refetch: refetchReplies,
    fetchNextPage,
    fetchPreviousPage,
  } = useTopicReplies(topicId, anchorPage, entryReady);
  const repliesData = showCachedEntry ? cachedRepliesData : undefined;
  useNewReplyTail({
    topicId,
    anchorPage,
    pages: repliesData?.pages,
    isRefetching: isRefetchingReplies,
    isFetching: isFetchingReplies,
    hasNextPage: Boolean(hasNextPage),
    error: repliesError,
    fetchNextPage,
  });

  const firstLoadedPage = repliesData?.pages[0]?.page ?? anchorPage;
  const lastLoadedPage = repliesData?.pages[repliesData.pages.length - 1]?.page ?? firstLoadedPage;

  const createReplyMutation = useCreateReply(topicId);
  const editReplyMutation = useEditReply(topicId);
  const editTopicMutation = useEditTopic(topicId);
  const { data: cachedActionState, refetch: refetchActionState } = useTopicActionState(
    topicId,
    entryReady,
  );
  const actionState = showCachedEntry ? cachedActionState : undefined;
  const toggleFavoriteMutation = useToggleFavoriteTopic(topicId);
  const thankTopicMutation = useThankTopic(topicId);
  const dislikeTopicMutation = useDislikeTopic(topicId);
  const dislikePendingRef = useRef(false);
  const thankReplyMutation = useThankReply(topicId);

  const { refreshControl, refreshing, feedback, clearFeedback } = usePullToRefresh({
    onRefresh: async () => {
      invalidatePostPageCache(topicId);
      // Retain the visible pages and UI state while refreshing; inactive anchors
      // are marked stale so they cannot later reuse pre-refresh replies.
      const repliesPrefix = [...queryKeys.topics(), topicId, 'replies'];
      await queryClient.cancelQueries({ queryKey: repliesPrefix });
      await queryClient.invalidateQueries({ queryKey: repliesPrefix, refetchType: 'none' });
      const tasks: Promise<unknown>[] = [refetchTopic(), refetchReplies()];
      if (hasWebSession) {
        tasks.push(refetchActionState());
      }
      const [topicResult, repliesResult] = await Promise.allSettled(tasks);
      return [topicResult, repliesResult];
    },
    getItemIds: () => extractQueryDataIds(repliesData),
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
    [webSession],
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
  const isTopicUnavailable = isTopicModerated || Boolean(topic?.isPrivate);

  useEffect(() => {
    if (isTopicPreview || !topic || topic.id !== topicId || isTopicUnavailable) return;
    if (recordedTopicIdRef.current === topic.id) return;
    recordedTopicIdRef.current = topic.id;
    recordTopicView(topic);
  }, [topic, topicId, isTopicPreview, isTopicUnavailable, recordTopicView]);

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
  }, [topicId, embedded, headerTitleVisibility, headerBackdropVisibility, headerTitleModeStore]);

  const handleTopicTitleLayout = useCallback(
    (event: LayoutChangeEvent) => {
      if (embedded) return;
      const { y, height } = event.nativeEvent.layout;
      if (height > 0) {
        topicTitleBottomYRef.current =
          y + height + (viewMode === 'card' ? styles.topicCard.marginTop : 0);
      }
    },
    [embedded, viewMode],
  );

  const handleTopicScrollBeginDrag = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      cancelJumpSnapRef.current?.();
      if (embedded) return;
      const y = event.nativeEvent.contentOffset.y;
      const expectedRestY = useFrostedIosHeader ? -frostedHeaderInset : 0;
      if (restScrollOffsetYRef.current === null && Math.abs(y - expectedRestY) <= 28) {
        restScrollOffsetYRef.current = y;
      }
      lastScrollYRef.current = y;
      scrollDeltaRef.current = 0;
    },
    [embedded, frostedHeaderInset, useFrostedIosHeader],
  );

  const handleTopicScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
      const y = contentOffset.y;
      const expectedRestY = !embedded && useFrostedIosHeader ? -frostedHeaderInset : 0;
      const restY = (!embedded ? restScrollOffsetYRef.current : null) ?? expectedRestY;
      const topInset = Math.max(0, -restY);
      const scrolledY = y - restY;
      recordReadingAtYRef.current?.(Math.max(0, scrolledY));

      // 1. 底部评论胶囊拉伸/收起：忽略顶部与底部的橡皮筋回弹越界，向上滑阅读正文/评论时拉长成「写评论...」，回顶或大幅下滑时收为圆钮
      const maxScrollableSpan = Math.max(
        0,
        contentSize.height + topInset - layoutMeasurement.height + insets.bottom,
      );
      if (contentSize.height + topInset <= layoutMeasurement.height + 24) {
        replyScrollAnchorYRef.current = 0;
        updateReplyBarExpanded(false);
      } else {
        const clampedScrolledY = Math.min(Math.max(0, scrolledY), maxScrollableSpan);
        if (clampedScrolledY <= 24) {
          replyScrollAnchorYRef.current = clampedScrolledY;
          updateReplyBarExpanded(false);
        } else if (replyScrollAnchorYRef.current === null) {
          replyScrollAnchorYRef.current = clampedScrolledY;
        } else {
          const replyDelta = clampedScrolledY - replyScrollAnchorYRef.current;
          if (!replyBarExpandedRef.current) {
            if (replyDelta >= 32) {
              replyScrollAnchorYRef.current = clampedScrolledY;
              updateReplyBarExpanded(true);
            } else if (replyDelta < 0) {
              replyScrollAnchorYRef.current = clampedScrolledY;
            }
          } else {
            if (replyDelta <= -56) {
              replyScrollAnchorYRef.current = clampedScrolledY;
              updateReplyBarExpanded(false);
            } else if (replyDelta > 0) {
              replyScrollAnchorYRef.current = clampedScrolledY;
            }
          }
        }
      }

      if (embedded) return;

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
      updateReplyBarExpanded,
      useFrostedIosHeader,
    ],
  );

  const handleTopicScrollToTop = useCallback(() => {
    replyScrollAnchorYRef.current = 0;
    updateReplyBarExpanded(false);
    if (embedded) return;
    scrollDeltaRef.current = 0;
    isScrolledPastTopRef.current = false;
    headerTitleModeStore.setShowTopicTitle(false);
    setHeaderTitleHidden(false);
    syncHeaderBackdropVisibility();
  }, [
    embedded,
    headerTitleModeStore,
    setHeaderTitleHidden,
    syncHeaderBackdropVisibility,
    updateReplyBarExpanded,
  ]);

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
    [
      colors.textPrimary,
      headerTitleModeStore,
      headerTitleText,
      headerTitleVisibility,
      topicTitleText,
    ],
  );

  const isCollected = Boolean(actionState?.isCollected);
  const isTopicUpvoted = Boolean(actionState?.isUpvoted ?? topic?.isLiked);
  const isTopicChickenLegged = Boolean(actionState?.isChickenLegged ?? topic?.isChickenLegged);
  const isTopicThanked = isTopicUpvoted || isTopicChickenLegged || Boolean(actionState?.isThanked);
  const thankedReplySet = useMemo(
    () => new Set(actionState?.thankedReplyIds ?? []),
    [actionState?.thankedReplyIds],
  );
  const upvotedReplySet = useMemo(
    () => new Set(actionState?.upvotedReplyIds ?? []),
    [actionState?.upvotedReplyIds],
  );
  const chickenLeggedReplySet = useMemo(
    () => new Set(actionState?.chickenLeggedReplyIds ?? []),
    [actionState?.chickenLeggedReplyIds],
  );

  const replies = useMemo<Reply[]>(() => {
    const rawPages = repliesData?.pages ?? [];
    if (rawPages.length === 0) return [];
    return mergeReplyPages(
      rawPages
        .flatMap((page) => page.items)
        .filter((item) => !isReplyHidden(item.id) && !isUserBlocked(item.member.username)),
    );
  }, [repliesData, isReplyHidden, isUserBlocked]);

  const opUsername = topic?.member?.username;
  // 只看楼主时保留楼层顺序，不构建缺少其他作者的对话树。
  const effectiveDisplayMode: ReplyDisplayMode =
    opOnly || reverseReplies ? 'flat' : replyDisplayMode;

  const visibleReplies = useMemo<Reply[]>(() => {
    if (!opOnly) return replies;
    const opLower = opUsername?.toLowerCase();
    return replies.filter(
      (item) =>
        Boolean(item.isPoster) ||
        Boolean(opLower && item.member.username.toLowerCase() === opLower),
    );
  }, [opOnly, opUsername, replies]);

  const stableTrees = useStableReplyTrees({
    enabled: effectiveDisplayMode === 'thread',
    replies,
    opUsername,
    collapsedIds: collapsedThreadIds,
  });

  const displayRows = useMemo<DisplayRow[]>(() => {
    const usedKeys = new Set<string>();
    const makeUniqueKey = (r: Reply, floor: number, idx: number): string => {
      const base = `${effectiveDisplayMode}-${r.isPinnedCopy ? 'pin' : 'r'}-${r.id}`;
      const key = usedKeys.has(base) ? `${base}-f${floor}-${idx}` : base;
      usedKeys.add(key);
      return key;
    };
    if (effectiveDisplayMode === 'thread') return stableTrees.rows;
    const rows = visibleReplies.map((r, idx) => {
      const floor = r.floor ?? idx + 1;
      return {
        rowKey: makeUniqueKey(r, floor, idx),
        reply: r,
        floor,
      };
    });
    return orderReplyRows(rows, reverseReplies);
  }, [visibleReplies, effectiveDisplayMode, stableTrees.rows, reverseReplies]);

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
      viewMode,
      highlightedReplyId,
      collapsedThreadIds,
      currentUsername: webSession?.username,
    }),
    [
      actionState,
      effectiveDisplayMode,
      viewMode,
      highlightedReplyId,
      collapsedThreadIds,
      webSession?.username,
    ],
  );

  const handleSelectReplyMode = useCallback(
    (nextMode: ReplyDisplayMode) => {
      if (reverseReplies && nextMode === 'thread') {
        setReverseReplies(false);
        setAnchorPage(1);
      }
      if (nextMode === replyDisplayMode) return;
      setReplyDisplayMode(nextMode);
    },
    [replyDisplayMode, reverseReplies, setReplyDisplayMode],
  );

  // MARK: 跳到楼层 / 恢复阅读位置 / 只看楼主 / 帖内查找（逻辑在 topic-detail/ 下的 hooks 中）
  // LegendList 在 iOS contentInsetAdjustmentBehavior="automatic" 下已自动扣除了导航栏安全区 leadingInset，
  // 这里只留 8pt 的顶部呼吸间距，避免重复扣除导航栏高度导致定位偏高一楼。
  const handleJumpToPage = useCallback((targetPage: number) => {
    const safePage = Math.max(1, Math.floor(targetPage));
    setAnchorPage((curr) => (curr === safePage ? curr : safePage));
  }, []);

  const handleToggleOpOnly = useCallback(() => {
    if (reverseReplies) setReverseReplies(false);
    if (!opOnly && anchorPage !== 1) {
      setAnchorPage(1);
    }
    toggleOpOnly();
  }, [anchorPage, opOnly, reverseReplies, toggleOpOnly]);

  const [replyViewportHeight, setReplyViewportHeight] = useState(0);
  const jumpTopOffset = replyViewportHeight > 0 ? Math.round(replyViewportHeight * 0.36) : 12;
  const prepareFloorJump = useCallback(
    (floor: number) => {
      if (
        replies.some((reply) => reply.floor === floor) &&
        !displayRows.some((row) => row.floor === floor)
      ) {
        setCollapsedThreadIds(new Set());
      }
    },
    [displayRows, replies],
  );
  const {
    requestJumpToFloor,
    handlePromptJumpToFloor,
    pendingJumpRef,
    settled,
    activeJump,
    cancelJump,
    clearSnapTimers,
  } = useFloorJump({
    topicId,
    enabled: entryReady,
    listRef,
    displayRows,
    hasNextPage: Boolean(hasNextPage),
    hasPreviousPage: Boolean(hasPreviousPage),
    isFetchingNextPage,
    isFetchingPreviousPage,
    isLoadingReplies,
    firstLoadedPage,
    lastLoadedPage,
    totalPages: topic?.totalPages,
    commentsPerPage: topic?.commentsPerPage,
    repliesError,
    fetchNextPage,
    fetchPreviousPage,
    onJumpToPage: handleJumpToPage,
    opOnly,
    topOffset: jumpTopOffset,
    flashHighlightReply,
    promptFloor,
    onPrepareJump: prepareFloorJump,
  });

  const topicLinkContext = useMemo(
    () => ({
      topicId,
      jumpToFloor: (floor: number) => {
        if (floor === 0) {
          listRef.current?.scrollToOffset({ offset: 0, animated: true });
          return;
        }
        requestJumpToFloor(floor, 'user');
      },
    }),
    [topicId, requestJumpToFloor],
  );

  useEffect(() => {
    if (!retryJump || repliesError || isFetchingReplies) return;
    setDismissedJumpError(retryJump.seq);
    setRetryJump(null);
    requestJumpToFloor(retryJump.floor, 'user');
  }, [retryJump, repliesError, isFetchingReplies, requestJumpToFloor]);

  const handleRetryJump = useCallback(async () => {
    if (!settled || settled.outcome !== 'error' || retryingJump) return;
    const target = { floor: settled.floor, seq: settled.seq };
    setRetryingJump(true);
    try {
      const result = await refetchReplies();
      if (activeTopicIdRef.current !== topicId) return;
      if (result.isError) toastError('重试失败', '请检查网络或完成安全验证后重试');
      else setRetryJump(target);
    } finally {
      if (activeTopicIdRef.current === topicId) setRetryingJump(false);
    }
  }, [refetchReplies, retryingJump, settled, topicId]);

  const handleToggleReverseReplies = useCallback(() => {
    if (reverseReplies) {
      cancelJump();
      setReverseReplies(false);
      setAnchorPage(1);
    } else {
      const lastPage = topic?.totalPages;
      if (isTopicPreview || !lastPage || !Number.isFinite(lastPage)) {
        toastError('回复页数尚未加载', '请稍后再试');
        return;
      }
      cancelJump();
      if (opOnly) toggleOpOnly();
      setReverseReplies(true);
      setAnchorPage(Math.max(1, Math.floor(lastPage)));
    }
    listRef.current?.scrollToOffset({ offset: 0, animated: false });
  }, [cancelJump, isTopicPreview, opOnly, reverseReplies, toggleOpOnly, topic?.totalPages]);

  const { capped: opOnlyCapped, loadMore: loadMoreOpOnly } = useOpOnlyAutoLoad({
    topicId,
    opOnly: opOnly && !isTopicUnavailable,
    rowCount: displayRows.length,
    hasNextPage: Boolean(hasNextPage),
    isFetchingNextPage,
    hasError: Boolean(repliesError),
    fetchNextPage,
  });

  const treePrefetchProgress = useReplyTreePrefetch({
    topicId,
    enabled:
      entryReady &&
      Boolean(topic) &&
      !isTopicPreview &&
      !isTopicUnavailable &&
      effectiveDisplayMode === 'thread' &&
      !activeJump,
    anchorPage,
    lastLoadedPage: repliesData?.pages[repliesData.pages.length - 1]?.page,
    totalPages: topic?.totalPages,
    hasNextPage: Boolean(hasNextPage),
    isFetching: isFetchingReplies,
    hasError: Boolean(repliesError),
    fetchNextPage,
  });

  const displayFloors = useMemo(() => displayRows.map((row) => row.floor), [displayRows]);
  const displayPinnedMask = useMemo(
    () => displayRows.map((row) => Boolean(row.reply.isPinnedCopy)),
    [displayRows],
  );
  const regularDisplayFloors = useMemo(
    () => displayRows.filter((row) => !row.reply.isPinnedCopy).map((row) => row.floor),
    [displayRows],
  );
  const topicReady =
    Boolean(topic) && !isTopicPreview && topic?.id === topicId && !isTopicUnavailable;
  const headerReady = headerMeasurement?.topicId === topicId;
  const {
    restoreFloor,
    jumpToRestoreFloor,
    dismissRestore,
    recordAtScrolledY,
    handleViewableItemsChanged,
  } = useReadingPosition({
    accountKey,
    topicId,
    ready: topicReady,
    headerReady,
    headerHeightRef,
    hasFirstReplies: replies.length > 0,
    floors: displayFloors,
    pinnedMask: displayPinnedMask,
    hasPreviousPage: Boolean(hasPreviousPage),
    hasNextPage: Boolean(hasNextPage),
    pendingJumpRef,
    requestJumpToFloor,
    settled,
    skipRestore: initialFloor !== null,
    listRef,
  });

  useEffect(() => {
    recordReadingAtYRef.current = reverseReplies ? null : recordAtScrolledY;
    cancelJumpSnapRef.current = clearSnapTimers;
  }, [clearSnapTimers, recordAtScrolledY, reverseReplies]);

  useInitialFloorJump({
    topicId,
    initialFloor,
    entryRevision: freshEntry.revision,
    ready:
      entryReady &&
      topicReady &&
      !reverseReplies &&
      !isLoadingReplies &&
      !isFetchingTopic &&
      !isFetchingReplies &&
      !topicError &&
      !repliesError &&
      headerReady &&
      hasFreshTopicEntry(
        queryClient,
        freshEntry.baseline,
        topicId,
        freshEntry.scope,
        isAuthenticated,
      ),
    requestJumpToFloor,
  });

  // 再进帖子直达新回复：分界线 + 「有 N 条新回复」
  const reading = useReadingProgress({
    accountKey,
    topicId,
    ready: topicReady,
    opOnly: opOnly || reverseReplies,
    totalReplies: topic?.replies ?? 0,
    floors: regularDisplayFloors,
    requestJumpToFloor,
    onViewableItemsChanged: reverseReplies ? () => {} : handleViewableItemsChanged,
  });
  const notifiedNewRepliesRef = useRef<string | null>(null);
  const newReplyCount = reading.newReplies?.count;
  useEffect(() => {
    const key = `${accountKey}:${topicId}`;
    if (!newReplyCount || notifiedNewRepliesRef.current === key) return;
    notifiedNewRepliesRef.current = key;
    toastInfo(`有 ${newReplyCount} 条新回复`);
  }, [accountKey, topicId, newReplyCount]);

  const trackReadingVisibility = reading.onViewableItemsChanged;
  const handleReplyViewability = useCallback(
    (info: OnViewableItemsChangedInfo<DisplayRow>) => {
      trackReadingVisibility(info);
    },
    [trackReadingVisibility],
  );

  const listExtra = useMemo(
    () => ({ base: listExtraData, divider: reading.divider }),
    [listExtraData, reading.divider],
  );

  const {
    findState,
    findMatches,
    activeFindMatch,
    goToFindMatch,
    handleOpenFind,
    closeFind,
    handleShowOutline,
  } = useInTopicFind({
    topicId,
    topic,
    displayRows,
    hasNextPage: Boolean(reverseReplies ? hasPreviousPage : hasNextPage),
    promptText,
    requestJumpToFloor,
  });

  const readingMenuOptions = useMemo(
    () => [
      { label: '跳到楼层…', onPress: handlePromptJumpToFloor },
      { label: '帖内查找…', onPress: handleOpenFind },
      { label: '目录', onPress: handleShowOutline },
      { label: opOnly ? '显示全部回复' : '只看楼主', onPress: handleToggleOpOnly },
      { label: reverseReplies ? '按楼层正序' : '按楼层倒序', onPress: handleToggleReverseReplies },
    ],
    [
      handleOpenFind,
      handlePromptJumpToFloor,
      handleShowOutline,
      handleToggleOpOnly,
      handleToggleReverseReplies,
      opOnly,
      reverseReplies,
    ],
  );

  const hasBody = Boolean(topic?.content?.trim() || topic?.contentRendered?.trim());

  const handleOpenComposer = useCallback(() => {
    if (!hasWebSession) {
      promptWebLoginForAction('发表回复');
      return;
    }
    setComposerOpen(true);
  }, [hasWebSession]);

  const handleReplyToUser = useCallback(
    (username: string, floor?: number) => {
      if (!hasWebSession) {
        promptWebLoginForAction('发表回复');
        return;
      }
      composerRef.current?.replyToUser(username, floor, topic?.commentsPerPage ?? 10);
      if (!composerOpen) {
        setComposerOpen(true);
      } else {
        composerRef.current?.focus();
      }
    },
    [composerOpen, hasWebSession, topic?.commentsPerPage],
  );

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
    handleTopicReaction,
    handleThankReply,
    handleChickenLegReply,
  } = useTopicActions({
    topicId,
    topic,
    actionState,
    colors,
    hasWebSession,
    confirmChickenLeg: (onConfirm) =>
      setReactionConfirmation({ topicId, accountKey, message: '确认投喂鸡腿？', onConfirm }),
    webSession,
    editTarget,
    setEditTarget,
    isCollected,
    isTopicThanked,
    isTopicUpvoted,
    isTopicChickenLegged,
    thankedReplySet,
    upvotedReplySet,
    chickenLeggedReplySet,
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

  const handleDislikeTopic = () => {
    if (dislikePendingRef.current || dislikeTopicMutation.isPending) return;
    if (
      topic?.isDisliked ||
      queryClient.getQueryData<TopicDetail>(queryKeys.topic(topicId))?.isDisliked
    ) {
      toastInfo('已反对过该内容');
      return;
    }
    if (!hasWebSession) {
      promptWebLoginForAction('反对主题');
      return;
    }
    setReactionConfirmation({
      topicId,
      accountKey,
      message: '确认反对此条内容？',
      onConfirm: () => {
        if (
          dislikePendingRef.current ||
          queryClient.getQueryData<TopicDetail>(queryKeys.topic(topicId))?.isDisliked
        )
          return;
        dislikePendingRef.current = true;
        void dislikeTopicMutation
          .mutateAsync(actionState?.once)
          .then(() => toastSuccess('已反对'))
          .catch((err: unknown) =>
            toastError('反对失败', err instanceof Error ? err.message : '请稍后重试'),
          )
          .finally(() => {
            dislikePendingRef.current = false;
          });
      },
    });
  };

  useEffect(() => {
    const pending = pendingReplyJumpRef.current;
    if (!pending || pending.topicId !== topicId) return;
    if (isRefetchingReplies) return;
    if (opOnly && !isSelfTopic) return;
    if (displayRows.length === 0 && !hasNextPage) return;
    pendingReplyJumpRef.current = null;
    requestJumpToFloor(pending.floor, 'reply');
  }, [
    displayRows.length,
    hasNextPage,
    isRefetchingReplies,
    isSelfTopic,
    opOnly,
    replyJumpTick,
    requestJumpToFloor,
    topicId,
  ]);

  const submitReplyNow = async (trimmed: string) => {
    if (submittingReplyRef.current || createReplyMutation.isPending) return;
    submittingReplyRef.current = true;
    const targetTopicId = topicId;
    const prevLoadedMaxFloor = replies.reduce((max, r) => Math.max(max, r.floor ?? 0), 0);
    const prevKnownReplies = Math.max(topic?.replies ?? 0, prevLoadedMaxFloor, replies.length);
    try {
      const createdReply = await createReplyMutation.mutateAsync(trimmed);
      composerRef.current?.clearAfterSubmit();
      setComposerOpen(false);
      if (opOnly && !isSelfTopic) {
        toggleOpOnly();
      }
      toastSuccess('回复已发布', {
        iosIcon: 'bubble.left.fill',
        iosIconColor: colors.brand,
      });

      void (async () => {
        const topicRes = await refetchTopic().catch(() => null);
        if (activeTopicIdRef.current !== targetTopicId) return;
        const freshTotalReplies =
          topicRes && typeof topicRes.data?.replies === 'number' ? topicRes.data.replies : 0;
        const targetFloor = Math.max(
          createdReply.floor ?? 0,
          freshTotalReplies,
          prevKnownReplies + 1,
        );
        pendingReplyJumpRef.current = { topicId: targetTopicId, floor: targetFloor };
        setReplyJumpTick((tick) => tick + 1);
      })();
    } catch (err) {
      if (isUnconfirmedSubmission(err)) {
        Alert.alert(
          '回复结果未确认',
          '网络中断或请求超时，回复可能已经发布。请先刷新帖子检查最新回复，确认后再决定是否重试，避免重复回复。',
        );
      } else if (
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

  const handleSubmitReply = async (trimmed: string) => {
    if (submittingReplyRef.current || createReplyMutation.isPending) return;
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
    <View
      onLayout={(e) => {
        const h = e.nativeEvent.layout.height;
        if (h > 0) {
          headerHeightRef.current = h;
          if (!headerReady) {
            setHeaderMeasurement({ topicId });
          }
        }
      }}
    >
      {freshEntry.error || topicError ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            if (freshEntry.error) freshEntry.retry();
            else if (isChallengeRequiredError(topicError))
              openChallengeVerificationPage(`/post-${topicId}-1`);
            else void refetchTopic();
          }}
          style={{ paddingHorizontal: spacing.md, paddingVertical: spacing.sm }}
        >
          <Text style={[typography.metadata, { color: colors.textSecondary }]}>
            更新失败，当前显示缓存内容 · 点击重试
          </Text>
        </Pressable>
      ) : null}
      <TopicHeader
        topic={topic}
        reactions={
          !isTopicUnavailable && !isTopicPreview ? (
            <TopicReactions
              colors={colors}
              typography={typography}
              upvoted={isTopicUpvoted}
              downvoted={topic.isDisliked}
              dislikeCount={topic.dislikeCount}
              chickenLegged={isTopicChickenLegged}
              collected={isCollected}
              likeCount={topic.likeCount}
              chickenLegCount={topic.chickenLegCount}
              favoriteCount={
                topic.favoriteCount === undefined
                  ? undefined
                  : Math.max(
                      0,
                      topic.favoriteCount +
                        (isCollected === Boolean(topic.isCollected) ? 0 : isCollected ? 1 : -1),
                    )
              }
              reacting={thankTopicMutation.isPending}
              downvoting={dislikeTopicMutation.isPending}
              onDownvote={handleDislikeTopic}
              collecting={toggleFavoriteMutation.isPending}
              onUpvote={() => void handleTopicReaction('upvote')}
              onChickenLeg={() => void handleTopicReaction('chickenLeg')}
              onFavorite={() => void handleToggleFavorite()}
              onBlockAuthor={!isSelfTopic && topicAuthorName ? handleBlockTopicAuthor : undefined}
              onTransfer={
                isSelfTopic
                  ? undefined
                  : () => {
                      if (!hasWebSession) {
                        promptWebLoginForAction('星辰转账');
                        return;
                      }
                      const uid = topic.member?.id;
                      const username = topic.member?.username;
                      if (!uid || !Number.isSafeInteger(uid) || uid <= 0 || !username) {
                        toastError('无法获取楼主 UID，请刷新帖子后重试');
                        return;
                      }
                      if (webSession?.uid === uid) {
                        toastInfo('不能向自己转账');
                        return;
                      }
                      setTransferTarget({
                        topicId,
                        uid,
                        username,
                        avatar: topic.member?.avatar,
                        accountKey,
                      });
                    }
              }
            />
          ) : null
        }
        isCard={viewMode === 'card'}
        colors={colors}
        typography={typography}
        isSelfTopic={isSelfTopic}
        hasBody={hasBody}
        isTopicPreview={isTopicPreview}
        isTopicPaused={isTopicPaused}
        useFrostedIosHeader={useFrostedIosHeader}
        replyDisplayMode={effectiveDisplayMode}
        reverseReplies={reverseReplies}
        onToggleReverseReplies={handleToggleReverseReplies}
        treePrefetchProgress={treePrefetchProgress}
        onTitleLayout={embedded ? undefined : handleTopicTitleLayout}
        onOpenMember={handleOpenMember}
        onOpenEditTopic={handleOpenEditTopic}
        onSelectReplyMode={handleSelectReplyMode}
      />
      {Boolean(reverseReplies ? hasNextPage : hasPreviousPage) && displayRows.length > 0 ? (
        <View
          style={[
            styles.prevPageBar,
            { backgroundColor: colors.surface2, borderBottomColor: colors.divider },
          ]}
        >
          <Pressable
            disabled={reverseReplies ? isFetchingNextPage : isFetchingPreviousPage}
            onPress={() => {
              void Haptics.selectionAsync();
              if (reverseReplies) void fetchNextPage({ cancelRefetch: false });
              else void fetchPreviousPage({ cancelRefetch: false });
            }}
            accessibilityRole="button"
            accessibilityLabel={
              reverseReplies
                ? `加载第 ${lastLoadedPage + 1} 页较新回复`
                : `加载第 ${firstLoadedPage - 1} 页前序回复`
            }
            style={({ pressed }) => [styles.prevPageMainBtn, pressed && { opacity: 0.72 }]}
          >
            {(reverseReplies ? isFetchingNextPage : isFetchingPreviousPage) ? (
              <ActivityIndicator size="small" color={colors.brand} />
            ) : (
              <Ionicons name="arrow-up-circle-outline" size={17} color={colors.brand} />
            )}
            <Text style={[typography.metadata, { color: colors.brand, fontWeight: '600' }]}>
              {(reverseReplies ? isFetchingNextPage : isFetchingPreviousPage)
                ? `正在加载第 ${reverseReplies ? lastLoadedPage + 1 : firstLoadedPage - 1} 页...`
                : reverseReplies
                  ? `加载较新回复（第 ${lastLoadedPage + 1} 页）`
                  : `加载上一页（第 ${firstLoadedPage - 1} 页）`}
            </Text>
          </Pressable>
          {!reverseReplies && firstLoadedPage > 2 ? (
            <Pressable
              onPress={() => {
                void Haptics.selectionAsync();
                setAnchorPage(1);
              }}
              accessibilityRole="button"
              accessibilityLabel="回到第 1 页查看 1 楼"
              style={({ pressed }) => [
                styles.prevPageFirstBtn,
                { backgroundColor: colors.card },
                pressed && { opacity: 0.72 },
              ]}
            >
              <Text
                style={[typography.metadata, { color: colors.textSecondary, fontWeight: '600' }]}
              >
                回到 1 楼
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  ) : null;

  const showInlineBottomBar = !isTopicUnavailable && (!isDuo || embedded || composerOpen);

  const mainBody = (
    <>
      {!entryReady && !topic ? (
        freshEntry.error ? (
          <EmptyState
            icon="cloud-offline-outline"
            title="准备刷新失败"
            description="请稍后重试"
            actionLabel="重试"
            onAction={freshEntry.retry}
          />
        ) : (
          <EmptyState loading title="正在刷新主题..." />
        )
      ) : isTopicModerated ? (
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
      ) : topic?.isPrivate ? (
        <EmptyState
          icon="lock-closed-outline"
          title="私有帖"
          description={topic.content}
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
          actionLabel={isChallengeRequiredError(topicError) ? '打开网页完成验证' : '重试'}
          onAction={
            isChallengeRequiredError(topicError)
              ? () => openChallengeVerificationPage(`/post-${topicId}-1`)
              : () => void refetchTopic()
          }
          secondaryActionLabel={isChallengeRequiredError(topicError) ? '重试' : undefined}
          onSecondaryAction={
            isChallengeRequiredError(topicError) ? () => void refetchTopic() : undefined
          }
        />
      ) : (
        <LegendList
          key={topicId}
          ref={listRef}
          onLayout={(event) => setReplyViewportHeight(event.nativeEvent.layout.height)}
          style={[styles.replyList, viewMode === 'card' && { backgroundColor: colors.canvas }]}
          data={displayRows}
          extraData={listExtra}
          keyExtractor={(item) => item.rowKey}
          maintainVisibleContentPosition
          onViewableItemsChanged={handleReplyViewability}
          viewabilityConfig={VIEWABILITY_CONFIG}
          estimatedItemSize={132}
          drawDistance={600}
          contentInsetAdjustmentBehavior={embedded ? 'never' : 'automatic'}
          keyboardDismissMode="interactive"
          keyboardShouldPersistTaps="handled"
          onScroll={handleTopicScroll}
          onScrollBeginDrag={handleTopicScrollBeginDrag}
          onScrollToTop={handleTopicScrollToTop}
          scrollEventThrottle={16}
          ListHeaderComponent={headerComponent}
          contentContainerStyle={[
            styles.listContent,
            useLiquidGlass && showInlineBottomBar
              ? { paddingBottom: Math.max(insets.bottom, spacing.md) + (composerOpen ? 120 : 76) }
              : null,
          ]}
          refreshControl={refreshControl}
          renderItem={({ item }) => {
            // Keep per-floor virtualization and jump indices while joining each tree visually.
            const cardEdges = getReplyCardEdges(viewMode, item.threadRow);
            return (
              <View
                style={
                  cardEdges
                    ? [
                        styles.replyCard,
                        { backgroundColor: colors.card },
                        cardEdges.top && styles.replyCardTop,
                        cardEdges.bottom && styles.replyCardBottom,
                      ]
                    : undefined
                }
              >
                {!item.reply.isPinnedCopy && reading.divider?.dividerFloor === item.floor ? (
                  <NewRepliesDivider colors={colors} count={reading.divider.count} />
                ) : null}
                <ReplyItem
                  reply={item.reply}
                  floor={item.floor}
                  topicId={topicId}
                  commentsPerPage={topic?.commentsPerPage}
                  isOp={Boolean(
                    item.reply.isPoster ||
                    (opUsername &&
                      item.reply.member.username.toLowerCase() === opUsername.toLowerCase()),
                  )}
                  isThanked={
                    Boolean(item.reply.thanked) ||
                    thankedReplySet.has(item.reply.id) ||
                    upvotedReplySet.has(item.reply.id) ||
                    chickenLeggedReplySet.has(item.reply.id)
                  }
                  isUpvoted={Boolean(item.reply.isLiked) || upvotedReplySet.has(item.reply.id)}
                  isChickenLegged={
                    Boolean(item.reply.isChickenLegged) || chickenLeggedReplySet.has(item.reply.id)
                  }
                  threadRow={item.threadRow}
                  onToggleThreadCollapse={handleToggleThreadCollapse}
                  isHighlighted={highlightedReplyId === item.reply.id}
                  onReplyToUser={handleReplyToUser}
                  onThankReply={handleThankReply}
                  onChickenLegReply={handleChickenLegReply}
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
              </View>
            );
          }}
          onEndReached={() => {
            if (opOnlyCapped || isRefetchingReplies || repliesError) return;
            if (reverseReplies) {
              if (hasPreviousPage && !isFetchingPreviousPage)
                void fetchPreviousPage({ cancelRefetch: false });
            } else if (hasNextPage && !isFetchingNextPage) {
              void fetchNextPage({ cancelRefetch: false });
            }
          }}
          onEndReachedThreshold={1}
          ListEmptyComponent={
            isLoadingReplies ? (
              <EmptyState
                loading
                title={anchorPage > 1 ? `正在跳转到第 ${anchorPage} 页...` : '正在加载回复...'}
              />
            ) : repliesError ? (
              <EmptyState
                icon="cloud-offline-outline"
                title="加载回复失败"
                description={repliesError instanceof Error ? repliesError.message : '请稍后重试'}
                actionLabel={isChallengeRequiredError(repliesError) ? '打开网页完成验证' : '重试'}
                onAction={
                  isChallengeRequiredError(repliesError)
                    ? () => openChallengeVerificationPage(`/post-${topicId}-${anchorPage}`)
                    : () => void refetchReplies()
                }
                secondaryActionLabel={isChallengeRequiredError(repliesError) ? '重试' : undefined}
                onSecondaryAction={
                  isChallengeRequiredError(repliesError) ? () => void refetchReplies() : undefined
                }
              />
            ) : reverseReplies && hasPreviousPage ? (
              <EmptyState
                icon="chatbubble-outline"
                title="这一页暂无可显示的回复"
                description="可以继续查看更早的回复。"
                loading={isFetchingPreviousPage}
                actionLabel={isFetchingPreviousPage ? undefined : '加载更早回复'}
                onAction={() => void fetchPreviousPage({ cancelRefetch: false })}
              />
            ) : opOnly && replies.length > 0 ? (
              opOnlyCapped ? (
                <EmptyState
                  icon="person-outline"
                  title="已加载的回复里还没有楼主的"
                  description="后面还有更多回复"
                  actionLabel="继续加载楼主回复"
                  onAction={loadMoreOpOnly}
                />
              ) : hasNextPage ? (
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
              isLoadingMore={reverseReplies ? isFetchingPreviousPage : isFetchingNextPage}
              hasMore={Boolean(reverseReplies ? hasPreviousPage : hasNextPage)}
              hasItems={displayRows.length > 0}
              endLabel={
                opOnly
                  ? '已加载楼主的全部回复'
                  : reverseReplies
                    ? '已加载到最早回复'
                    : '已加载全部回复'
              }
              actionLabel={
                repliesError && displayRows.length > 0
                  ? isChallengeRequiredError(repliesError)
                    ? '需要安全验证，点击完成验证'
                    : '加载更多回复失败，轻点重试'
                  : opOnlyCapped
                    ? '继续加载楼主回复'
                    : undefined
              }
              onAction={
                repliesError && displayRows.length > 0
                  ? isChallengeRequiredError(repliesError)
                    ? () =>
                        openChallengeVerificationPage(
                          `/post-${topicId}-${reverseReplies ? firstLoadedPage - 1 : lastLoadedPage + 1}`,
                        )
                    : () => {
                        if (reverseReplies) void fetchPreviousPage({ cancelRefetch: false });
                        else void fetchNextPage({ cancelRefetch: false });
                      }
                  : opOnlyCapped
                    ? loadMoreOpOnly
                    : undefined
              }
            />
          }
        />
      )}

      <ReadingBanners
        colors={colors}
        bottomOffset={bottomSafeInset + 72}
        hidden={
          isTopicUnavailable ||
          reverseReplies ||
          Boolean(findState) ||
          composerOpen ||
          (settled?.outcome === 'error' && settled.seq !== dismissedJumpError)
        }
        restoreFloor={restoreFloor}
        activeJump={activeJump}
        loadedPages={isLoadingReplies && anchorPage > 1 ? anchorPage - 1 : lastLoadedPage}
        newReplies={reading.newReplies}
        onRestore={jumpToRestoreFloor}
        onDismissRestore={dismissRestore}
        onCancelJump={cancelJump}
      />

      {!isTopicUnavailable &&
      !findState &&
      !composerOpen &&
      !activeJump &&
      !retryJump &&
      settled?.outcome === 'error' &&
      settled.seq !== dismissedJumpError ? (
        <View
          style={{
            position: 'absolute',
            bottom: bottomSafeInset + 72,
            left: spacing.lg,
            right: spacing.lg,
            backgroundColor: colors.surface2,
            borderRadius: 14,
            padding: spacing.md,
            flexDirection: 'row',
            alignItems: 'center',
            gap: spacing.sm,
          }}
        >
          <Text
            style={[typography.metadata, { color: colors.textPrimary, flex: 1 }]}
          >{`跳转 #${settled.floor} 失败`}</Text>
          <Pressable
            accessibilityRole="button"
            disabled={retryingJump}
            onPress={() => void handleRetryJump()}
            hitSlop={8}
          >
            <Text style={[typography.metadata, { color: colors.brand }]}>
              {retryingJump ? '重试中…' : '重试'}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="关闭跳转失败提示"
            onPress={() => setDismissedJumpError(settled.seq)}
            hitSlop={8}
          >
            <Ionicons name="close" size={18} color={colors.textSecondary} />
          </Pressable>
        </View>
      ) : null}

      {!isTopicUnavailable && findState && !composerOpen ? (
        <TopicFindBar
          colors={colors}
          query={findState.query}
          index={findState.index}
          total={findMatches.length}
          floor={activeFindMatch?.floor}
          excerpt={activeFindMatch?.excerpt}
          hasMorePages={Boolean(reverseReplies ? hasPreviousPage : hasNextPage)}
          isLoadingMore={reverseReplies ? isFetchingPreviousPage : isFetchingNextPage}
          bottomOffset={bottomSafeInset + 72}
          onPrev={() => goToFindMatch(findState.index - 1)}
          onNext={() => goToFindMatch(findState.index + 1)}
          onEdit={handleOpenFind}
          onLoadMore={() => {
            if (reverseReplies) void fetchPreviousPage({ cancelRefetch: false });
            else void fetchNextPage({ cancelRefetch: false });
          }}
          onClose={closeFind}
        />
      ) : null}

      {/* Bottom action / reply bar: owns reply typing state so typing never re-renders the reply list */}
      {!isTopicUnavailable ? (
        <TopicComposerBar
          ref={composerRef}
          visible={showInlineBottomBar}
          accountKey={accountKey}
          topicId={topicId}
          colors={colors}
          useLiquidGlass={useLiquidGlass}
          glassColorScheme={glassColorScheme}
          composerOpen={composerOpen}
          replyBarExpanded={replyBarExpanded}
          replies={replies}
          opUsername={opUsername}
          hasMoreReplies={Boolean(reverseReplies ? hasPreviousPage : hasNextPage)}
          isLoadingMoreReplies={reverseReplies ? isFetchingPreviousPage : isFetchingNextPage}
          onLoadMoreReplies={() => {
            if (reverseReplies) void fetchPreviousPage({ cancelRefetch: false });
            else void fetchNextPage({ cancelRefetch: false });
          }}
          isSubmittingReply={createReplyMutation.isPending}
          bottomSafeInset={bottomSafeInset}
          topInset={useFrostedIosHeader ? frostedHeaderInset : 0}
          onHasDraftChange={setHasReplyDraft}
          onRequestCloseComposer={() => setComposerOpen(false)}
          onOpenComposer={handleOpenComposer}
          onSubmitReply={(trimmed) => void handleSubmitReply(trimmed)}
        />
      ) : null}
      <RefreshFeedbackPill
        refreshing={refreshing}
        feedback={feedback}
        onHidden={clearFeedback}
        topOffset={useFrostedIosHeader ? frostedHeaderInset + spacing.sm : spacing.sm}
      />
      {transferTarget &&
      transferTarget.topicId === topicId &&
      transferTarget.accountKey === accountKey &&
      hasWebSession ? (
        <StardustTransferSheet
          key={`${transferTarget.accountKey}:${transferTarget.topicId}:${transferTarget.uid}`}
          {...transferTarget}
          onClose={() => setTransferTarget(null)}
        />
      ) : null}
      <ReactionConfirmModal
        message={
          reactionConfirmation?.topicId === topicId &&
          reactionConfirmation.accountKey === accountKey &&
          hasWebSession
            ? reactionConfirmation.message
            : null
        }
        onCancel={() => setReactionConfirmation(null)}
        onConfirm={() => {
          const confirmation = reactionConfirmation;
          setReactionConfirmation(null);
          if (
            confirmation?.topicId === topicId &&
            confirmation.accountKey === accountKey &&
            hasWebSession
          ) {
            confirmation.onConfirm();
          }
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
          isTopicModerated={isTopicUnavailable}
          onEmbeddedBack={onEmbeddedBack}
          embeddedBackLabel={embeddedBackLabel}
          onTopicMore={handleTopicMore}
        />
        <View style={styles.embeddedBody}>
          <MemberBadgeRefreshContext.Provider value={freshEntry.badgeRefreshScope}>
            <TopicLinkContext.Provider value={topicLinkContext}>
              {mainBody}
            </TopicLinkContext.Provider>
          </MemberBadgeRefreshContext.Provider>
        </View>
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
        isTopicModerated={isTopicUnavailable}
        isDuo={isDuo}
        composerOpen={composerOpen}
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
        isOpOnly={opOnly}
        hasReplyDraft={hasReplyDraft}
        onJumpToFloor={handlePromptJumpToFloor}
        onToggleOpOnly={handleToggleOpOnly}
        isReverseReplies={reverseReplies}
        onToggleReverseReplies={handleToggleReverseReplies}
        onFind={handleOpenFind}
        onShowOutline={handleShowOutline}
      />
      <MemberBadgeRefreshContext.Provider value={freshEntry.badgeRefreshScope}>
        <TopicLinkContext.Provider value={topicLinkContext}>{mainBody}</TopicLinkContext.Provider>
      </MemberBadgeRefreshContext.Provider>
      {useFrostedIosHeader ? (
        <TopicHeaderBackdrop
          visibility={headerBackdropVisibility}
          isDark={colors.isDark}
          surfaceColor={colors.card}
          height={frostedHeaderInset + HEADER_BACKDROP_FEATHER_TAIL}
        />
      ) : null}
    </SafeScreen>
  );
}
