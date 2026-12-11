import Ionicons from '@react-native-vector-icons/ionicons';
import * as Clipboard from 'expo-clipboard';
import { LegendList, type LegendListRef } from '@legendapp/list/react-native';
import { GlassContainer, GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import * as Haptics from 'expo-haptics';
import { AvatarImage } from '@/components/AvatarImage';
import { router, Stack } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Keyboard,
  Platform,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import Animated, { useAnimatedKeyboard, useAnimatedStyle } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  ENABLE_IMAGE_UPLOAD,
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
import { NativeSegmentedControl } from '@/components/NativeSegmentedControl';
import {
  NODESEEK_STICKER_PANEL_BODY_HEIGHT,
  NodeSeekStickerPanel,
} from '@/components/NodeSeekStickerPanel';
import { EmptyState } from '@/components/EmptyState';
import { ListFooter } from '@/components/ListFooter';
import { ProBadge } from '@/components/ProBadge';
import { ReplyItem } from '@/components/ReplyItem';
import { RichContent } from '@/components/RichContent';
import { SafeScreen } from '@/components/SafeScreen';
import { useDuo } from '@/hooks/useDuo';
import { useNodeImageUpload } from '@/hooks/useNodeImageUpload';
import { prewarmNodeSeekActionPage } from '@/services/nodeseekWebActionBridge';
import { useAuth } from '@/store/AuthProvider';
import { useBrowsingHistory } from '@/store/BrowsingHistoryProvider';
import { useModeration } from '@/store/ModerationProvider';
import { useAppTheme, type ReplyDisplayMode } from '@/theme/ThemeProvider';
import { radius, spacing } from '@/theme/tokens';
import { openExternalUrl } from '@/utils/externalLink';
import { formatRelativeTime } from '@/utils/format';
import {
  promptEulaConsent,
  promptSubmitModerationReport,
  showActionMenu,
  showReportReasonSheet,
} from '@/utils/moderationActions';
import { toastError, toastSuccess } from '@/utils/toast';
import { buildReplyQuotesMap, type QuotedReply } from '@/utils/replyQuotes';
import { buildReplyThreadRows, type ReplyThreadRow } from '@/utils/replyThreading';
import {
  insertNodeSeekStickerToken,
  type NodeSeekStickerItem,
  type TextSelectionRange,
} from '@/utils/nodeseekStickers';

const REPLY_MODE_OPTIONS = [
  { key: 'flat', label: '平铺' },
  { key: 'quote', label: '引用' },
  { key: 'thread', label: '树状' },
] as const satisfies readonly { key: ReplyDisplayMode; label: string }[];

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
  const { hasWebSession, webSession } = useAuth();
  const { recordTopicView } = useBrowsingHistory();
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
  const glassColorScheme = colors.isDark ? 'dark' : 'light';

  const [prevTopicId, setPrevTopicId] = useState(topicId);
  const [replyText, setReplyText] = useState('');
  const [composerOpen, setComposerOpen] = useState(false);
  const [stickerPanelOpen, setStickerPanelOpen] = useState(false);
  const [encodeModalOpen, setEncodeModalOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<EditContentModalTarget | null>(null);
  const [highlightedReplyId, setHighlightedReplyId] = useState<number | null>(null);
  const [collapsedThreadIds, setCollapsedThreadIds] = useState<Set<number>>(() => new Set());

  if (prevTopicId !== topicId) {
    setPrevTopicId(topicId);
    setReplyText('');
    setComposerOpen(false);
    setStickerPanelOpen(false);
    setEditTarget(null);
    setHighlightedReplyId(null);
    setCollapsedThreadIds(new Set());
  }
  const inputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const replySelectionRef = useRef<TextSelectionRange | null>(null);
  const listRef = useRef<LegendListRef>(null);
  const highlightTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const submittingReplyRef = useRef(false);
  const recordedTopicIdRef = useRef<number | null>(null);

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

  const handleOpenEditReply = useCallback(
    (reply: Reply, floor: number) => {
      if (!hasWebSession) {
        Alert.alert('请先登录', '编辑回复需要先登录 NodeSeek 账号', [
          { text: '取消', style: 'cancel' },
          { text: '去登录', onPress: () => router.push('/web-signin') },
        ]);
        return;
      }
      setEditTarget({
        mode: 'reply',
        commentId: reply.id,
        floor,
        initialContent: reply.rawMarkdown ?? reply.content,
      });
    },
    [hasWebSession],
  );

  const handleOpenEditTopic = useCallback(() => {
    if (!topic) return;
    if (!hasWebSession) {
      Alert.alert('请先登录', '编辑主题需要先登录 NodeSeek 账号', [
        { text: '取消', style: 'cancel' },
        { text: '去登录', onPress: () => router.push('/web-signin') },
      ]);
      return;
    }
    setEditTarget({
      mode: 'topic',
      commentId: topic.mainCommentId ?? actionState?.mainCommentId,
      floor: 0,
      initialTitle: topic.title,
      initialContent: topic.rawMarkdown ?? topic.content ?? '',
    });
  }, [actionState?.mainCommentId, hasWebSession, topic]);

  const handleSubmitEdit = async (payload: { title?: string; content: string }) => {
    if (!editTarget) return;
    if (editReplyMutation.isPending || editTopicMutation.isPending) return;

    try {
      if (editTarget.mode === 'topic') {
        await editTopicMutation.mutateAsync({
          mainCommentId: editTarget.commentId,
          title: (payload.title ?? topic?.title ?? '').trim(),
          content: payload.content,
        });
        setEditTarget(null);
        Keyboard.dismiss();
        void refetchTopic();
        void refetchReplies();
        toastSuccess('主题已更新', {
          iosIcon: 'checkmark.circle.fill',
        });
      } else {
        const floor = editTarget.floor;
        const page = Math.max(1, Math.ceil(floor / (topic?.commentsPerPage ?? 10)));
        await editReplyMutation.mutateAsync({
          commentId: editTarget.commentId ?? 0,
          floor,
          page,
          content: payload.content,
        });
        setEditTarget(null);
        Keyboard.dismiss();
        void refetchReplies();
        void refetchTopic();
        toastSuccess('回复已修改', {
          iosIcon: 'checkmark.circle.fill',
        });
      }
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
        toastError('保存修改失败', err instanceof Error ? err.message : '请稍后重试');
      }
    }
  };

  const isHiddenTopic = topicId > 0 && isTopicHidden(topicId);
  const isAuthorBlocked = Boolean(topic?.member?.username && isUserBlocked(topic.member.username));
  const isTopicModerated = isHiddenTopic || isAuthorBlocked;

  useEffect(() => {
    if (!topic || topic.id !== topicId || isTopicModerated) return;
    if (recordedTopicIdRef.current === topic.id) return;
    recordedTopicIdRef.current = topic.id;
    recordTopicView(topic);
  }, [topic, topicId, isTopicModerated, recordTopicView]);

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

  const quotedRepliesMap = useMemo(
    () => (replyDisplayMode === 'quote' ? buildReplyQuotesMap(replies, topic?.member?.username) : null),
    [replyDisplayMode, replies, topic?.member?.username],
  );

  const threadBundle = useMemo(
    () =>
      replyDisplayMode === 'thread'
        ? buildReplyThreadRows(replies, topic?.member?.username, collapsedThreadIds)
        : null,
    [replyDisplayMode, replies, topic?.member?.username, collapsedThreadIds],
  );

  const displayRows = useMemo<
    { reply: Reply; floor: number; threadRow?: ReplyThreadRow }[]
  >(() => {
    if (replyDisplayMode === 'thread' && threadBundle) {
      return threadBundle.rows.map((r) => ({
        reply: r.reply,
        floor: r.floor,
        threadRow: r,
      }));
    }
    return replies.map((r, idx) => ({
      reply: r,
      floor: r.floor ?? idx + 1,
    }));
  }, [replies, replyDisplayMode, threadBundle]);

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
      replyDisplayMode,
      highlightedReplyId,
      quotedRepliesMap,
      collapsedThreadIds,
      currentUsername: webSession?.username,
    }),
    [
      actionState,
      replyDisplayMode,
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

  const hasBody = Boolean(topic?.content?.trim() || topic?.contentRendered?.trim());

  const promptWebLoginForAction = (actionLabel: string) => {
    Alert.alert('需要登录', `${actionLabel}需要先登录 NodeSeek 账号，是否立即前往登录？`, [
      { text: '取消', style: 'cancel' },
      {
        text: '去登录',
        onPress: () => router.push('/web-signin'),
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

  const submitReplyNow = async (trimmed: string) => {
    if (submittingReplyRef.current || createReplyMutation.isPending) return;
    submittingReplyRef.current = true;
    try {
      await createReplyMutation.mutateAsync(trimmed);
      setReplyText('');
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

  const handleTopicMore = () => {
    const authorName = topic?.member?.username;
    const isSelfAuthor = Boolean(
      topic?.isMe ||
        (authorName &&
          webSession?.username &&
          authorName.toLowerCase() === webSession.username.toLowerCase()),
    );

    const options: {
      label: string;
      destructive?: boolean;
      onPress: () => void;
    }[] = [];

    if (isSelfAuthor && topic && !topic.isLocked) {
      options.push({
        label: '编辑此主题',
        onPress: () => handleOpenEditTopic(),
      });
    }

    options.push(
      {
        label: '在浏览器中打开',
        onPress: () => {
          void openExternalUrl(`https://www.nodeseek.com/post-${topicId}-1`);
        },
      },
      {
        label: '举报此主题',
        onPress: () => {
          showReportReasonSheet('主题', (reason) => {
            void hideTopic(topicId, topic?.title);
            handleLeaveTopic();
            promptSubmitModerationReport({
              targetType: 'topic',
              targetId: `#${topicId}`,
              targetTitle: topic?.title,
              authorUsername: authorName,
              targetUrl: `https://www.nodeseek.com/post-${topicId}-1`,
              reason,
            });
          });
        },
      },
      {
        label: '隐藏此主题',
        onPress: () => {
          void hideTopic(topicId, topic?.title);
          toastSuccess('已隐藏该主题', {
            iosIcon: 'eye.slash.fill',
            iosIconColor: colors.brand,
          });
          handleLeaveTopic();
        },
      },
    );

    if (authorName && !isSelfAuthor) {
      options.push({
        label: `屏蔽作者 @${authorName}`,
        destructive: true,
        onPress: () => {
          Alert.alert(
            `屏蔽 @${authorName}`,
            '屏蔽后将立即隐藏该用户的全部主题与回复，你可随时在「设置 → 屏蔽管理」中取消屏蔽。',
            [
              { text: '取消', style: 'cancel' },
              {
                text: '确认屏蔽',
                style: 'destructive',
                onPress: () => {
                  void blockUser(authorName);
                  toastSuccess(`已屏蔽 @${authorName}`, {
                    iosIcon: 'hand.raised.fill',
                    iosIconColor: colors.brand,
                  });
                  handleLeaveTopic();
                },
              },
            ],
          );
        },
      } as (typeof options)[number]);
    }

    showActionMenu(topic?.title ? `主题 #${topicId}` : '更多操作', undefined, options);
  };

  const handleReplyMore = (reply: Reply) => {
    const authorName = reply.member.username;
    const isSelfAuthor = isSelfReply(reply);

    const options: {
      label: string;
      destructive?: boolean;
      onPress: () => void;
    }[] = [];

    options.push(
      {
        label: '回复',
        onPress: () => handleReplyToUser(authorName, reply.floor),
      },
      {
        label: '复制内容',
        onPress: () => {
          void Clipboard.setStringAsync(reply.rawMarkdown ?? reply.content ?? '').then(() =>
            toastSuccess('已复制', { iosIcon: 'doc.on.doc.fill' }),
          );
        },
      },
    );

    if (isSelfAuthor && !topic?.isLocked) {
      options.push({
        label: '编辑此回复',
        onPress: () => handleOpenEditReply(reply, reply.floor ?? 1),
      });
    }

    options.push({
      label: '举报此回复',
      onPress: () => {
        showReportReasonSheet('回复', (reason) => {
            void hideReply(reply.id);
            promptSubmitModerationReport({
              targetType: 'reply',
              targetId: `#${reply.id}（主题 #${topicId}）`,
              targetTitle: topic?.title,
              authorUsername: authorName,
              targetUrl: `https://www.nodeseek.com/post-${topicId}-1#${reply.floor ?? reply.id}`,
              reason,
            });
          });
        },
      });

    if (!isSelfAuthor) {
      options.push({
        label: `屏蔽用户 @${authorName}`,
        destructive: true,
        onPress: () => {
          Alert.alert(
            `屏蔽 @${authorName}`,
            '屏蔽后将立即隐藏该用户的全部主题与回复，你可随时在「设置 → 屏蔽管理」中取消屏蔽。',
            [
              { text: '取消', style: 'cancel' },
              {
                text: '确认屏蔽',
                style: 'destructive',
                onPress: () => {
                  void blockUser(authorName);
                  toastSuccess(`已屏蔽 @${authorName}`, {
                    iosIcon: 'hand.raised.fill',
                    iosIconColor: colors.brand,
                  });
                },
              },
            ],
          );
        },
      } as (typeof options)[number]);
    }

    showActionMenu(`@${authorName} 的回复`, undefined, options);
  };

  const handleToggleFavorite = async () => {
    if (!hasWebSession) {
      promptWebLoginForAction('收藏主题');
      return;
    }
    const nextCollected = !isCollected;
    void Haptics.selectionAsync();
    try {
      await toggleFavoriteMutation.mutateAsync({
        currentlyCollected: isCollected,
        once: actionState?.once,
      });
      toastSuccess(nextCollected ? '已收藏主题' : '已取消收藏', {
        iosIcon: nextCollected ? 'bookmark.fill' : 'bookmark.slash',
        iosIconColor: colors.brand,
      });
    } catch (err) {
      toastError(
        nextCollected ? '收藏失败' : '取消收藏失败',
        err instanceof Error ? err.message : '请稍后重试',
      );
    }
  };

  const handleThankTopic = () => {
    if (isTopicThanked) return;
    if (!hasWebSession) {
      promptWebLoginForAction('互动点赞');
      return;
    }
    Alert.alert('互动支持楼主', '请选择要对该主题执行的操作：', [
      { text: '取消', style: 'cancel' },
      {
        text: '点赞（免费）',
        onPress: async () => {
          try {
            await thankTopicMutation.mutateAsync({
              once: actionState?.once,
              reaction: 'upvote',
            });
            toastSuccess('已点赞主题', {
              iosIcon: 'hand.thumbsup.fill',
              iosIconColor: colors.brand,
            });
          } catch (err) {
            toastError('点赞失败', err instanceof Error ? err.message : '请稍后重试');
          }
        },
      },
      {
        text: '加鸡腿 🍗',
        onPress: async () => {
          try {
            await thankTopicMutation.mutateAsync({
              once: actionState?.once,
              reaction: 'chickenLeg',
            });
            toastSuccess('已给楼主加鸡腿', {
              iosIcon: 'heart.fill',
              iosIconColor: colors.brand,
            });
          } catch (err) {
            toastError('加鸡腿失败', err instanceof Error ? err.message : '请稍后重试');
          }
        },
      },
    ]);
  };

  const handleThankReply = (reply: Reply) => {
    if (Boolean(reply.thanked) || thankedReplySet.has(reply.id)) return;
    if (!hasWebSession) {
      promptWebLoginForAction('互动点赞');
      return;
    }
    const currentThanks = Math.max(reply.thanks ?? 0, actionState?.replyThanksMap?.[reply.id] ?? 0);
    Alert.alert('互动支持回复', `支持 @${reply.member.username} 的这条回复：`, [
      { text: '取消', style: 'cancel' },
      {
        text: '点赞（免费）',
        onPress: async () => {
          try {
            await thankReplyMutation.mutateAsync({
              replyId: reply.id,
              once: actionState?.once,
              currentThanks,
              reaction: 'upvote',
            });
            toastSuccess('已点赞回复', {
              iosIcon: 'hand.thumbsup.fill',
              iosIconColor: colors.brand,
            });
          } catch (err) {
            toastError('点赞失败', err instanceof Error ? err.message : '请稍后重试');
          }
        },
      },
      {
        text: '加鸡腿 🍗',
        onPress: async () => {
          try {
            await thankReplyMutation.mutateAsync({
              replyId: reply.id,
              once: actionState?.once,
              currentThanks,
              reaction: 'chickenLeg',
            });
            toastSuccess('已给该回复加鸡腿', {
              iosIcon: 'heart.fill',
              iosIconColor: colors.brand,
            });
          } catch (err) {
            toastError('加鸡腿失败', err instanceof Error ? err.message : '请稍后重试');
          }
        },
      },
    ]);
  };

  const handleOpenMember = (username?: string) => {
    if (!username) return;
    router.push({ pathname: '/member/[username]', params: { username } });
  };

  const headerComponent = topic ? (
    <View
      style={[
        styles.topicHeader,
        { backgroundColor: colors.card, borderBottomColor: colors.divider },
      ]}
    >
      <View style={styles.authorRow}>
        <Pressable
          disabled={!topic.member?.username}
          onPress={() => handleOpenMember(topic.member?.username)}
          style={({ pressed }) => [styles.authorPressable, pressed && { opacity: 0.65 }]}
        >
          <AvatarImage
            uri={topic.member?.avatar}
            style={[styles.avatar, { backgroundColor: colors.surface2 }]}
            iconSize={14}
          />

          <View style={styles.authorMeta}>
            <View style={styles.authorNameRow}>
              <Text style={[typography.username, { color: colors.textPrimary }]}>
                {topic.member?.username ?? '匿名'}
              </Text>
              {topic.member?.isPro ? <ProBadge /> : null}
            </View>
            <Text style={[typography.metadata, { color: colors.textSecondary }]}>
              {formatRelativeTime(topic.created)} • {topic.replies} 条回复
              {topic.editedText ? ' • 已编辑' : ''}
            </Text>
          </View>
        </Pressable>

        {isSelfTopic && !topic.isLocked ? (
          <Pressable
            hitSlop={8}
            onPress={() => {
              void Haptics.selectionAsync();
              handleOpenEditTopic();
            }}
            style={({ pressed }) => [
              styles.editTopicChip,
              {
                backgroundColor: `${colors.brand}16`,
                opacity: pressed ? 0.68 : 1,
              },
            ]}
          >
            <Ionicons name="create-outline" size={13} color={colors.brand} />
            <Text style={[typography.nodePill, { color: colors.brand }]}>编辑</Text>
          </Pressable>
        ) : null}

        {topic.node ? (
          <Pressable
            onPress={() =>
              router.push({
                pathname: '/node/[name]',
                params: { name: topic.node!.name },
              })
            }
            style={[styles.nodePill, { backgroundColor: colors.surface2 }]}
          >
            <Text style={[typography.nodePill, { color: colors.textPrimary }]}>
              {topic.node.title || topic.node.name}
            </Text>
          </Pressable>
        ) : null}
      </View>

      <Text style={[typography.largeTitle, styles.title, { color: colors.textPrimary }]} selectable>
        {topic.title}
      </Text>

      {hasBody ? (
        <RichContent content={topic.content} contentRendered={topic.contentRendered} />
      ) : null}

      {topic.supplements && topic.supplements.length > 0 ? (
        <View style={styles.supplementsWrap}>
          {topic.supplements.map((sup, idx) => (
            <View
              key={sup.id ?? idx}
              style={[
                styles.supplementBox,
                {
                  backgroundColor: colors.surface2,
                  borderLeftColor: colors.brand,
                },
              ]}
            >
              <Text style={[typography.metadata, { color: colors.textSecondary }]}>
                附言 {idx + 1} • {formatRelativeTime(sup.created)}
              </Text>
              <RichContent content={sup.content} contentRendered={sup.content_rendered} />
            </View>
          ))}
        </View>
      ) : null}

      <View style={[styles.repliesDivider, { borderTopColor: colors.divider }]}>
        <Text style={[typography.sectionHeader, { color: colors.textSecondary }]}>
          全部回复 ({topic.replies})
        </Text>
        <NativeSegmentedControl
          accessibilityLabel="回复样式"
          value={replyDisplayMode}
          onChange={handleSelectReplyMode}
          options={REPLY_MODE_OPTIONS}
          style={styles.replyModeNative}
        />
      </View>
    </View>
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
          ref={listRef}
          data={displayRows}
          extraData={listExtraData}
          keyExtractor={(item) => `${replyDisplayMode}-${item.reply.id}`}
          maintainVisibleContentPosition={replyDisplayMode === 'thread'}
          estimatedItemSize={96}
          recycleItems
          contentInsetAdjustmentBehavior={embedded ? 'never' : 'automatic'}
          keyboardDismissMode="interactive"
          keyboardShouldPersistTaps="handled"
          ListHeaderComponent={headerComponent}
          contentContainerStyle={[
            styles.listContent,
            useLiquidGlass && showInlineBottomBar
              ? { paddingBottom: Math.max(insets.bottom, spacing.md) + 76 }
              : null,
          ]}
          refreshControl={
            <RefreshControl
              refreshing={isRefetchingReplies && !isFetchingNextPage}
              onRefresh={() => {
                void refetchTopic();
                void refetchReplies();
                if (hasWebSession) {
                  void refetchActionState();
                }
              }}
              tintColor={colors.brand}
            />
          }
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
              onEditReply={handleOpenEditReply}
              onPressMember={handleOpenMember}
              onMore={handleReplyMore}
              onLongPress={handleReplyMore}
            />
          )}
          onEndReached={() => {
            if (hasNextPage && !isFetchingNextPage) {
              void fetchNextPage();
            }
          }}
          onEndReachedThreshold={0.4}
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
            ) : (
              <EmptyState icon="chatbubble-outline" title="暂无回复" description="来抢占沙发吧" />
            )
          }
          ListFooterComponent={
            <ListFooter
              isLoadingMore={isFetchingNextPage}
              hasMore={Boolean(hasNextPage)}
              hasItems={replies.length > 0}
              endLabel="已加载全部回复"
            />
          }
        />
      )}

      {/* Bottom action / reply bar: shows compact Reply + Favorite + Thank until user taps Reply */}
      {showInlineBottomBar ? (
        useLiquidGlass ? (
          <Animated.View
            pointerEvents="box-none"
            style={[styles.glassComposerOverlay, composerAnimatedStyle]}
          >
            {composerOpen ? (
              <>
                <GlassContainer spacing={8} style={styles.glassComposerRow}>
                  <GlassView
                    glassEffectStyle="regular"
                    isInteractive
                    colorScheme={glassColorScheme}
                    style={styles.glassCircleBtn}
                  >
                    <Pressable
                      hitSlop={8}
                      onPress={() => {
                        setReplyText('');
                        replySelectionRef.current = null;
                        setStickerPanelOpen(false);
                        setComposerOpen(false);
                        Keyboard.dismiss();
                      }}
                      accessibilityRole="button"
                      accessibilityLabel="关闭回复框"
                      style={styles.glassCirclePress}
                    >
                      <Ionicons name="close" size={20} color={colors.textSecondary} />
                    </Pressable>
                  </GlassView>

                  <GlassView
                    glassEffectStyle="regular"
                    isInteractive
                    colorScheme={glassColorScheme}
                    style={styles.glassInputPill}
                  >
                    <TextInput
                      ref={inputRef}
                      autoFocus
                      value={replyText}
                      onChangeText={setReplyText}
                      onFocus={() => setStickerPanelOpen(false)}
                      onSelectionChange={(e) => {
                        replySelectionRef.current = e.nativeEvent.selection;
                      }}
                      placeholder="添加回复..."
                      placeholderTextColor={colors.textTertiary}
                      multiline
                      style={[styles.glassComposerInput, { color: colors.textPrimary }]}
                    />
                  </GlassView>

                  <GlassView
                    glassEffectStyle="regular"
                    isInteractive
                    colorScheme={glassColorScheme}
                    style={styles.glassComposerToolsPill}
                  >
                    {ENABLE_IMAGE_UPLOAD ? (
                      <Pressable
                        hitSlop={4}
                        disabled={isUploadingImage}
                        onPress={() => void pickAndUploadImage()}
                        accessibilityRole="button"
                        accessibilityLabel="上传图片"
                        style={({ pressed }) => [
                          styles.glassComposerToolItem,
                          { opacity: isUploadingImage ? 0.55 : pressed ? 0.65 : 1 },
                        ]}
                      >
                        {isUploadingImage ? (
                          <ActivityIndicator size="small" color={colors.brand} />
                        ) : (
                          <Ionicons name="image-outline" size={19} color={colors.brand} />
                        )}
                      </Pressable>
                    ) : null}

                    <Pressable
                      hitSlop={4}
                      onPress={handleToggleReplyStickerPanel}
                      accessibilityRole="button"
                      accessibilityLabel={stickerPanelOpen ? '切换键盘' : '插入表情'}
                      style={({ pressed }) => [
                        styles.glassComposerToolItem,
                        stickerPanelOpen && { backgroundColor: `${colors.brand}22` },
                        { opacity: pressed ? 0.65 : 1 },
                      ]}
                    >
                      <Ionicons
                        name={stickerPanelOpen ? 'keypad-outline' : 'happy-outline'}
                        size={19}
                        color={colors.brand}
                      />
                    </Pressable>

                    <Pressable
                      hitSlop={4}
                      onPress={() => {
                        void Haptics.selectionAsync();
                        setEncodeModalOpen(true);
                      }}
                      accessibilityRole="button"
                      accessibilityLabel="Base64 编码插入"
                      style={({ pressed }) => [
                        styles.glassComposerToolItem,
                        { opacity: pressed ? 0.65 : 1 },
                      ]}
                    >
                      <Ionicons name="lock-closed-outline" size={18} color={colors.brand} />
                    </Pressable>
                  </GlassView>

                  {replyText.trim() && !createReplyMutation.isPending ? (
                    <Pressable
                      onPress={() => void handleSubmitReply()}
                      accessibilityRole="button"
                      accessibilityLabel="发送回复"
                      style={({ pressed }) => [
                        styles.glassSendActiveBtn,
                        {
                          backgroundColor: pressed ? colors.brandPressed : colors.brand,
                        },
                      ]}
                    >
                      <Ionicons name="arrow-up" size={20} color="#FFFFFF" />
                    </Pressable>
                  ) : (
                    <GlassView
                      glassEffectStyle="regular"
                      colorScheme={glassColorScheme}
                      style={styles.glassCircleBtn}
                    >
                      <View style={styles.glassCirclePress}>
                        {createReplyMutation.isPending ? (
                          <ActivityIndicator size="small" color={colors.brand} />
                        ) : (
                          <Ionicons name="arrow-up" size={20} color={colors.textTertiary} />
                        )}
                      </View>
                    </GlassView>
                  )}
                </GlassContainer>
                {stickerPanelOpen ? (
                  <NodeSeekStickerPanel
                    onSelectSticker={handleInsertReplySticker}
                    onClose={() => setStickerPanelOpen(false)}
                    bottomInset={bottomSafeInset}
                    style={styles.glassStickerPanel}
                  />
                ) : null}
              </>
            ) : (
              <GlassContainer spacing={8} style={styles.glassIdleRow}>
                <GlassView
                  glassEffectStyle="regular"
                  isInteractive
                  colorScheme={glassColorScheme}
                  style={styles.glassCircleBtn}
                >
                  <Pressable
                    onPress={() => {
                      void Haptics.selectionAsync();
                      handleOpenComposer();
                    }}
                    accessibilityRole="button"
                    accessibilityLabel="回复"
                    style={({ pressed }) => [
                      styles.glassCirclePress,
                      { opacity: pressed ? 0.72 : 1 },
                    ]}
                  >
                    <Ionicons name="chatbubble-outline" size={20} color={colors.textPrimary} />
                  </Pressable>
                </GlassView>

                <GlassView
                  glassEffectStyle="regular"
                  isInteractive
                  colorScheme={glassColorScheme}
                  style={styles.glassActionsPill}
                >
                  <Pressable
                    hitSlop={6}
                    disabled={toggleFavoriteMutation.isPending}
                    onPress={() => void handleToggleFavorite()}
                    accessibilityRole="button"
                    accessibilityLabel={isCollected ? '取消收藏' : '收藏'}
                    style={({ pressed }) => [
                      styles.glassActionItem,
                      { opacity: pressed ? 0.65 : 1 },
                    ]}
                  >
                    <Ionicons
                      name={isCollected ? 'bookmark' : 'bookmark-outline'}
                      size={20}
                      color={isCollected ? colors.brand : colors.textPrimary}
                    />
                  </Pressable>
                  <Pressable
                    hitSlop={6}
                    disabled={isTopicThanked || thankTopicMutation.isPending}
                    onPress={() => {
                      void Haptics.selectionAsync();
                      handleThankTopic();
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={isTopicThanked ? '已感谢' : '感谢'}
                    style={({ pressed }) => [
                      styles.glassActionItem,
                      { opacity: pressed && !isTopicThanked ? 0.65 : 1 },
                    ]}
                  >
                    <Ionicons
                      name={isTopicThanked ? 'heart' : 'heart-outline'}
                      size={21}
                      color={isTopicThanked ? colors.brand : colors.textPrimary}
                    />
                  </Pressable>
                </GlassView>
              </GlassContainer>
            )}
          </Animated.View>
        ) : (
          <Animated.View
            style={[
              styles.composerContainer,
              {
                backgroundColor: colors.card,
                borderTopColor: colors.divider,
              },
              composerAnimatedStyle,
            ]}
          >
            {composerOpen ? (
              <>
                <View style={styles.composerRow}>
                  <Pressable
                    hitSlop={8}
                    onPress={() => {
                      setReplyText('');
                      replySelectionRef.current = null;
                      setStickerPanelOpen(false);
                      setComposerOpen(false);
                      Keyboard.dismiss();
                    }}
                    accessibilityRole="button"
                    accessibilityLabel="关闭回复框"
                    style={styles.bottomActionBtn}
                  >
                    <Ionicons name="close-circle-outline" size={22} color={colors.iconInactive} />
                  </Pressable>
                  <TextInput
                    ref={inputRef}
                    autoFocus
                    value={replyText}
                    onChangeText={setReplyText}
                    onFocus={() => setStickerPanelOpen(false)}
                    onSelectionChange={(e) => {
                      replySelectionRef.current = e.nativeEvent.selection;
                    }}
                    placeholder="添加回复..."
                    placeholderTextColor={colors.textTertiary}
                    multiline
                    style={[
                      styles.composerInput,
                      {
                        backgroundColor: colors.surface2,
                        color: colors.textPrimary,
                      },
                    ]}
                  />
                  {ENABLE_IMAGE_UPLOAD ? (
                    <Pressable
                      hitSlop={6}
                      disabled={isUploadingImage}
                      onPress={() => void pickAndUploadImage()}
                      accessibilityRole="button"
                      accessibilityLabel="上传图片"
                      style={({ pressed }) => [
                        styles.bottomActionBtn,
                        {
                          backgroundColor: `${colors.brand}16`,
                          opacity: isUploadingImage ? 0.6 : pressed ? 0.7 : 1,
                        },
                      ]}
                    >
                      {isUploadingImage ? (
                        <ActivityIndicator size="small" color={colors.brand} />
                      ) : (
                        <Ionicons name="image-outline" size={18} color={colors.brand} />
                      )}
                    </Pressable>
                  ) : null}
                  <Pressable
                    hitSlop={6}
                    onPress={handleToggleReplyStickerPanel}
                    accessibilityRole="button"
                    accessibilityLabel={stickerPanelOpen ? '切换键盘' : '插入表情'}
                    style={({ pressed }) => [
                      styles.bottomActionBtn,
                      {
                        backgroundColor: stickerPanelOpen ? colors.brand : `${colors.brand}16`,
                        opacity: pressed ? 0.7 : 1,
                      },
                    ]}
                  >
                    <Ionicons
                      name={stickerPanelOpen ? 'keypad-outline' : 'happy-outline'}
                      size={18}
                      color={stickerPanelOpen ? '#FFFFFF' : colors.brand}
                    />
                  </Pressable>
                  <Pressable
                    hitSlop={6}
                    onPress={() => {
                      void Haptics.selectionAsync();
                      setEncodeModalOpen(true);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel="Base64 编码插入"
                    style={({ pressed }) => [
                      styles.bottomActionBtn,
                      {
                        backgroundColor: `${colors.brand}16`,
                        opacity: pressed ? 0.7 : 1,
                      },
                    ]}
                  >
                    <Ionicons name="lock-closed-outline" size={18} color={colors.brand} />
                  </Pressable>
                  <Pressable
                    onPress={() => void handleSubmitReply()}
                    disabled={!replyText.trim() || createReplyMutation.isPending}
                    accessibilityRole="button"
                    accessibilityLabel="发送回复"
                    style={({ pressed }) => [
                      styles.sendBtn,
                      {
                        backgroundColor:
                          !replyText.trim() || createReplyMutation.isPending
                            ? colors.surface2
                            : pressed
                              ? colors.brandPressed
                              : colors.brand,
                      },
                    ]}
                  >
                    {createReplyMutation.isPending ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <Ionicons
                        name="arrow-up"
                        size={18}
                        color={replyText.trim() ? '#FFFFFF' : colors.textTertiary}
                      />
                    )}
                  </Pressable>
                </View>
                {stickerPanelOpen ? (
                  <NodeSeekStickerPanel
                    onSelectSticker={handleInsertReplySticker}
                    onClose={() => setStickerPanelOpen(false)}
                    bottomInset={bottomSafeInset}
                    style={styles.solidStickerPanel}
                  />
                ) : null}
              </>
            ) : (
              <View style={styles.composerRow}>
                <View style={styles.solidIdleRow}>
                <Pressable
                  hitSlop={6}
                  onPress={() => {
                    void Haptics.selectionAsync();
                    handleOpenComposer();
                  }}
                  accessibilityRole="button"
                  accessibilityLabel="回复"
                  style={({ pressed }) => [
                    styles.bottomActionBtn,
                    {
                      backgroundColor: colors.surface2,
                      opacity: pressed ? 0.72 : 1,
                    },
                  ]}
                >
                  <Ionicons name="chatbubble-outline" size={20} color={colors.textPrimary} />
                </Pressable>
                <View style={styles.solidIdleRight}>
                  <Pressable
                    hitSlop={6}
                    disabled={toggleFavoriteMutation.isPending}
                    onPress={() => void handleToggleFavorite()}
                    accessibilityRole="button"
                    accessibilityLabel={isCollected ? '取消收藏' : '收藏'}
                    style={({ pressed }) => [
                      styles.bottomActionBtn,
                      { opacity: pressed ? 0.65 : 1 },
                    ]}
                  >
                    <Ionicons
                      name={isCollected ? 'bookmark' : 'bookmark-outline'}
                      size={21}
                      color={isCollected ? colors.brand : colors.textSecondary}
                    />
                  </Pressable>
                  <Pressable
                    hitSlop={6}
                    disabled={isTopicThanked || thankTopicMutation.isPending}
                    onPress={() => {
                      void Haptics.selectionAsync();
                      handleThankTopic();
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={isTopicThanked ? '已感谢' : '感谢'}
                    style={({ pressed }) => [
                      styles.bottomActionBtn,
                      { opacity: pressed && !isTopicThanked ? 0.65 : 1 },
                    ]}
                  >
                    <Ionicons
                      name={isTopicThanked ? 'heart' : 'heart-outline'}
                      size={22}
                      color={isTopicThanked ? colors.brand : colors.textSecondary}
                    />
                  </Pressable>
                </View>
              </View>
            </View>
            )}
          </Animated.View>
        )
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
    </>
  );

  if (embedded) {
    return (
      <View style={[styles.embeddedRoot, { backgroundColor: colors.canvas }]}>
        <View
          style={[
            styles.embeddedHeader,
            { backgroundColor: colors.card, borderBottomColor: colors.divider },
          ]}
        >
          {onEmbeddedBack ? (
            <Pressable
              hitSlop={8}
              onPress={() => {
                void Haptics.selectionAsync();
                onEmbeddedBack();
              }}
              accessibilityRole="button"
              accessibilityLabel="返回节点列表"
              style={({ pressed }) => [styles.embeddedBackBtn, pressed && { opacity: 0.65 }]}
            >
              <Ionicons name="chevron-back" size={20} color={colors.brand} />
              <Text
                style={[typography.body, styles.embeddedBackText, { color: colors.brand }]}
                numberOfLines={1}
              >
                {embeddedBackLabel || '返回'}
              </Text>
            </Pressable>
          ) : null}
          <Text
            style={[typography.navTitle, styles.embeddedTitle, { color: colors.textPrimary }]}
            numberOfLines={1}
          >
            {topic?.node?.title || '主题详情'}
          </Text>
          <View style={styles.embeddedActions}>
            <Pressable
              hitSlop={8}
              onPress={() => {
                void Haptics.selectionAsync();
                router.push({ pathname: '/topic/[id]', params: { id: String(topicId) } });
              }}
              accessibilityRole="button"
              accessibilityLabel="全屏阅读"
              style={({ pressed }) => [styles.embeddedActionBtn, pressed && { opacity: 0.65 }]}
            >
              <Ionicons name="expand-outline" size={18} color={colors.textSecondary} />
            </Pressable>
            {!isTopicModerated ? (
              <Pressable
                hitSlop={8}
                onPress={() => {
                  void Haptics.selectionAsync();
                  handleTopicMore();
                }}
                accessibilityRole="button"
                accessibilityLabel="更多操作"
                style={({ pressed }) => [styles.embeddedActionBtn, pressed && { opacity: 0.65 }]}
              >
                <Ionicons name="ellipsis-horizontal-circle" size={20} color={colors.textPrimary} />
              </Pressable>
            ) : null}
          </View>
        </View>
        <View style={styles.embeddedBody}>{mainBody}</View>
      </View>
    );
  }

  return (
    <SafeScreen>
      <Stack.Screen
        options={{
          title: topic?.node?.title || '主题详情',
        }}
      />
      {!isTopicModerated ? (
        <Stack.Toolbar placement="right">
          <Stack.Toolbar.Button
            icon="ellipsis.circle"
            accessibilityLabel="更多操作"
            onPress={() => {
              void Haptics.selectionAsync();
              handleTopicMore();
            }}
          >
            更多
          </Stack.Toolbar.Button>
        </Stack.Toolbar>
      ) : null}
      {!isTopicModerated && isDuo && !composerOpen ? (
        <Stack.Toolbar
          placement="bottom"
          tintColor={colors.textPrimary}
          backgroundColor={colors.card}
        >
          <Stack.Toolbar.Button
            icon="bubble.left"
            accessibilityLabel="回复"
            onPress={() => {
              void Haptics.selectionAsync();
              handleOpenComposer();
            }}
          >
            回复
          </Stack.Toolbar.Button>
          <Stack.Toolbar.Spacer />
          <Stack.Toolbar.Button
            icon={isCollected ? 'bookmark.fill' : 'bookmark'}
            tintColor={isCollected ? colors.brand : undefined}
            disabled={toggleFavoriteMutation.isPending}
            accessibilityLabel={isCollected ? '取消收藏' : '收藏'}
            onPress={() => {
              void Haptics.selectionAsync();
              void handleToggleFavorite();
            }}
          >
            {isCollected ? '已收藏' : '收藏'}
          </Stack.Toolbar.Button>
          <Stack.Toolbar.Button
            icon={isTopicThanked ? 'heart.fill' : 'heart'}
            tintColor={isTopicThanked ? colors.brand : undefined}
            disabled={isTopicThanked || thankTopicMutation.isPending}
            accessibilityLabel={isTopicThanked ? '已感谢' : '感谢'}
            onPress={() => {
              void Haptics.selectionAsync();
              handleThankTopic();
            }}
          >
            {isTopicThanked ? '已感谢' : '感谢'}
          </Stack.Toolbar.Button>
        </Stack.Toolbar>
      ) : null}
      {mainBody}
    </SafeScreen>
  );
}

const styles = StyleSheet.create({
  headerBtn: {
    paddingHorizontal: 4,
  },
  listContent: {
    paddingBottom: spacing.xl,
  },
  topicHeader: {
    padding: spacing.lg,
    gap: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  authorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  authorPressable: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  avatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
  },
  avatarPlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  authorMeta: {
    flex: 1,
    gap: 2,
  },
  authorNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  nodePill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.soft,
  },
  title: {
    fontSize: 20,
    lineHeight: 27,
  },
  body: {
    lineHeight: 22,
  },
  supplementsWrap: {
    gap: spacing.sm,
  },
  supplementBox: {
    padding: spacing.md,
    borderRadius: radius.md,
    borderLeftWidth: 3,
    gap: 4,
  },
  repliesDivider: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  replyModeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 6,
  },
  replyModeBtnText: {
    fontSize: 12,
    fontWeight: '600',
    lineHeight: 16,
  },
  footerLoading: {
    paddingVertical: spacing.lg,
    alignItems: 'center',
  },
  composerContainer: {
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  composerRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
  },
  solidStickerPanel: {
    marginTop: spacing.sm,
  },
  composerInput: {
    flex: 1,
    minHeight: 38,
    maxHeight: 116,
    borderRadius: 19,
    paddingHorizontal: 14,
    paddingTop: 9,
    paddingBottom: 9,
    fontSize: 15,
    lineHeight: 20,
  },
  composerPlaceholder: {
    flex: 1,
    height: 38,
    borderRadius: 19,
    paddingHorizontal: 14,
    justifyContent: 'center',
  },
  composerPlaceholderText: {
    fontSize: 15,
  },
  bottomActionBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  glassComposerOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.xs,
  },
  glassComposerRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
  },
  glassIdleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
  },
  solidIdleRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  solidIdleRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  glassInputPill: {
    flex: 1,
    minHeight: 44,
    borderRadius: 22,
    justifyContent: 'center',
    overflow: 'hidden',
  },
  glassComposerInput: {
    minHeight: 44,
    maxHeight: 120,
    paddingHorizontal: 16,
    paddingTop: 11,
    paddingBottom: 11,
    fontSize: 15,
    lineHeight: 20,
  },
  glassPlaceholderPress: {
    height: 44,
    paddingHorizontal: 16,
    justifyContent: 'center',
  },
  glassActionsPill: {
    height: 44,
    borderRadius: 22,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 6,
    gap: 2,
    overflow: 'hidden',
  },
  glassComposerToolsPill: {
    height: 44,
    borderRadius: 22,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 4,
    overflow: 'hidden',
  },
  glassComposerToolItem: {
    width: 34,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  glassStickerPanel: {
    marginHorizontal: -spacing.md,
    marginTop: spacing.sm,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
  },
  glassActionItem: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  glassCircleBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    overflow: 'hidden',
  },
  glassCirclePress: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  glassSendActiveBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  embeddedRoot: {
    flex: 1,
  },
  embeddedHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
    paddingLeft: spacing.md,
    paddingRight: spacing.xs,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: spacing.xs,
  },
  embeddedBackBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
    paddingRight: 4,
    maxWidth: 120,
  },
  embeddedBackText: {
    fontWeight: '500',
  },
  embeddedTitle: {
    flex: 1,
    paddingLeft: spacing.xs,
  },
  embeddedActions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  embeddedActionBtn: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  embeddedBody: {
    flex: 1,
  },
  editTopicChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.pill,
    marginRight: 6,
  },
  replyModeSegment: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 2,
    borderRadius: radius.pill,
    gap: 2,
  },
  replyModeNative: {
    width: 168,
  },
});
