import * as Haptics from 'expo-haptics';
import React, { useEffect, useRef, useState } from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ENABLE_IMAGE_UPLOAD } from '@/api';
import { Base64EncodeModal } from '@/components/Base64EncodeModal';
import { LinkInsertModal } from '@/components/LinkInsertModal';
import { LiquidGlassTabBar } from '@/components/LiquidGlassTabBar';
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

const TAB_NAMES = ['edit', 'preview'];
const TAB_LABELS = { edit: '编辑', preview: '预览' };

interface Props {
  value: string;
  onChange: (value: string) => void;
  inputRef: React.RefObject<React.ComponentRef<typeof TextInput> | null>;
  onUploadingChange: (uploading: boolean) => void;
}

/** Editor content hosted inside the same native navigation modal as create-topic. */
export function NativeReplyEditorBody({ value, onChange, inputRef, onUploadingChange }: Props) {
  const { colors } = useAppTheme();
  const tabIndex = useSharedValue(0);
  const focusedTab = useSharedValue('edit');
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
        subtle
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
        <LiquidGlassTabBar
          centered
          tabNames={TAB_NAMES}
          tabLabels={TAB_LABELS}
          focusedTab={focusedTab}
          indexDecimal={tabIndex}
          activeIndex={preview ? 1 : 0}
          onTabPress={(name) => {
            const nextPreview = name === 'preview';
            if (nextPreview === preview) return;
            void Haptics.selectionAsync();
            setPreview(nextPreview);
            focusedTab.set(name);
            tabIndex.set(nextPreview ? 1 : 0);
            if (nextPreview) {
              Keyboard.dismiss();
              setStickers(false);
            }
          }}
        />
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
  body: { flex: 1 },
  input: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 16, fontSize: 16 },
  preview: { padding: 16 },
});
