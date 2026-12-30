import Ionicons from '@react-native-vector-icons/ionicons';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { SymbolView } from 'expo-symbols';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  ActionSheetIOS,
  Alert,
  Keyboard,
  LayoutAnimation,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ENABLE_IMAGE_UPLOAD } from '@/api';
import { startReplyEditorSession, type ReplyEditorSession } from '@/store/replyEditorSession';
import { DiagonalArrowsIcon } from '@/components/DiagonalArrowsIcon';
import { NodeSeekStickerPanel } from '@/components/NodeSeekStickerPanel';
import { useNodeImageUpload } from '@/hooks/useNodeImageUpload';
import { useAppTheme } from '@/theme/ThemeProvider';
import { radius, spacing } from '@/theme/tokens';
import {
  insertNodeSeekStickerToken,
  type NodeSeekStickerItem,
  type TextSelectionRange,
} from '@/utils/nodeseekStickers';

export interface EditContentModalTarget {
  mode: 'reply' | 'topic';
  commentId?: number;
  floor: number;
  initialTitle?: string;
  initialContent: string;
}

interface EditContentModalProps {
  target: EditContentModalTarget | null;
  submitting: boolean;
  onClose: () => void;
  onSubmit: (payload: { title?: string; content: string }) => void;
}

export function EditContentModal({ target, submitting, onClose, onSubmit }: EditContentModalProps) {
  const { colors, typography } = useAppTheme();
  const insets = useSafeAreaInsets();
  const bodyInputRef = useRef<React.ComponentRef<typeof TextInput>>(null);

  const [draftTitle, setDraftTitle] = useState('');
  const [draftContent, setDraftContent] = useState('');
  const [stickerPanelOpen, setStickerPanelOpen] = useState(false);
  const [smallVisible, setSmallVisible] = useState(true);
  const pendingSessionRef = useRef<ReplyEditorSession | null>(null);
  const restoreKeyboardRef = useRef(true);
  const bodySelectionRef = useRef<TextSelectionRange | null>(null);

  useEffect(() => {
    if (target) {
      setDraftTitle(target.initialTitle ?? '');
      setDraftContent(target.initialContent ?? '');
      setStickerPanelOpen(false);
      setSmallVisible(true);
      restoreKeyboardRef.current = true;
      bodySelectionRef.current = null;
    }
  }, [target]);

  const handleSelectSticker = useCallback((item: NodeSeekStickerItem) => {
    setDraftContent((prev) => {
      const next = insertNodeSeekStickerToken(prev, item.token, bodySelectionRef.current);
      bodySelectionRef.current = { start: next.caretOffset, end: next.caretOffset };
      return next.text;
    });
  }, []);

  const handleToggleStickerPanel = useCallback(() => {
    void Haptics.selectionAsync();
    if (stickerPanelOpen) {
      setStickerPanelOpen(false);
      setTimeout(() => bodyInputRef.current?.focus(), 40);
    } else {
      Keyboard.dismiss();
      setStickerPanelOpen(true);
    }
  }, [stickerPanelOpen]);

  const handleImageUploaded = useCallback((markdownSnippet: string) => {
    setDraftContent((prev) => {
      if (!prev) return markdownSnippet;
      return prev.endsWith('\n') ? `${prev}${markdownSnippet}` : `${prev}\n${markdownSnippet}`;
    });
    setTimeout(() => bodyInputRef.current?.focus(), 60);
  }, []);

  const { isUploading, pickAndUpload } = useNodeImageUpload({
    onUploaded: handleImageUploaded,
  });

  const visible = Boolean(target);

  // pageSheet 弹窗顶部有下沉偏移，KeyboardAvoidingView 会少算这段高度，导致底部工具栏被输入法遮住。
  // 弹窗底部与屏幕底部对齐，直接以键盘高度作为底部留白即可精确贴合。
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  useEffect(() => {
    if (!visible) {
      setKeyboardHeight(0);
      return;
    }
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const animate = (duration?: number) => {
      LayoutAnimation.configureNext({
        duration: duration && duration > 0 ? duration : 250,
        update: { type: LayoutAnimation.Types.keyboard },
      });
    };
    const showSub = Keyboard.addListener(showEvent, (e) => {
      animate(e.duration);
      setKeyboardHeight(e.endCoordinates.height);
    });
    const hideSub = Keyboard.addListener(hideEvent, (e) => {
      animate(e.duration);
      setKeyboardHeight(0);
    });
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, [visible]);
  const isTopicMode = target?.mode === 'topic';
  const canSave =
    !submitting &&
    !isUploading &&
    draftContent.trim().length > 0 &&
    (!isTopicMode || draftTitle.trim().length > 0);

  const headerTitle = isTopicMode
    ? '编辑主题'
    : target?.floor
      ? `编辑回复 #${target.floor}`
      : '编辑回复';

  const isDirty = Boolean(
    target &&
    (draftContent !== (target.initialContent ?? '') ||
      (isTopicMode && draftTitle !== (target.initialTitle ?? ''))),
  );

  // iOS convention (Mail / Notes): confirm before discarding unsaved changes.
  const requestClose = () => {
    if (submitting) return;
    if (!isDirty) {
      onClose();
      return;
    }
    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions(
        {
          options: ['放弃修改', '继续编辑'],
          destructiveButtonIndex: 0,
          cancelButtonIndex: 1,
        },
        (idx) => {
          if (idx === 0) onClose();
        },
      );
      return;
    }
    Alert.alert('放弃修改？', '未保存的内容将丢失', [
      { text: '继续编辑', style: 'cancel' },
      { text: '放弃修改', style: 'destructive', onPress: onClose },
    ]);
  };

  if (target?.mode === 'reply') {
    const presentPendingPage = () => {
      const session = pendingSessionRef.current;
      if (!session) return;
      pendingSessionRef.current = null;
      router.push({ pathname: '/reply-editor', params: { id: String(session.id) } });
    };
    const openPage = () => {
      const session = startReplyEditorSession({
        mode: 'edit',
        text: draftContent,
        keyboardVisible: Keyboard.isVisible(),
        onChange: setDraftContent,
        onSubmit: (content) => onSubmit({ content }),
        onReturn: (snapshot) => {
          restoreKeyboardRef.current = snapshot.keyboardVisible;
          setSmallVisible(true);
        },
      });
      if (!session) return;
      pendingSessionRef.current = session;
      setStickerPanelOpen(false);
      Keyboard.dismiss();
      setSmallVisible(false);
      if (Platform.OS !== 'ios') setTimeout(presentPendingPage, 250);
    };
    return (
      <Modal
        visible={smallVisible}
        transparent
        animationType="fade"
        onRequestClose={requestClose}
        onDismiss={presentPendingPage}
        onShow={() => {
          if (restoreKeyboardRef.current)
            requestAnimationFrame(() => bodyInputRef.current?.focus());
          else Keyboard.dismiss();
        }}
      >
        <View style={{ flex: 1, justifyContent: 'flex-end' }}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={requestClose}
            accessibilityLabel="关闭编辑"
          />
          <View
            style={{
              marginHorizontal: 12,
              marginBottom: Math.max(insets.bottom, keyboardHeight) + 8,
              padding: 10,
              borderRadius: 22,
              overflow: 'hidden',
              backgroundColor:
                Platform.OS === 'ios' && isLiquidGlassAvailable() ? 'transparent' : colors.surface2,
            }}
          >
            {Platform.OS === 'ios' && isLiquidGlassAvailable() ? (
              <GlassView
                pointerEvents="none"
                glassEffectStyle="regular"
                colorScheme={colors.isDark ? 'dark' : 'light'}
                style={StyleSheet.absoluteFill}
              />
            ) : null}
            <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
              <TextInput
                ref={bodyInputRef}
                value={draftContent}
                onChangeText={setDraftContent}
                onSelectionChange={(event) => {
                  bodySelectionRef.current = event.nativeEvent.selection;
                }}
                multiline
                editable={!submitting}
                placeholder="修改你的回复内容..."
                placeholderTextColor={colors.textTertiary}
                style={[
                  typography.body,
                  {
                    color: colors.textPrimary,
                    minHeight: 38,
                    maxHeight: 128,
                    paddingHorizontal: 6,
                    flex: 1,
                    minWidth: 0,
                  },
                ]}
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="展开回复编辑器"
                disabled={isUploading || submitting}
                onPress={openPage}
                hitSlop={4}
                style={{ width: 34, height: 34, alignItems: 'center', justifyContent: 'center' }}
              >
                <DiagonalArrowsIcon direction="out" color={colors.textSecondary} />
              </Pressable>
            </View>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                paddingTop: 6,
              }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="关闭编辑"
                  onPress={requestClose}
                  style={[styles.iosCircleToolbarBtn, { backgroundColor: colors.surface2 }]}
                >
                  <Ionicons name="close" size={18} color={colors.textSecondary} />
                </Pressable>
                {ENABLE_IMAGE_UPLOAD ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="插入图片"
                    disabled={isUploading || submitting}
                    onPress={() => void pickAndUpload()}
                    style={[styles.iosCircleToolbarBtn, { backgroundColor: `${colors.brand}16` }]}
                  >
                    <Ionicons name="image-outline" size={18} color={colors.brand} />
                  </Pressable>
                ) : null}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={stickerPanelOpen ? '切换键盘' : '插入表情'}
                  disabled={submitting}
                  onPress={handleToggleStickerPanel}
                  style={[styles.iosCircleToolbarBtn, { backgroundColor: `${colors.brand}16` }]}
                >
                  <Ionicons
                    name={stickerPanelOpen ? 'keypad-outline' : 'happy-outline'}
                    size={18}
                    color={colors.brand}
                  />
                </Pressable>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="保存修改"
                disabled={!canSave}
                onPress={() => onSubmit({ content: draftContent })}
                style={[
                  styles.savePill,
                  { backgroundColor: canSave ? colors.brand : colors.surface2 },
                ]}
              >
                <Text style={{ color: canSave ? '#fff' : colors.textTertiary }}>保存</Text>
              </Pressable>
            </View>
          </View>
          {stickerPanelOpen ? (
            <NodeSeekStickerPanel
              onSelectSticker={handleSelectSticker}
              onClose={() => setStickerPanelOpen(false)}
              bottomInset={Math.max(insets.bottom, 10)}
            />
          ) : null}
        </View>
      </Modal>
    );
  }

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle={isTopicMode ? 'pageSheet' : 'overFullScreen'}
      transparent={!isTopicMode}
      onRequestClose={requestClose}
    >
      <View
        style={
          isTopicMode
            ? styles.root
            : { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.25)' }
        }
      >
        <View
          style={[
            isTopicMode
              ? styles.root
              : {
                  height: 210,
                  borderTopLeftRadius: 20,
                  borderTopRightRadius: 20,
                  overflow: 'hidden',
                  marginBottom: keyboardHeight,
                },
            { backgroundColor: colors.card, paddingBottom: isTopicMode ? keyboardHeight : 0 },
          ]}
        >
          {/* Native-styled iOS 26 Modal Sheet Grabber + Capsule Toolbar Header */}
          {Platform.OS === 'ios' ? (
            <View style={styles.grabberWrap}>
              <View
                style={[
                  styles.grabberPill,
                  {
                    backgroundColor: colors.isDark
                      ? 'rgba(255, 255, 255, 0.24)'
                      : 'rgba(60, 60, 67, 0.24)',
                  },
                ]}
              />
            </View>
          ) : null}

          <View
            style={[
              styles.header,
              {
                borderBottomColor: colors.divider,
                paddingTop: Platform.OS === 'android' ? Math.max(insets.top, 12) : 6,
              },
            ]}
          >
            <Pressable
              hitSlop={10}
              disabled={submitting}
              onPress={requestClose}
              accessibilityRole="button"
              accessibilityLabel="取消编辑"
              style={({ pressed }) => [pressed && { opacity: 0.65 }]}
            >
              {Platform.OS === 'ios' && isLiquidGlassAvailable() ? (
                <GlassView
                  glassEffectStyle="regular"
                  isInteractive
                  colorScheme={colors.isDark ? 'dark' : 'light'}
                  style={styles.iosCircleToolbarBtn}
                >
                  <SymbolView name="xmark" size={15} tintColor={colors.textPrimary} />
                </GlassView>
              ) : Platform.OS === 'ios' ? (
                <View style={[styles.iosCircleToolbarBtn, { backgroundColor: colors.surface2 }]}>
                  <SymbolView name="xmark" size={15} tintColor={colors.textSecondary} />
                </View>
              ) : (
                <View style={styles.sideBtn}>
                  <Text style={[typography.body, { color: colors.textSecondary }]}>取消</Text>
                </View>
              )}
            </Pressable>

            <Text style={[typography.navTitle, { color: colors.textPrimary }]}>{headerTitle}</Text>

            <Pressable
              hitSlop={10}
              disabled={!canSave}
              accessibilityRole="button"
              accessibilityLabel="保存修改"
              accessibilityState={{ disabled: !canSave, busy: submitting }}
              onPress={() => {
                void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                onSubmit({
                  title: isTopicMode ? draftTitle.trim() : undefined,
                  content: draftContent,
                });
              }}
              style={({ pressed }) => [
                styles.savePill,
                {
                  backgroundColor: canSave
                    ? pressed
                      ? colors.brandPressed
                      : colors.brand
                    : colors.surface2,
                },
              ]}
            >
              {submitting ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : Platform.OS === 'ios' ? (
                <View style={styles.iosSaveInner}>
                  <SymbolView
                    name="checkmark"
                    size={13}
                    weight="bold"
                    tintColor={canSave ? '#FFFFFF' : colors.textTertiary}
                  />
                  <Text
                    style={[
                      typography.button,
                      {
                        fontSize: 14,
                        color: canSave ? '#FFFFFF' : colors.textTertiary,
                      },
                    ]}
                  >
                    保存
                  </Text>
                </View>
              ) : (
                <Text
                  style={[
                    typography.button,
                    {
                      fontSize: 14,
                      color: canSave ? '#FFFFFF' : colors.textTertiary,
                    },
                  ]}
                >
                  保存
                </Text>
              )}
            </Pressable>
          </View>

          {/* Title Input (only when editing OP main post) */}
          {isTopicMode ? (
            <View style={[styles.titleBox, { borderBottomColor: colors.divider }]}>
              <TextInput
                value={draftTitle}
                onChangeText={setDraftTitle}
                onFocus={() => setStickerPanelOpen(false)}
                editable={!submitting}
                placeholder="主题标题"
                placeholderTextColor={colors.textTertiary}
                maxLength={120}
                style={[typography.postTitle, styles.titleInput, { color: colors.textPrimary }]}
              />
            </View>
          ) : null}

          {/* Markdown Body Editor */}
          <TextInput
            ref={bodyInputRef}
            autoFocus
            multiline
            editable={!submitting}
            value={draftContent}
            onChangeText={setDraftContent}
            onFocus={() => setStickerPanelOpen(false)}
            onSelectionChange={(e) => {
              bodySelectionRef.current = e.nativeEvent.selection;
            }}
            placeholder={isTopicMode ? '编辑主题正文（支持 Markdown）...' : '修改你的回复内容...'}
            placeholderTextColor={colors.textTertiary}
            textAlignVertical="top"
            style={[typography.body, styles.bodyInput, { color: colors.textPrimary }]}
          />

          {/* Bottom Helper Toolbar */}
          {isTopicMode ? (
            <View
              style={[
                styles.toolbar,
                {
                  borderTopColor: colors.divider,
                  backgroundColor: colors.card,
                  paddingBottom:
                    stickerPanelOpen || keyboardHeight > 0 ? 10 : Math.max(insets.bottom, 10),
                },
              ]}
            >
              <View style={styles.toolChipsRow}>
                {ENABLE_IMAGE_UPLOAD ? (
                  <Pressable
                    disabled={isUploading || submitting}
                    onPress={() => void pickAndUpload()}
                    accessibilityRole="button"
                    accessibilityLabel="插入图片"
                    style={({ pressed }) => [
                      styles.toolActionChip,
                      {
                        backgroundColor: `${colors.brand}16`,
                        opacity: isUploading || submitting ? 0.55 : pressed ? 0.72 : 1,
                      },
                    ]}
                  >
                    {isUploading ? (
                      <ActivityIndicator size="small" color={colors.brand} />
                    ) : (
                      <Ionicons name="image-outline" size={17} color={colors.brand} />
                    )}
                    <Text style={[typography.nodePill, { color: colors.brand }]}>
                      {isUploading ? '上传中...' : '图片'}
                    </Text>
                  </Pressable>
                ) : null}

                <Pressable
                  disabled={submitting}
                  onPress={handleToggleStickerPanel}
                  accessibilityRole="button"
                  accessibilityLabel={stickerPanelOpen ? '切换键盘' : '插入表情'}
                  style={({ pressed }) => [
                    styles.toolActionChip,
                    {
                      backgroundColor: stickerPanelOpen ? colors.brand : `${colors.brand}16`,
                      opacity: submitting ? 0.55 : pressed ? 0.72 : 1,
                    },
                  ]}
                >
                  <Ionicons
                    name={stickerPanelOpen ? 'keypad-outline' : 'happy-outline'}
                    size={17}
                    color={stickerPanelOpen ? '#FFFFFF' : colors.brand}
                  />
                  <Text
                    style={[
                      typography.nodePill,
                      { color: stickerPanelOpen ? '#FFFFFF' : colors.brand },
                    ]}
                  >
                    {stickerPanelOpen ? '键盘' : '表情'}
                  </Text>
                </Pressable>
              </View>

              <Text style={[typography.metadata, { color: colors.textTertiary }]}>
                支持 Markdown 语法
              </Text>
            </View>
          ) : null}

          {stickerPanelOpen ? (
            <NodeSeekStickerPanel
              onSelectSticker={handleSelectSticker}
              onClose={() => setStickerPanelOpen(false)}
              bottomInset={Math.max(insets.bottom, 10)}
            />
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  grabberWrap: {
    alignItems: 'center',
    paddingTop: 7,
    paddingBottom: 2,
  },
  grabberPill: {
    width: 36,
    height: 5,
    borderRadius: 2.5,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingBottom: 11,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  iosCircleToolbarBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  iosSaveInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  sideBtn: {
    minWidth: 52,
    minHeight: 44,
    justifyContent: 'center',
  },
  savePill: {
    minWidth: 64,
    height: 34,
    paddingHorizontal: 14,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleBox: {
    paddingHorizontal: spacing.lg,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  titleInput: {
    paddingVertical: 2,
  },
  bodyInput: {
    flex: 1,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.md,
    lineHeight: 23,
  },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  toolChipsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  toolActionChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    height: 32,
    borderRadius: radius.pill,
  },
});
