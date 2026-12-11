import Ionicons from '@react-native-vector-icons/ionicons';
import * as Haptics from 'expo-haptics';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Keyboard,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import Animated, { useAnimatedKeyboard, useAnimatedStyle } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useMessageThread, useSendMessage, NodeSeekApiError, type PrivateMessage } from '@/api';
import { AvatarImage } from '@/components/AvatarImage';
import { EmptyState } from '@/components/EmptyState';
import {
  NODESEEK_STICKER_PANEL_BODY_HEIGHT,
  NodeSeekStickerPanel,
} from '@/components/NodeSeekStickerPanel';
import { RichContent } from '@/components/RichContent';
import { SafeScreen } from '@/components/SafeScreen';
import { useAuth } from '@/store/AuthProvider';
import { useAppTheme } from '@/theme/ThemeProvider';
import { spacing } from '@/theme/tokens';
import {
  insertNodeSeekStickerToken,
  type NodeSeekStickerItem,
  type TextSelectionRange,
} from '@/utils/nodeseekStickers';
import { toastError } from '@/utils/toast';

/** 两条消息间隔超过 5 分钟时插入时间分隔 */
const TIME_GAP_SECONDS = 5 * 60;

type ChatRow =
  | { type: 'time'; key: string; created: number }
  | { type: 'message'; key: string; message: PrivateMessage };

function formatChatTime(ts: number): string {
  const date = new Date(ts * 1000);
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const hm = `${pad(date.getHours())}:${pad(date.getMinutes())}`;
  const sameDay = date.toDateString() === now.toDateString();
  if (sameDay) return hm;
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString()) return `昨天 ${hm}`;
  if (date.getFullYear() === now.getFullYear()) {
    return `${date.getMonth() + 1}月${date.getDate()}日 ${hm}`;
  }
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日 ${hm}`;
}

function looksLikeHtml(text: string): boolean {
  return /<\/?(?:p|br|div|span|a|img|strong|em|code|pre|blockquote|ul|ol|li)\b/i.test(text);
}

function MessageBubble({
  message,
  peerAvatar,
  onPressPeer,
}: {
  message: PrivateMessage;
  peerAvatar?: string;
  onPressPeer: () => void;
}) {
  const { colors } = useAppTheme();
  const html = looksLikeHtml(message.content);

  const bubble = (
    <View
      style={[
        styles.bubble,
        message.isMine
          ? [styles.bubbleMine, { backgroundColor: `${colors.brand}24` }]
          : [styles.bubbleTheirs, { backgroundColor: colors.card }],
        message.pending && { opacity: 0.6 },
      ]}
    >
      <RichContent
        content={html ? undefined : message.content}
        contentRendered={html ? message.content : undefined}
      />
    </View>
  );

  if (message.isMine) {
    return (
      <View style={[styles.messageRow, styles.messageRowMine]}>
        {message.pending ? (
          <ActivityIndicator size="small" color={colors.textTertiary} style={styles.pendingSpinner} />
        ) : null}
        {bubble}
      </View>
    );
  }

  return (
    <View style={styles.messageRow}>
      <Pressable onPress={onPressPeer} hitSlop={6}>
        <AvatarImage
          uri={peerAvatar}
          style={[styles.peerAvatar, { backgroundColor: colors.surface2 }]}
          iconSize={16}
        />
      </Pressable>
      {bubble}
    </View>
  );
}

export default function MessageThreadScreen() {
  const { colors } = useAppTheme();
  const { hasWebSession } = useAuth();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ uid?: string; name?: string }>();
  const peerUid = Number(params.uid) || 0;

  const { data, isLoading, error, refetch, isRefetching } = useMessageThread(peerUid);
  const sendMutation = useSendMessage(peerUid);

  const [draft, setDraft] = useState('');
  const [stickerPanelOpen, setStickerPanelOpen] = useState(false);
  const inputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const selectionRef = useRef<TextSelectionRange | null>(null);

  const peerName = data?.peer.username || params.name || `用户 ${peerUid}`;
  const peerAvatar = data?.peer.avatar;

  // 倒序 FlatList：最新消息贴底，键盘弹出 / 新消息无需手动滚动
  const rows = useMemo<ChatRow[]>(() => {
    const list = data?.messages ?? [];
    const out: ChatRow[] = [];
    let prevCreated = 0;
    for (const message of list) {
      if (!prevCreated || message.created - prevCreated > TIME_GAP_SECONDS) {
        out.push({ type: 'time', key: `t-${message.id}`, created: message.created });
      }
      out.push({ type: 'message', key: `m-${message.id}`, message });
      prevCreated = message.created;
    }
    return out.reverse();
  }, [data?.messages]);

  const keyboard = useAnimatedKeyboard();
  const bottomInset = Math.max(insets.bottom, spacing.sm);
  const composerStyle = useAnimatedStyle(() => {
    if (stickerPanelOpen) {
      return { paddingBottom: 0 };
    }
    return { paddingBottom: Math.max(bottomInset, keyboard.height.value + spacing.sm) };
  }, [bottomInset, stickerPanelOpen]);

  const handleOpenPeer = useCallback(() => {
    if (!peerName) return;
    router.push({ pathname: '/member/[username]', params: { username: peerName } });
  }, [peerName]);

  const handleSend = useCallback(async () => {
    const content = draft.trim();
    if (!content || sendMutation.isPending) return;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setDraft('');
    selectionRef.current = null;
    try {
      await sendMutation.mutateAsync(content);
    } catch (err) {
      setDraft(content);
      if (
        err instanceof NodeSeekApiError &&
        (err.code === 'CHALLENGE_REQUIRED' || err.code === 'UNAUTHORIZED')
      ) {
        router.push('/web-signin');
      }
      toastError('私信发送失败', err instanceof Error ? err.message : '请稍后重试');
    }
  }, [draft, sendMutation]);

  const handleSelectSticker = useCallback((item: NodeSeekStickerItem) => {
    setDraft((prev) => {
      const next = insertNodeSeekStickerToken(prev, item.token, selectionRef.current);
      selectionRef.current = { start: next.caretOffset, end: next.caretOffset };
      return next.text;
    });
  }, []);

  const handleToggleSticker = useCallback(() => {
    void Haptics.selectionAsync();
    if (stickerPanelOpen) {
      setStickerPanelOpen(false);
      setTimeout(() => inputRef.current?.focus(), 40);
    } else {
      Keyboard.dismiss();
      setStickerPanelOpen(true);
    }
  }, [stickerPanelOpen]);

  if (!hasWebSession) {
    return (
      <SafeScreen>
        <Stack.Screen options={{ title: '私信' }} />
        <EmptyState
          icon="chatbubbles-outline"
          title="登录后查看私信"
          actionLabel="登录 NodeSeek"
          onAction={() => router.push('/web-signin')}
        />
      </SafeScreen>
    );
  }

  const canSend = draft.trim().length > 0 && !sendMutation.isPending;

  return (
    <SafeScreen>
      <Stack.Screen options={{ title: peerName }} />
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Button
          icon="safari"
          accessibilityLabel="网页打开"
          onPress={() => {
            void Haptics.selectionAsync();
            router.push({
              pathname: '/in-app-browser',
              params: {
                url: `https://www.nodeseek.com/notification#/message?mode=talk&to=${peerUid}`,
              },
            });
          }}
        >
          网页打开
        </Stack.Toolbar.Button>
        <Stack.Toolbar.Button icon="person.crop.circle" onPress={handleOpenPeer}>
          主页
        </Stack.Toolbar.Button>
      </Stack.Toolbar>

      <View style={[styles.flex, { backgroundColor: colors.canvas }]}>
        {isLoading && !data ? (
          <EmptyState loading title="正在读取聊天记录..." />
        ) : error && !data ? (
          <EmptyState
            icon="cloud-offline-outline"
            title="读取私信失败"
            description={error instanceof Error ? error.message : '请稍后重试'}
            actionLabel="重试"
            onAction={() => void refetch()}
          />
        ) : (
          <FlatList
            data={rows}
            inverted
            keyExtractor={(item) => item.key}
            keyboardDismissMode="interactive"
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.listContent}
            ListFooterComponent={
              isRefetching ? (
                <ActivityIndicator style={styles.topSpinner} color={colors.textTertiary} />
              ) : undefined
            }
            ListEmptyComponent={
              <View style={styles.emptyWrap}>
                <Text style={[styles.emptyText, { color: colors.textTertiary }]}>
                  还没有聊天记录，打个招呼吧
                </Text>
              </View>
            }
            renderItem={({ item }) =>
              item.type === 'time' ? (
                <Text style={[styles.timeLabel, { color: colors.textTertiary }]}>
                  {formatChatTime(item.created)}
                </Text>
              ) : (
                <MessageBubble
                  message={item.message}
                  peerAvatar={peerAvatar}
                  onPressPeer={handleOpenPeer}
                />
              )
            }
          />
        )}

        <Animated.View
          style={[
            styles.composer,
            { backgroundColor: colors.card, borderTopColor: colors.divider },
            composerStyle,
          ]}
        >
          <View style={styles.composerRow}>
            <Pressable
              hitSlop={6}
              onPress={handleToggleSticker}
              accessibilityRole="button"
              accessibilityLabel={stickerPanelOpen ? '切换键盘' : '插入表情'}
              style={({ pressed }) => [styles.iconBtn, { opacity: pressed ? 0.6 : 1 }]}
            >
              <Ionicons
                name={stickerPanelOpen ? 'keypad-outline' : 'happy-outline'}
                size={24}
                color={colors.textSecondary}
              />
            </Pressable>
            <TextInput
              ref={inputRef}
              value={draft}
              onChangeText={setDraft}
              onFocus={() => setStickerPanelOpen(false)}
              onSelectionChange={(e) => {
                selectionRef.current = e.nativeEvent.selection;
              }}
              placeholder="发私信..."
              placeholderTextColor={colors.textTertiary}
              multiline
              style={[
                styles.input,
                { backgroundColor: colors.surface2, color: colors.textPrimary },
              ]}
            />
            <Pressable
              onPress={() => void handleSend()}
              disabled={!canSend}
              accessibilityRole="button"
              accessibilityLabel="发送私信"
              style={({ pressed }) => [
                styles.sendBtn,
                {
                  backgroundColor: canSend
                    ? pressed
                      ? colors.brandPressed
                      : colors.brand
                    : colors.surface2,
                },
              ]}
            >
              {sendMutation.isPending ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Ionicons
                  name="arrow-up"
                  size={18}
                  color={canSend ? '#FFFFFF' : colors.textTertiary}
                />
              )}
            </Pressable>
          </View>
          {stickerPanelOpen ? (
            <NodeSeekStickerPanel
              onSelectSticker={handleSelectSticker}
              onClose={() => setStickerPanelOpen(false)}
              bottomInset={bottomInset}
              height={NODESEEK_STICKER_PANEL_BODY_HEIGHT}
              style={styles.stickerPanel}
            />
          ) : null}
        </Animated.View>
      </View>
    </SafeScreen>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  listContent: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    flexGrow: 1,
  },
  topSpinner: {
    marginVertical: spacing.sm,
  },
  emptyWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    // inverted 列表中空状态会被翻转，这里翻回来
    transform: [{ scaleY: -1 }],
    paddingVertical: spacing.xxl,
  },
  emptyText: {
    fontSize: 14,
  },
  timeLabel: {
    alignSelf: 'center',
    fontSize: 12,
    marginVertical: spacing.sm,
  },
  messageRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: spacing.sm,
    marginVertical: 4,
  },
  messageRowMine: {
    justifyContent: 'flex-end',
  },
  peerAvatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
  },
  bubble: {
    maxWidth: '78%',
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: 2,
    borderRadius: 18,
    borderCurve: 'continuous',
  },
  bubbleMine: {
    borderBottomRightRadius: 6,
  },
  bubbleTheirs: {
    borderBottomLeftRadius: 6,
  },
  pendingSpinner: {
    marginBottom: 8,
  },
  composer: {
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  composerRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: spacing.xs,
    paddingHorizontal: spacing.sm,
    paddingTop: spacing.sm,
  },
  iconBtn: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  input: {
    flex: 1,
    minHeight: 38,
    maxHeight: 120,
    borderRadius: 19,
    paddingHorizontal: 14,
    paddingTop: 9,
    paddingBottom: 9,
    fontSize: 16,
    lineHeight: 20,
  },
  sendBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stickerPanel: {
    marginTop: spacing.sm,
  },
});

