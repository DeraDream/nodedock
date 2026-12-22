import Ionicons from '@react-native-vector-icons/ionicons';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInUp, FadeOutUp } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { getDevicePrefs } from '@/store/devicePrefs';
import { useAppTheme } from '@/theme/ThemeProvider';
import { radius, spacing } from '@/theme/tokens';
import {
  parseNodeSeekTopicLink,
  resolveTopicLinkInitialFloor,
} from '@/utils/nodeseekLinks';
import { toastInfo } from '@/utils/toast';

/** 同一段剪贴板内容的提示冷却时间，避免每次切回 App 都打扰。 */
const PROMPT_COOLDOWN_MS = 10 * 60 * 1000;
const AUTO_HIDE_MS = 8000;

/**
 * 回到前台时用 Clipboard.hasUrlAsync() 只判断「剪贴板里有没有链接」，
 * 这一步不会读取内容，也不会触发 iOS 的「允许粘贴」弹窗。
 * 真正读取由用户点击系统粘贴按钮（iOS 16+ UIPasteControl）或「粘贴并打开」完成。
 */
export function ClipboardLinkDetector() {
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();
  const [visible, setVisible] = useState(false);
  const lastPromptAtRef = useRef(0);
  const changedInAppRef = useRef(false);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const hide = useCallback(() => {
    if (hideTimerRef.current) {
      clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
    setVisible(false);
  }, []);

  const check = useCallback(async () => {
    if (!getDevicePrefs().clipboardLinkDetect) return;
    // App 内刚复制的内容（比如「复制链接」）不再提示
    if (changedInAppRef.current) {
      changedInAppRef.current = false;
      return;
    }
    if (Date.now() - lastPromptAtRef.current < PROMPT_COOLDOWN_MS) return;
    const hasUrl = await Clipboard.hasUrlAsync().catch(() => false);
    if (!hasUrl) return;
    lastPromptAtRef.current = Date.now();
    setVisible(true);
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    hideTimerRef.current = setTimeout(() => {
      hideTimerRef.current = null;
      setVisible(false);
    }, AUTO_HIDE_MS);
  }, []);

  useEffect(() => {
    const initial = setTimeout(() => void check(), 1200);
    const appStateSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void check();
      } else {
        hide();
      }
    });
    const clipboardSub = Clipboard.addClipboardListener(() => {
      if (AppState.currentState === 'active') {
        changedInAppRef.current = true;
      }
    });
    return () => {
      clearTimeout(initial);
      appStateSub.remove();
      clipboardSub.remove();
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    };
  }, [check, hide]);

  const openFromText = useCallback(
    (text: string | null | undefined) => {
      hide();
      const link = parseNodeSeekTopicLink(text);
      if (!link) {
        toastInfo('剪贴板里不是 NodeSeek 帖子链接');
        return;
      }
      void Haptics.selectionAsync();
      const targetFloor = resolveTopicLinkInitialFloor(link);
      const params: { id: string; floor?: string } = { id: String(link.topicId) };
      if (targetFloor && targetFloor > 0) {
        params.floor = String(targetFloor);
      }
      router.push({ pathname: '/topic/[id]', params });
    },
    [hide],
  );

  const handleManualPaste = useCallback(async () => {
    const text = await Clipboard.getStringAsync().catch(() => '');
    openFromText(text);
  }, [openFromText]);

  if (!visible) return null;

  const useSystemPasteButton = Platform.OS === 'ios' && Clipboard.isPasteButtonAvailable;

  return (
    <Animated.View
      entering={FadeInUp.duration(220)}
      exiting={FadeOutUp.duration(180)}
      pointerEvents="box-none"
      style={[styles.wrap, { top: insets.top + spacing.sm }]}
    >
      <View
        style={[
          styles.card,
          { backgroundColor: colors.card, borderColor: colors.divider, shadowColor: '#000' },
        ]}
        accessibilityRole="alert"
      >
        <Ionicons name="link-outline" size={18} color={colors.brand} />
        <Text style={[styles.title, { color: colors.textPrimary }]} numberOfLines={1}>
          剪贴板中有链接，打开帖子？
        </Text>
        {useSystemPasteButton ? (
          <Clipboard.ClipboardPasteButton
            acceptedContentTypes={['url', 'plain-text']}
            displayMode="labelOnly"
            cornerStyle="capsule"
            backgroundColor={colors.brand}
            foregroundColor="#FFFFFF"
            style={styles.pasteButton}
            onPress={(data) => {
              openFromText(data.type === 'text' ? data.text : null);
            }}
          />
        ) : (
          <Pressable
            onPress={() => void handleManualPaste()}
            accessibilityRole="button"
            accessibilityLabel="粘贴并打开"
            style={({ pressed }) => [
              styles.manualButton,
              { backgroundColor: colors.brand, opacity: pressed ? 0.8 : 1 },
            ]}
          >
            <Text style={styles.manualButtonText}>粘贴并打开</Text>
          </Pressable>
        )}
        <Pressable onPress={hide} hitSlop={10} accessibilityRole="button" accessibilityLabel="关闭">
          <Ionicons name="close" size={18} color={colors.textTertiary} />
        </Pressable>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: spacing.md,
    right: spacing.md,
    alignItems: 'center',
  },
  card: {
    width: '100%',
    maxWidth: 520,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.card,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    shadowOpacity: 0.12,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  title: {
    flex: 1,
    fontSize: 14,
    fontWeight: '500',
  },
  pasteButton: {
    width: 76,
    height: 32,
  },
  manualButton: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.pill,
  },
  manualButtonText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },
});
