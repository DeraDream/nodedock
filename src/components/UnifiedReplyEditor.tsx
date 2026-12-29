import Ionicons from '@react-native-vector-icons/ionicons';
import { GlassView } from 'expo-glass-effect';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Keyboard,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedKeyboard,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ENABLE_IMAGE_UPLOAD } from '@/api';
import { Base64EncodeModal } from '@/components/Base64EncodeModal';
import { LinkInsertModal } from '@/components/LinkInsertModal';
import { MarkdownToolbar, type MarkdownFormatAction } from '@/components/MarkdownToolbar';
import { NativeSegmentedControl } from '@/components/NativeSegmentedControl';
import { NodeSeekStickerPanel } from '@/components/NodeSeekStickerPanel';
import { RichContent } from '@/components/RichContent';
import { useNodeImageUpload } from '@/hooks/useNodeImageUpload';
import { useAppTheme } from '@/theme/ThemeProvider';
import {
  applyMarkdownToolbarAction,
  insertAtSelection,
  insertLink,
  type EditorMutation,
  type EditorSelection,
} from '@/utils/markdownEditorActions';
import { insertNodeSeekStickerToken } from '@/utils/nodeseekStickers';
import { calculateReplyEditorLayout, shouldCollapseReplyEditor } from '@/utils/replyEditorLayout';

export interface UnifiedReplyEditorProps {
  value: string;
  onChange: (value: string) => void;
  onClose: () => void;
  onSubmit: () => void;
  submitting?: boolean;
  submitLabel?: string;
  onMention?: () => void;
  useGlass?: boolean;
  autoFocus?: boolean;
  inputRef?: React.RefObject<React.ComponentRef<typeof TextInput> | null>;
  onSelectionChange?: (selection: EditorSelection) => void;
  /** Bottom edge of the native navigation bar, in screen coordinates. */
  topInset?: number;
}

const EDITOR_TABS = [
  { key: 'edit', label: '编辑' },
  { key: 'preview', label: '预览' },
] as const;

/** A single mounted input and animated container shared by compact and expanded modes. */
export function UnifiedReplyEditor({
  value,
  onChange,
  onClose,
  onSubmit,
  submitting = false,
  submitLabel = '发布',
  onMention,
  useGlass = false,
  autoFocus = false,
  inputRef: externalInputRef,
  onSelectionChange,
  topInset = 0,
}: UnifiedReplyEditorProps) {
  const { colors } = useAppTheme();
  const { height: screenHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const keyboard = useAnimatedKeyboard();
  const progress = useSharedValue(0);
  const [expanded, setExpanded] = useState(false);
  const [preview, setPreview] = useState(false);
  const [stickers, setStickers] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkLabel, setLinkLabel] = useState('');
  const [base64Open, setBase64Open] = useState(false);
  const [history, setHistory] = useState<string[]>([value]);
  const [historyIndex, setHistoryIndex] = useState(0);
  const [inputSelection, setInputSelection] = useState<EditorSelection | undefined>();
  const [viewport, setViewport] = useState({ height: screenHeight, bottomGap: 0, top: 0 });
  const viewportRef = useRef<React.ComponentRef<typeof View>>(null);
  const selectionRef = useRef<EditorSelection | null>(null);
  const valueRef = useRef(value);
  const localInputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const inputRef = externalInputRef ?? localInputRef;
  useEffect(() => {
    if (valueRef.current === value) return;
    // External updates include loaded drafts and mentions inserted by the picker.
    // They form a new history baseline so undo cannot erase that content.
    valueRef.current = value;
    setHistory([value]);
    setHistoryIndex(0);
  }, [value]);

  const containerStyle = useAnimatedStyle(() =>
    calculateReplyEditorLayout({
      screenHeight,
      viewportHeight: viewport.height,
      viewportTop: viewport.top,
      topInset: Math.max(insets.top, topInset),
      bottomGap: viewport.bottomGap,
      safeBottom: insets.bottom,
      keyboardHeight: keyboard.height.value,
      progress: progress.value,
    }),
  );
  const setExpandedMode = useCallback(
    (next: boolean) => {
      if (!next) {
        setPreview(false);
        setStickers(false);
      }
      setExpanded(next);
      progress.set(withTiming(next ? 1 : 0, { duration: 280 }));
    },
    [progress],
  );

  const dragGesture = Gesture.Pan()
    .enabled(expanded && !submitting)
    .activeOffsetY(6)
    .onUpdate((event) => {
      const input = {
        screenHeight,
        viewportHeight: viewport.height,
        viewportTop: viewport.top,
        topInset: Math.max(insets.top, topInset),
        bottomGap: viewport.bottomGap,
        safeBottom: insets.bottom,
        keyboardHeight: keyboard.height.value,
        progress: 0,
      };
      const compact = calculateReplyEditorLayout(input).height;
      const full = calculateReplyEditorLayout({ ...input, progress: 1 }).height;
      const travel = Math.max(1, full - compact);
      progress.set(Math.max(0, Math.min(1, 1 - Math.max(0, event.translationY) / travel)));
    })
    .onEnd((event) => {
      const input = {
        screenHeight,
        viewportHeight: viewport.height,
        viewportTop: viewport.top,
        topInset: Math.max(insets.top, topInset),
        bottomGap: viewport.bottomGap,
        safeBottom: insets.bottom,
        keyboardHeight: keyboard.height.value,
        progress: 0,
      };
      const travel = Math.max(
        1,
        calculateReplyEditorLayout({ ...input, progress: 1 }).height -
          calculateReplyEditorLayout(input).height,
      );
      if (shouldCollapseReplyEditor(event.translationY, event.velocityY, travel)) {
        runOnJS(setExpandedMode)(false);
      } else {
        progress.set(withSpring(1, { damping: 23, stiffness: 230 }));
      }
    })
    .onFinalize((_event, success) => {
      if (!success) progress.set(withSpring(1, { damping: 23, stiffness: 230 }));
    });
  const commit = (next: string, selection?: EditorSelection) => {
    valueRef.current = next;
    onChange(next);
    const nextHistory = [...history.slice(0, historyIndex + 1), next].slice(-100);
    setHistory(nextHistory);
    setHistoryIndex(nextHistory.length - 1);
    if (selection) {
      selectionRef.current = selection;
      setInputSelection(selection);
      requestAnimationFrame(() => setInputSelection(undefined));
    }
  };
  const mutate = (next: EditorMutation) => commit(next.text, next.selection);
  const { isUploading, pickAndUpload } = useNodeImageUpload({
    onUploaded: (text) => mutate(insertAtSelection(valueRef.current, selectionRef.current, text)),
  });
  const applyAction = (action: MarkdownFormatAction) => {
    if (action === 'link') {
      const selected = selectionRef.current;
      setLinkLabel(selected ? valueRef.current.slice(selected.start, selected.end) : '');
      Keyboard.dismiss();
      setLinkOpen(true);
      return;
    }
    mutate(applyMarkdownToolbarAction(valueRef.current, selectionRef.current, action));
  };
  const jumpHistory = (index: number) => {
    if (history[index] === undefined) return;
    setHistoryIndex(index);
    valueRef.current = history[index];
    onChange(history[index]);
  };
  const canSubmit = Boolean(value.trim()) && !submitting && !isUploading;

  return (
    <>
      <View
        ref={viewportRef}
        pointerEvents="box-none"
        style={StyleSheet.absoluteFill}
        onLayout={() => {
          viewportRef.current?.measureInWindow((_x, y, _width, height) => {
            if (height <= 0) return;
            const bottomGap = Math.max(0, screenHeight - y - height);
            setViewport((prev) =>
              Math.abs(prev.height - height) < 1 &&
              Math.abs(prev.bottomGap - bottomGap) < 1 &&
              Math.abs(prev.top - y) < 1
                ? prev
                : { height, bottomGap, top: y },
            );
          });
        }}
      >
        <Animated.View
          style={[
            styles.container,
            {
              backgroundColor: expanded ? colors.card : useGlass ? 'transparent' : colors.surface2,
              borderColor: colors.divider,
            },
            containerStyle,
          ]}
        >
          {useGlass && !expanded ? (
            <GlassView
              pointerEvents="none"
              glassEffectStyle="regular"
              colorScheme={colors.isDark ? 'dark' : 'light'}
              style={StyleSheet.absoluteFill}
            />
          ) : null}
          {expanded ? (
            <GestureDetector gesture={dragGesture}>
              <Animated.View style={styles.grabberArea} accessibilityLabel="向下拖动缩回回复框">
                <View style={[styles.grabber, { backgroundColor: colors.textTertiary }]} />
              </Animated.View>
            </GestureDetector>
          ) : null}
          <View style={[styles.header, !expanded && styles.compactHeader]}>
            {expanded ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="关闭回复框"
                disabled={submitting}
                onPress={onClose}
                style={[styles.headerAction, { backgroundColor: colors.surface2 }]}
              >
                <Ionicons name="close" size={17} color={colors.textSecondary} />
                <Text style={{ color: colors.textSecondary }}>关闭</Text>
              </Pressable>
            ) : null}
            <View style={styles.spacer} />
            {expanded ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={submitLabel}
                disabled={!canSubmit}
                onPress={onSubmit}
                style={[
                  styles.headerAction,
                  { backgroundColor: canSubmit ? colors.brand : colors.surface2 },
                ]}
              >
                <Ionicons
                  name={submitLabel === '保存' ? 'checkmark' : 'arrow-up'}
                  size={17}
                  color={canSubmit ? '#fff' : colors.textTertiary}
                />
                <Text
                  style={{ color: canSubmit ? '#fff' : colors.textTertiary, fontWeight: '700' }}
                >
                  {submitLabel}
                </Text>
              </Pressable>
            ) : null}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={expanded ? '缩回回复框' : '展开回复编辑器'}
              onPress={() => setExpandedMode(!expanded)}
              hitSlop={8}
              style={styles.expandButton}
            >
              <Ionicons
                name={expanded ? 'contract-outline' : 'expand-outline'}
                size={20}
                color={colors.textSecondary}
              />
              {expanded ? <Text style={{ color: colors.textSecondary }}>缩回</Text> : null}
            </Pressable>
          </View>
          {expanded ? (
            <View style={[styles.tabRow, { borderBottomColor: colors.divider }]}>
              <NativeSegmentedControl
                accessibilityLabel="回复编辑模式"
                useNative={false}
                options={EDITOR_TABS}
                value={preview ? 'preview' : 'edit'}
                onChange={(mode) => {
                  const nextPreview = mode === 'preview';
                  setPreview(nextPreview);
                  if (nextPreview) {
                    setStickers(false);
                    Keyboard.dismiss();
                  }
                }}
                style={styles.tabs}
              />
            </View>
          ) : null}
          <View style={styles.body}>
            <TextInput
              ref={inputRef}
              autoFocus={autoFocus}
              value={value}
              onChangeText={(text) => commit(text)}
              onSelectionChange={(event) => {
                selectionRef.current = event.nativeEvent.selection;
                onSelectionChange?.(event.nativeEvent.selection);
              }}
              selection={inputSelection}
              multiline
              editable={!submitting && !preview}
              maxLength={4000}
              placeholder="添加回复，支持 Markdown..."
              placeholderTextColor={colors.textTertiary}
              textAlignVertical="top"
              onFocus={() => setStickers(false)}
              style={[styles.input, { color: colors.textPrimary, opacity: preview ? 0 : 1 }]}
            />
            {preview ? (
              <ScrollView
                style={[StyleSheet.absoluteFill, { backgroundColor: colors.card }]}
                contentContainerStyle={styles.preview}
              >
                <RichContent content={value} preview />
              </ScrollView>
            ) : null}
          </View>
          {expanded && !preview && !stickers ? (
            <MarkdownToolbar
              placement="inline"
              onAction={applyAction}
              onUploadImage={ENABLE_IMAGE_UPLOAD ? () => void pickAndUpload() : undefined}
              isUploadingImage={isUploading}
              showUploadImage={ENABLE_IMAGE_UPLOAD}
              onToggleStickerPanel={() => {
                Keyboard.dismiss();
                setStickers(true);
              }}
              onOpenBase64={() => {
                Keyboard.dismiss();
                setBase64Open(true);
              }}
              onUndo={() => jumpHistory(historyIndex - 1)}
              onRedo={() => jumpHistory(historyIndex + 1)}
              canUndo={historyIndex > 0}
              canRedo={historyIndex < history.length - 1}
              onDismissKeyboard={() => Keyboard.dismiss()}
            />
          ) : null}
          {stickers && expanded ? (
            <NodeSeekStickerPanel
              onSelectSticker={(item) => {
                const result = insertNodeSeekStickerToken(
                  valueRef.current,
                  item.token,
                  selectionRef.current,
                );
                commit(result.text, { start: result.caretOffset, end: result.caretOffset });
              }}
              onClose={() => {
                setStickers(false);
                inputRef.current?.focus();
              }}
              bottomInset={0}
            />
          ) : null}
          {!expanded ? (
            <View style={styles.compactTools}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="关闭回复框"
                onPress={onClose}
                style={[styles.compactButton, { backgroundColor: colors.surface2 }]}
              >
                <Ionicons name="close" size={18} color={colors.textSecondary} />
              </Pressable>
              {ENABLE_IMAGE_UPLOAD ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="上传图片"
                  disabled={isUploading}
                  onPress={() => void pickAndUpload()}
                  style={[styles.compactButton, { backgroundColor: `${colors.brand}16` }]}
                >
                  <Ionicons name="image-outline" size={18} color={colors.brand} />
                </Pressable>
              ) : null}
              {onMention ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="提及用户"
                  onPress={onMention}
                  style={[styles.compactButton, { backgroundColor: `${colors.brand}16` }]}
                >
                  <Ionicons name="at-outline" size={20} color={colors.brand} />
                </Pressable>
              ) : null}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="插入表情"
                onPress={() => {
                  Keyboard.dismiss();
                  setExpandedMode(true);
                  setStickers(true);
                }}
                style={[styles.compactButton, { backgroundColor: `${colors.brand}16` }]}
              >
                <Ionicons name="happy-outline" size={18} color={colors.brand} />
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Base64 编码插入"
                onPress={() => {
                  Keyboard.dismiss();
                  setBase64Open(true);
                }}
                style={[styles.compactButton, { backgroundColor: `${colors.brand}16` }]}
              >
                <Ionicons name="lock-closed-outline" size={18} color={colors.brand} />
              </Pressable>
              <View style={styles.spacer} />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={submitLabel}
                disabled={!canSubmit}
                onPress={onSubmit}
                style={[
                  styles.send,
                  { backgroundColor: canSubmit ? colors.brand : colors.surface2 },
                ]}
              >
                <Ionicons
                  name="arrow-up"
                  size={18}
                  color={canSubmit ? '#fff' : colors.textTertiary}
                />
              </Pressable>
            </View>
          ) : null}
        </Animated.View>
      </View>
      <LinkInsertModal
        visible={linkOpen}
        initialLabel={linkLabel}
        onClose={() => setLinkOpen(false)}
        onConfirm={(label, url) => {
          mutate(insertLink(valueRef.current, selectionRef.current, label, url));
          setLinkOpen(false);
        }}
      />
      <Base64EncodeModal
        visible={base64Open}
        onClose={() => setBase64Open(false)}
        onConfirm={(encoded) => {
          mutate(insertAtSelection(valueRef.current, selectionRef.current, encoded));
          setBase64Open(false);
        }}
      />
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    zIndex: 20,
    elevation: 12,
  },
  header: {
    height: 46,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  compactHeader: { height: 28 },
  grabberArea: { height: 24, justifyContent: 'center', alignItems: 'center' },
  grabber: { width: 38, height: 5, borderRadius: 3, opacity: 0.5 },
  headerAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    height: 34,
    borderRadius: 17,
  },
  tabRow: {
    alignItems: 'center',
    paddingTop: 4,
    paddingBottom: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  tabs: { width: 180 },
  spacer: { flex: 1 },
  expandButton: { flexDirection: 'row', alignItems: 'center', gap: 4, padding: 4 },
  body: { flex: 1, minHeight: 0 },
  input: { flex: 1, paddingHorizontal: 14, paddingVertical: 8, fontSize: 16 },
  preview: { padding: 14 },
  compactButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  compactTools: {
    gap: 8,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingBottom: 8,
  },
  send: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
});
