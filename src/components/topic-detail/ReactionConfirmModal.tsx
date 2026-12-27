import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import { useAppTheme } from '@/theme/ThemeProvider';
import { radius, spacing } from '@/theme/tokens';

export function ReactionConfirmModal({
  message,
  onCancel,
  onConfirm,
}: {
  message: string | null;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const { colors, typography } = useAppTheme();
  return (
    <Modal visible={message !== null} transparent animationType="fade" onRequestClose={onCancel}>
      <View style={styles.backdrop}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onCancel}
          accessibilityLabel="关闭确认弹窗"
        />
        <View
          accessibilityViewIsModal
          style={[styles.dialog, { backgroundColor: colors.surface2 }]}
        >
          <Text style={[typography.body, { color: colors.textPrimary }]}>{message}</Text>
          <View style={styles.actions}>
            <Pressable
              accessibilityRole="button"
              onPress={onCancel}
              style={[styles.button, { backgroundColor: colors.card }]}
            >
              <Text style={[typography.button, { color: colors.textPrimary }]}>取消</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={onConfirm}
              style={[styles.button, { backgroundColor: colors.brand }]}
            >
              <Text style={[typography.button, { color: '#FFFFFF' }]}>确认</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
  },
  dialog: {
    alignSelf: 'center',
    width: '100%',
    maxWidth: 420,
    borderRadius: radius.card,
    padding: spacing.lg,
    gap: spacing.lg,
  },
  actions: { flexDirection: 'row', gap: spacing.sm },
  button: {
    flex: 1,
    height: 44,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
