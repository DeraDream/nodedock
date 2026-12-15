import React, { useCallback, useState } from 'react';
import { Alert, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { useAppTheme } from '@/theme/ThemeProvider';
import { radius, spacing } from '@/theme/tokens';
import { parseFloorInput } from '@/utils/nodeseekLinks';
import { toastError } from '@/utils/toast';

/**
 * 「跳到楼层」输入框：iOS 用系统 Alert.prompt（原生 UIAlertController + 数字键盘），
 * 其它平台没有原生输入弹窗，用一个轻量 Modal 代替。
 */
export function useFloorPrompt() {
  const { colors } = useAppTheme();
  const [pending, setPending] = useState<{
    maxFloor?: number;
    onSubmit: (floor: number) => void;
  } | null>(null);
  const [text, setText] = useState('');

  const submitText = useCallback(
    (raw: string | undefined, maxFloor: number | undefined, onSubmit: (floor: number) => void) => {
      const floor = parseFloorInput(raw);
      if (floor === null) {
        toastError('请输入有效的楼层号');
        return;
      }
      onSubmit(maxFloor !== undefined ? Math.min(floor, maxFloor) : floor);
    },
    [],
  );

  const promptFloor = useCallback(
    (options: { maxFloor?: number; onSubmit: (floor: number) => void }) => {
      const hint =
        options.maxFloor && options.maxFloor > 0
          ? `输入 0–${options.maxFloor} 之间的楼层号，0 为主楼`
          : '输入楼层号，0 为主楼';
      if (Platform.OS === 'ios') {
        Alert.prompt(
          '跳到楼层',
          hint,
          [
            { text: '取消', style: 'cancel' },
            {
              text: '跳转',
              isPreferred: true,
              onPress: (value?: string) => submitText(value, options.maxFloor, options.onSubmit),
            },
          ],
          'plain-text',
          '',
          'number-pad',
        );
        return;
      }
      setText('');
      setPending(options);
    },
    [submitText],
  );

  const close = () => setPending(null);

  const floorPromptElement =
    Platform.OS === 'ios' ? null : (
      <Modal visible={pending !== null} transparent animationType="fade" onRequestClose={close}>
        <Pressable style={styles.backdrop} onPress={close}>
          <Pressable style={[styles.card, { backgroundColor: colors.card }]} onPress={() => {}}>
            <Text style={[styles.title, { color: colors.textPrimary }]}>跳到楼层</Text>
            <TextInput
              autoFocus
              value={text}
              onChangeText={setText}
              keyboardType="number-pad"
              placeholder={pending?.maxFloor ? `0–${pending.maxFloor}` : '楼层号'}
              placeholderTextColor={colors.textTertiary}
              style={[styles.input, { color: colors.textPrimary, borderColor: colors.divider }]}
              onSubmitEditing={() => {
                if (!pending) return;
                close();
                submitText(text, pending.maxFloor, pending.onSubmit);
              }}
            />
            <View style={styles.actions}>
              <Pressable onPress={close} hitSlop={8}>
                <Text style={[styles.action, { color: colors.textSecondary }]}>取消</Text>
              </Pressable>
              <Pressable
                hitSlop={8}
                onPress={() => {
                  if (!pending) return;
                  close();
                  submitText(text, pending.maxFloor, pending.onSubmit);
                }}
              >
                <Text style={[styles.action, { color: colors.brand }]}>跳转</Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    );

  return { promptFloor, floorPromptElement };
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.35)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  card: {
    width: '100%',
    maxWidth: 320,
    borderRadius: radius.card,
    padding: spacing.lg,
    gap: spacing.md,
  },
  title: {
    fontSize: 17,
    fontWeight: '600',
  },
  input: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.soft,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    fontSize: 16,
  },
  actions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: spacing.lg,
  },
  action: {
    fontSize: 16,
    fontWeight: '600',
  },
});
