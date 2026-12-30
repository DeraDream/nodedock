import Ionicons from '@react-native-vector-icons/ionicons';
import {
  router,
  Stack,
  useLocalSearchParams,
  useNavigation,
  usePreventRemove,
  type NativeStackNavigationProp,
} from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, BackHandler, Keyboard, Platform, Pressable, TextInput } from 'react-native';

import { DiagonalArrowsIcon } from '@/components/DiagonalArrowsIcon';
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
  const [preventClose, setPreventClose] = useState(true);
  const closePromptRef = useRef(false);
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

  const disableClosePrevention = usePreventRemove(
    Boolean(session && session.mode === 'reply' && preventClose),
    ({ repeat }) => {
      if (!session || uploading || closePromptRef.current) return;
      const finishClose = (discard: boolean) => {
        closePromptRef.current = false;
        session.update({ text: textRef.current, keyboardVisible: false });
        session.close(discard);
        setPreventClose(false);
        repeat();
      };
      if (!textRef.current.trim()) {
        finishClose(true);
        return;
      }
      closePromptRef.current = true;
      Alert.alert(
        '关闭回复',
        '是否保存草稿？',
        [
          {
            text: '继续编辑',
            style: 'cancel',
            onPress: () => {
              closePromptRef.current = false;
            },
          },
          { text: '删除草稿', style: 'destructive', onPress: () => finishClose(true) },
          { text: '保存草稿', onPress: () => finishClose(false) },
        ],
        {
          cancelable: true,
          onDismiss: () => {
            closePromptRef.current = false;
          },
        },
      );
    },
  );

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
    if (session.submit()) {
      setPreventClose(false);
      disableClosePrevention();
      router.back();
    }
  }, [session, uploading, disableClosePrevention]);
  const minimize = useCallback(() => {
    if (uploading) return;
    setPreventClose(false);
    disableClosePrevention();
    router.back();
  }, [uploading, disableClosePrevention]);
  const canSubmit = Boolean(text.trim()) && !uploading;
  const label = session?.mode === 'edit' ? '保存' : '发布';

  if (!session) return null;
  return (
    <SafeScreen style={{ backgroundColor: colors.card }}>
      <Stack.Screen
        options={{
          title: session.mode === 'edit' ? '编辑回复' : '回复',
          headerStyle: { backgroundColor: colors.card },
          contentStyle: { backgroundColor: colors.card },
          gestureEnabled: !uploading,
          ...(Platform.OS !== 'ios'
            ? {
                headerLeft: () => (
                  <Pressable onPress={close} accessibilityLabel="关闭">
                    <Ionicons name="close" size={24} color={colors.textPrimary} />
                  </Pressable>
                ),
                headerRight: () => (
                  <>
                    <Pressable
                      onPress={minimize}
                      disabled={uploading}
                      accessibilityLabel="切换悬浮回复框"
                      style={{ padding: 8, borderRadius: 20, backgroundColor: colors.surface2 }}
                    >
                      <DiagonalArrowsIcon direction="in" color={colors.textSecondary} size={21} />
                    </Pressable>
                    <Pressable onPress={submit} disabled={!canSubmit} accessibilityLabel={label}>
                      <Ionicons
                        name="send"
                        size={22}
                        color={canSubmit ? colors.brand : colors.textTertiary}
                      />
                    </Pressable>
                  </>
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
            <Stack.Toolbar.Button
              icon="arrow.down.left.and.arrow.up.right"
              accessibilityLabel="切换悬浮回复框"
              disabled={uploading}
              onPress={minimize}
            >
              悬浮
            </Stack.Toolbar.Button>
            <Stack.Toolbar.Button disabled={!canSubmit} onPress={submit}>
              {session.mode === 'edit' ? '保存' : '发送'}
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
