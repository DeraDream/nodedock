import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import React, { useEffect, useRef, useState } from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ENABLE_IMAGE_UPLOAD } from '@/api';
import { Base64EncodeModal } from '@/components/Base64EncodeModal';
import { LinkInsertModal } from '@/components/LinkInsertModal';
import { MarkdownToolbar, type MarkdownFormatAction } from '@/components/MarkdownToolbar';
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

interface Props {
  value: string;
  onChange: (value: string) => void;
  inputRef: React.RefObject<React.ComponentRef<typeof TextInput> | null>;
  onUploadingChange: (uploading: boolean) => void;
}

/** Editor content hosted inside the same native navigation modal as create-topic. */
export function NativeReplyEditorBody({ value, onChange, inputRef, onUploadingChange }: Props) {
  const { colors, accentColor } = useAppTheme();
  const useLiquidGlass = Platform.OS === 'ios' && isLiquidGlassAvailable();
  const tabPosition = useSharedValue(0);
  const tabPillStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: tabPosition.value * 88 }],
  }));
  const insets = useSafeAreaInsets();
  const selectionRef = useRef<EditorSelection | null>(null);
  const valueRef = useRef(value);
  useEffect(() => {
    valueRef.current = value;
  }, [value]);
  const [preview, setPreview] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkLabel, setLinkLabel] = useState('');
  const [base64Open, setBase64Open] = useState(false);
  const [stickers, setStickers] = useState(false);
  const [history, setHistory] = useState<string[]>([value]);
  const [historyIndex, setHistoryIndex] = useState(0);
  const [selection, setSelection] = useState<EditorSelection | undefined>();

  const commit = (next: string, nextSelection?: EditorSelection) => {
    valueRef.current = next;
    onChange(next);
    const nextHistory = [...history.slice(0, historyIndex + 1), next];
    setHistory(nextHistory.slice(-100));
    setHistoryIndex(Math.min(nextHistory.length - 1, 99));
    if (nextSelection) {
      selectionRef.current = nextSelection;
      setSelection(nextSelection);
      requestAnimationFrame(() => setSelection(undefined));
    }
  };
  const applyMutation = (mutation: EditorMutation) => commit(mutation.text, mutation.selection);
  const { isUploading, pickAndUpload } = useNodeImageUpload({
    onUploaded: (text) =>
      applyMutation(insertAtSelection(valueRef.current, selectionRef.current, text)),
  });
  useEffect(() => {
    onUploadingChange(isUploading);
  }, [isUploading, onUploadingChange]);
  const action = (format: MarkdownFormatAction) => {
    if (format === 'link') {
      const selected = selectionRef.current;
      setLinkLabel(selected ? valueRef.current.slice(selected.start, selected.end) : '');
      Keyboard.dismiss();
      setLinkOpen(true);
      return;
    }
    applyMutation(applyMarkdownToolbarAction(valueRef.current, selectionRef.current, format));
  };
  const moveHistory = (index: number) => {
    const next = history[index];
    if (next === undefined) return;
    setHistoryIndex(index);
    valueRef.current = next;
    onChange(next);
  };
  const toolbar =
    !preview && !stickers ? (
      <MarkdownToolbar
        onAction={action}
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
        onUndo={() => moveHistory(historyIndex - 1)}
        onRedo={() => moveHistory(historyIndex + 1)}
        canUndo={historyIndex > 0}
        canRedo={historyIndex < history.length - 1}
        onDismissKeyboard={() => Keyboard.dismiss()}
      />
    ) : null;
  return (
    <View style={[styles.sheet, { backgroundColor: colors.card }]}>
      <KeyboardAvoidingView
        style={styles.sheet}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 92 : 0}
      >
        <View style={[styles.header, { borderBottomColor: colors.divider }]}>
          <View
            accessibilityRole="tablist"
            style={[
              styles.tabs,
              {
                backgroundColor: colors.isDark
                  ? 'rgba(255,255,255,0.065)'
                  : 'rgba(118,118,128,0.105)',
              },
            ]}
          >
            <Animated.View
              pointerEvents="none"
              style={[
                styles.tabPill,
                !useLiquidGlass && {
                  backgroundColor: colors.isDark ? 'rgba(99,99,104,0.78)' : '#fff',
                },
                tabPillStyle,
              ]}
            >
              {useLiquidGlass ? (
                <GlassView
                  glassEffectStyle="regular"
                  colorScheme={colors.isDark ? 'dark' : 'light'}
                  style={StyleSheet.absoluteFill}
                />
              ) : null}
            </Animated.View>
            {([false, true] as const).map((isPreview) => (
              <Pressable
                key={String(isPreview)}
                accessibilityRole="tab"
                accessibilityState={{ selected: preview === isPreview }}
                onPress={() => {
                  setPreview(isPreview);
                  tabPosition.set(
                    withSpring(isPreview ? 1 : 0, { damping: 24, stiffness: 280, mass: 0.82 }),
                  );
                  if (isPreview) {
                    Keyboard.dismiss();
                    setStickers(false);
                  }
                }}
                style={styles.tab}
              >
                <Text
                  style={{
                    color:
                      preview === isPreview
                        ? accentColor === 'default'
                          ? colors.textPrimary
                          : colors.brand
                        : colors.textSecondary,
                    fontWeight: preview === isPreview ? '700' : '400',
                  }}
                >
                  {isPreview ? '预览' : '编辑'}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
        {preview ? (
          <ScrollView
            style={styles.body}
            contentContainerStyle={styles.preview}
            keyboardShouldPersistTaps="handled"
          >
            <RichContent content={value} preview />
          </ScrollView>
        ) : (
          <TextInput
            ref={inputRef}
            value={value}
            onChangeText={(text) => commit(text)}
            selection={selection}
            onSelectionChange={(e) => {
              selectionRef.current = e.nativeEvent.selection;
            }}
            multiline
            editable={!isUploading}
            maxLength={4000}
            placeholder="输入回复，支持 Markdown..."
            placeholderTextColor={colors.textTertiary}
            textAlignVertical="top"
            style={[styles.body, styles.input, { color: colors.textPrimary }]}
            onFocus={() => setStickers(false)}
          />
        )}
        {Platform.OS !== 'ios' ? toolbar : null}
        {stickers ? (
          <NodeSeekStickerPanel
            onSelectSticker={(item) => {
              const next = insertNodeSeekStickerToken(
                valueRef.current,
                item.token,
                selectionRef.current,
              );
              commit(next.text, { start: next.caretOffset, end: next.caretOffset });
            }}
            onClose={() => setStickers(false)}
            bottomInset={insets.bottom}
          />
        ) : null}
      </KeyboardAvoidingView>
      {Platform.OS === 'ios' ? toolbar : null}
      <LinkInsertModal
        visible={linkOpen}
        initialLabel={linkLabel}
        onClose={() => setLinkOpen(false)}
        onConfirm={(label, url) => {
          applyMutation(insertLink(valueRef.current, selectionRef.current, label, url));
          setLinkOpen(false);
        }}
      />
      <Base64EncodeModal
        visible={base64Open}
        onClose={() => setBase64Open(false)}
        onConfirm={(encoded) => {
          applyMutation(insertAtSelection(valueRef.current, selectionRef.current, encoded));
          setBase64Open(false);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1 },
  header: {
    minHeight: 52,
    paddingHorizontal: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  tabs: { flexDirection: 'row', borderRadius: 20, padding: 3, overflow: 'hidden' },
  tabPill: {
    position: 'absolute',
    left: 3,
    top: 3,
    bottom: 3,
    width: 88,
    borderRadius: 17,
    overflow: 'hidden',
  },
  tab: { width: 88, paddingVertical: 7, alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1 },
  input: { padding: 16, fontSize: 16 },
  preview: { padding: 16 },
});
