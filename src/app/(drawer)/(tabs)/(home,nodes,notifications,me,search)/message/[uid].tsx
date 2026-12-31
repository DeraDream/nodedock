import Ionicons from '@react-native-vector-icons/ionicons';
import * as Haptics from 'expo-haptics';
import type { ImagePickerAsset } from 'expo-image-picker';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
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

import {
  ENABLE_IMAGE_UPLOAD,
  useMessageThread,
  useSendMessage,
  NodeSeekApiError,
  type PrivateMessage,
} from '@/api';
import { AvatarImage } from '@/components/AvatarImage';
import { EmptyState } from '@/components/EmptyState';
import { MessageImageTray } from '@/components/MessageImageTray';
import {
  NODESEEK_STICKER_PANEL_BODY_HEIGHT,
  NodeSeekStickerPanel,
} from '@/components/NodeSeekStickerPanel';
import { RichContent } from '@/components/RichContent';
import { SafeScreen } from '@/components/SafeScreen';
import { pickImages, uploadImageToNodeImage } from '@/services/nodeImageUpload';
import { useAuth } from '@/store/AuthProvider';
import { useNodeImageConfig } from '@/store/NodeImageProvider';
import { useAppTheme } from '@/theme/ThemeProvider';
import { spacing } from '@/theme/tokens';
import { MESSAGE_IMAGE_LIMIT, prepareImageMessage } from '@/utils/messageImages';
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
        /<img\b|!\[[^\]\n]*\]\(/i.test(message.content) && styles.imageBubble,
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
          <ActivityIndicator
            size="small"
            color={colors.textTertiary}
            style={styles.pendingSpinner}
          />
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
  const { accountKey } = useAuth();
  const params = useLocalSearchParams<{ uid?: string; name?: string }>();
  const peerUid = Number(params.uid) || 0;
  return <MessageThread key={`${accountKey}:${peerUid}`} peerUid={peerUid} name={params.name} />;
}

function MessageThread({ peerUid, name }: { peerUid: number; name?: string }) {
  const { colors } = useAppTheme();
  const { hasWebSession } = useAuth();
  const { apiKey, isConfigured } = useNodeImageConfig();
  const insets = useSafeAreaInsets();
  const [assets, setAssets] = useState<ImagePickerAsset[]>([]);
  const [sending, setSending] = useState(false);
  const [progress, setProgress] = useState(0);
  const uploaded = useRef(new Map<ImagePickerAsset, string>());
  const locked = useRef(false);
  const active = useRef(true);
  useEffect(() => {
    active.current = hasWebSession;
    return () => {
      active.current = false;
    };
  }, [hasWebSession]);

  const { data, isLoading, error, refetch, isRefetching } = useMessageThread(peerUid);
  const sendMutation = useSendMessage(peerUid);

  const [draft, setDraft] = useState('');
  const [stickerPanelOpen, setStickerPanelOpen] = useState(false);
  const inputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const selectionRef = useRef<TextSelectionRange | null>(null);

  const peerName = data?.peer.username || name || `用户 ${peerUid}`;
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
  });

  const handleOpenPeer = useCallback(() => {
    if (!peerName) return;
    router.push({
      pathname: '/member/[username]',
      params: { username: peerName, ...(peerUid > 0 ? { uid: String(peerUid) } : {}) },
    });
  }, [peerName, peerUid]);

  const checkImageConfig = () => {
    if (isConfigured) return true;
    Alert.alert('未配置 NodeImage 图床', '请先授权 NodeImage，图片会在点击发送后上传。', [
      { text: '取消', style: 'cancel' },
      { text: '去授权', onPress: () => router.push('/nodeimage-config') },
    ]);
    return false;
  };

  const handlePickImages = async () => {
    if (locked.current || assets.length >= MESSAGE_IMAGE_LIMIT || !checkImageConfig()) return;
    locked.current = true;
    Keyboard.dismiss();
    setStickerPanelOpen(false);
    try {
      const picked = await pickImages(MESSAGE_IMAGE_LIMIT - assets.length, '选择私信图片');
      if (active.current && picked.length) setAssets((prev) => [...prev, ...picked]);
    } catch (err) {
      if (active.current) toastError('选择图片失败', err instanceof Error ? err.message : '请重试');
    } finally {
      locked.current = false;
    }
  };

  const canSend = peerUid > 0 && Boolean(draft.trim() || assets.length) && !sending;
  const handleSend = async () => {
    if (!canSend || locked.current || (assets.length && !checkImageConfig())) return;
    locked.current = true;
    setSending(true);
    setStickerPanelOpen(false);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    try {
      const content = await prepareImageMessage(
        assets,
        draft,
        uploaded.current,
        async (asset, index) => {
          if (!active.current) throw new Error('会话已关闭');
          setProgress(index + 1);
          const result = await uploadImageToNodeImage(asset, apiKey);
          return result.markdownText;
        },
      );
      if (!active.current) return;
      setProgress(0);
      await sendMutation.mutateAsync(content);
      uploaded.current.clear();
      setAssets([]);
      setDraft('');
      selectionRef.current = null;
    } catch (err) {
      if (!active.current) return;
      if (
        err instanceof NodeSeekApiError &&
        (err.code === 'CHALLENGE_REQUIRED' || err.code === 'UNAUTHORIZED')
      ) {
        router.push('/web-signin');
      }
      toastError('私信发送失败', err instanceof Error ? err.message : '请稍后重试');
    } finally {
      locked.current = false;
      setSending(false);
      setProgress(0);
    }
  };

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
          {assets.length > 0 ? (
            <MessageImageTray
              assets={assets}
              busy={sending}
              progress={progress}
              onAdd={handlePickImages}
              onRemove={(asset) => {
                uploaded.current.delete(asset);
                setAssets((prev) => prev.filter((entry) => entry !== asset));
              }}
            />
          ) : null}
          <View style={styles.composerRow}>
            {ENABLE_IMAGE_UPLOAD ? (
              <Pressable
                hitSlop={2}
                accessibilityRole="button"
                accessibilityLabel="选择私信图片"
                disabled={sending || assets.length >= MESSAGE_IMAGE_LIMIT}
                onPress={handlePickImages}
                style={({ pressed }) => [styles.iconBtn, pressed && { opacity: 0.6 }]}
              >
                <Ionicons
                  name="image-outline"
                  size={24}
                  color={
                    sending || assets.length >= MESSAGE_IMAGE_LIMIT
                      ? colors.textTertiary
                      : colors.textSecondary
                  }
                />
              </Pressable>
            ) : null}
            <Pressable
              hitSlop={2}
              disabled={sending}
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
              editable={!sending}
              placeholder={assets.length ? '配上文字…' : '发私信...'}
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
              {sending ? (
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
  imageBubble: {
    width: '78%',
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
