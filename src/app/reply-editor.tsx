import Ionicons from '@react-native-vector-icons/ionicons';
import {
  router,
  Stack,
  useLocalSearchParams,
  useNavigation,
  type NativeStackNavigationProp,
} from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler, Keyboard, Platform, Pressable, TextInput } from 'react-native';

import { NativeReplyEditorBody } from '@/components/NativeReplyEditorBody';
import { SafeScreen } from '@/components/SafeScreen';
import { getReplyEditorSession } from '@/store/replyEditorSession';
import { useAppTheme } from '@/theme/ThemeProvider';

/** Native navigation modal; the small composer retains ownership of the draft. */
export default function ReplyEditorScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const session = getReplyEditorSession(Number(id));
  const [initial] = useState(() => session?.getSnapshot() ?? { text: '', keyboardVisible: false });
  const [text, setText] = useState(initial.text);
  const [uploading, setUploading] = useState(false);
  const inputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const textRef = useRef(initial.text);
  const keyboardRef = useRef(initial.keyboardVisible);
  const returnCaptured = useRef(false);
  const finishTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const navigation = useNavigation<NativeStackNavigationProp<Record<string, object | undefined>>>();
  const { colors } = useAppTheme();

  useEffect(() => {
    if (!session) {
      router.back();
      return;
    }
    if (finishTimerRef.current) clearTimeout(finishTimerRef.current);
    finishTimerRef.current = null;
    const show = Keyboard.addListener('keyboardDidShow', () => {
      keyboardRef.current = true;
    });
    const hide = Keyboard.addListener('keyboardDidHide', () => {
      if (!returnCaptured.current) keyboardRef.current = false;
    });
    const captureReturn = () => {
      if (returnCaptured.current) return;
      returnCaptured.current = true;
      session.update({ text: textRef.current, keyboardVisible: keyboardRef.current });
    };
    const remove = navigation.addListener('blur', captureReturn);
    const removeTransitionStart = navigation.addListener('transitionStart', (event) => {
      if (event.data.closing) captureReturn();
    });
    const removeGestureCancel = navigation.addListener('gestureCancel', () => {
      returnCaptured.current = false;
    });
    let focusRestored = false;
    const restoreFocus = () => {
      if (!initial.keyboardVisible || focusRestored || returnCaptured.current) return;
      focusRestored = true;
      inputRef.current?.focus();
    };
    const removeTransition = navigation.addListener('transitionEnd', (event) => {
      if (!event.data.closing) restoreFocus();
    });
    const focusTimer = setTimeout(restoreFocus, 700);
    return () => {
      clearTimeout(focusTimer);
      show.remove();
      hide.remove();
      remove();
      removeTransitionStart();
      removeGestureCancel();
      removeTransition();
      // React may remount effects in development; finalize only if the screen stays unmounted.
      finishTimerRef.current = setTimeout(() => session.finish(), 0);
    };
  }, [initial.keyboardVisible, navigation, session]);

  useEffect(() => {
    if (Platform.OS !== 'android' || !uploading) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => true);
    return () => subscription.remove();
  }, [uploading]);

  const change = useCallback(
    (next: string) => {
      textRef.current = next;
      setText(next);
      session?.update({ text: next, keyboardVisible: keyboardRef.current });
    },
    [session],
  );
  const close = useCallback(() => {
    if (!uploading) router.back();
  }, [uploading]);
  const submit = useCallback(() => {
    if (!session || uploading || !textRef.current.trim()) return;
    session.update({ text: textRef.current, keyboardVisible: keyboardRef.current });
    if (session.submit()) router.back();
  }, [session, uploading]);
  const canSubmit = Boolean(text.trim()) && !uploading;
  const label = session?.mode === 'edit' ? '保存' : '发布';

  if (!session) return null;
  return (
    <SafeScreen>
      <Stack.Screen
        options={{
          title: session.mode === 'edit' ? '编辑回复' : '回复',
          gestureEnabled: !uploading,
          ...(Platform.OS !== 'ios'
            ? {
                headerLeft: () => (
                  <Pressable onPress={close} accessibilityLabel="关闭">
                    <Ionicons name="close" size={24} color={colors.textPrimary} />
                  </Pressable>
                ),
                headerRight: () => (
                  <Pressable onPress={submit} disabled={!canSubmit} accessibilityLabel={label}>
                    <Ionicons
                      name="send"
                      size={22}
                      color={canSubmit ? colors.brand : colors.textTertiary}
                    />
                  </Pressable>
                ),
              }
            : {}),
        }}
      />
      {Platform.OS === 'ios' ? (
        <>
          <Stack.Toolbar placement="left">
            <Stack.Toolbar.Button
              icon="xmark"
              accessibilityLabel="关闭"
              disabled={uploading}
              onPress={close}
            >
              关闭
            </Stack.Toolbar.Button>
          </Stack.Toolbar>
          <Stack.Toolbar placement="right">
            <Stack.Toolbar.Button icon="paperplane.fill" disabled={!canSubmit} onPress={submit}>
              {label}
            </Stack.Toolbar.Button>
          </Stack.Toolbar>
        </>
      ) : null}
      <NativeReplyEditorBody
        value={text}
        onChange={change}
        inputRef={inputRef}
        onUploadingChange={setUploading}
      />
    </SafeScreen>
  );
}
