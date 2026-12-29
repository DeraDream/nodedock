import Ionicons from '@react-native-vector-icons/ionicons';
import React, { useEffect, useRef, useState } from 'react';
import {
  Keyboard,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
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
  visible: boolean;
  value: string;
  onChange: (value: string) => void;
  onClose: () => void;
  onSubmit: () => void;
  submitting: boolean;
  submitLabel: string;
}

/** Shared expanded editor. The owning composer remains the source of truth for the draft. */
export function ExpandedReplyEditor({
  visible,
  value,
  onChange,
  onClose,
  onSubmit,
  submitting,
  submitLabel,
}: Props) {
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const selectionRef = useRef<EditorSelection | null>(null);
  const valueRef = useRef(value);
  useEffect(() => {
    valueRef.current = value;
  }, [value]);
  const [preview, setPreview] = useState(false);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkLabel, setLinkLabel] = useState('');
  const [base64Open, setBase64Open] = useState(false);
  const [stickers, setStickers] = useState(false);
  const [history, setHistory] = useState<string[]>([value]);
  const [historyIndex, setHistoryIndex] = useState(0);
  const [selection, setSelection] = useState<EditorSelection | undefined>();

  useEffect(() => {
    if (!visible) return;
    const show = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillChangeFrame' : 'keyboardDidShow',
      (event) => {
        setKeyboardHeight(Math.max(0, height - event.endCoordinates.screenY));
      },
    );
    const hide = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide',
      () => setKeyboardHeight(0),
    );
    return () => {
      show.remove();
      hide.remove();
    };
  }, [height, visible]);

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
  const close = () => {
    Keyboard.dismiss();
    setStickers(false);
    onClose();
  };
  const canSubmit = !!value.trim() && !submitting && !isUploading;

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={close}>
      <View style={[styles.overlay, { paddingBottom: keyboardHeight }]}>
        <Pressable style={styles.scrim} onPress={close} accessibilityLabel="收起编辑器" />
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: colors.card,
              height: Math.min(
                height * 0.62,
                Math.max(260, height - keyboardHeight - insets.top - 12),
              ),
              paddingBottom: keyboardHeight ? 0 : insets.bottom,
            },
          ]}
        >
          <View style={[styles.header, { borderBottomColor: colors.divider }]}>
            <Pressable onPress={close} accessibilityLabel="收起编辑器" hitSlop={10}>
              <Ionicons name="chevron-down" size={24} color={colors.textPrimary} />
            </Pressable>
            <View style={styles.tabs}>
              {([false, true] as const).map((isPreview) => (
                <Pressable
                  key={String(isPreview)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: preview === isPreview }}
                  onPress={() => {
                    setPreview(isPreview);
                    if (isPreview) {
                      Keyboard.dismiss();
                      setStickers(false);
                    }
                  }}
                  style={styles.tab}
                >
                  <Text
                    style={{
                      color: preview === isPreview ? colors.brand : colors.textSecondary,
                      fontWeight: preview === isPreview ? '700' : '400',
                    }}
                  >
                    {isPreview ? '预览' : '编辑'}
                  </Text>
                </Pressable>
              ))}
            </View>
            <Pressable
              disabled={!canSubmit}
              onPress={onSubmit}
              accessibilityRole="button"
              accessibilityLabel={submitLabel}
              hitSlop={8}
            >
              <Text
                style={{ color: canSubmit ? colors.brand : colors.textTertiary, fontWeight: '700' }}
              >
                {submitLabel}
              </Text>
            </Pressable>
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
              value={value}
              onChangeText={(text) => commit(text)}
              selection={selection}
              onSelectionChange={(e) => {
                selectionRef.current = e.nativeEvent.selection;
              }}
              multiline
              editable={!submitting}
              maxLength={4000}
              placeholder="输入回复，支持 Markdown..."
              placeholderTextColor={colors.textTertiary}
              textAlignVertical="top"
              style={[styles.body, styles.input, { color: colors.textPrimary }]}
              onFocus={() => setStickers(false)}
            />
          )}
          {!preview && !stickers ? (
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
          ) : null}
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
        </View>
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
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end' },
  scrim: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.35)',
  },
  sheet: { borderTopLeftRadius: 20, borderTopRightRadius: 20, overflow: 'hidden' },
  header: {
    minHeight: 52,
    paddingHorizontal: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  tabs: { flexDirection: 'row', gap: 12 },
  tab: { padding: 8 },
  body: { flex: 1 },
  input: { padding: 16, fontSize: 16 },
  preview: { padding: 16 },
});
