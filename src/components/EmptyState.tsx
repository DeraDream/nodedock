import Ionicons, { type IoniconsIconName } from '@react-native-vector-icons/ionicons';
import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { useAppTheme } from '@/theme/ThemeProvider';
import { radius, spacing, typography } from '@/theme/tokens';

interface EmptyStateProps {
  icon?: IoniconsIconName;
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
  secondaryActionLabel?: string;
  onSecondaryAction?: () => void;
  loading?: boolean;
  align?: 'center' | 'top';
}

export function EmptyState({
  icon = 'albums-outline',
  title,
  description,
  actionLabel,
  onAction,
  secondaryActionLabel,
  onSecondaryAction,
  loading = false,
  align = 'center',
}: EmptyStateProps) {
  const { colors } = useAppTheme();
  const containerStyle = align === 'top' ? styles.topContainer : styles.container;

  if (loading) {
    return (
      <View style={containerStyle}>
        <ActivityIndicator size="small" color={colors.brand} />
        <Text style={[typography.metadata, { color: colors.textSecondary, marginTop: spacing.sm }]}>
          {title}
        </Text>
      </View>
    );
  }

  return (
    <View style={containerStyle}>
      <View style={[styles.iconCircle, { backgroundColor: colors.surface2 }]}>
        <Ionicons name={icon} size={28} color={colors.textSecondary} />
      </View>
      <Text style={[typography.navTitle, styles.title, { color: colors.textPrimary }]}>
        {title}
      </Text>
      {description ? (
        <Text style={[typography.body, styles.desc, { color: colors.textSecondary }]}>
          {description}
        </Text>
      ) : null}
      {(actionLabel && onAction) || (secondaryActionLabel && onSecondaryAction) ? (
        <View style={styles.actionsRow}>
          {actionLabel && onAction ? (
            <Pressable
              onPress={onAction}
              style={({ pressed }) => [
                styles.button,
                { backgroundColor: pressed ? colors.brandPressed : colors.brand },
              ]}
            >
              <Text style={[typography.button, styles.buttonText]}>{actionLabel}</Text>
            </Pressable>
          ) : null}
          {secondaryActionLabel && onSecondaryAction ? (
            <Pressable
              onPress={onSecondaryAction}
              style={({ pressed }) => [
                styles.secondaryButton,
                {
                  backgroundColor: pressed ? colors.divider : colors.surface2,
                  borderColor: colors.divider,
                },
              ]}
            >
              <Text style={[typography.button, { color: colors.textPrimary }]}>
                {secondaryActionLabel}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    paddingVertical: 56,
  },
  topContainer: {
    alignItems: 'center',
    justifyContent: 'flex-start',
    paddingHorizontal: 32,
    paddingTop: 32,
    paddingBottom: 24,
  },
  iconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.md,
  },
  title: {
    textAlign: 'center',
  },
  desc: {
    textAlign: 'center',
    marginTop: spacing.xs,
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: spacing.lg,
  },
  button: {
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: radius.pill,
  },
  secondaryButton: {
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  buttonText: {
    color: '#FFFFFF',
  },
});
