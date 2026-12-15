import Ionicons from '@react-native-vector-icons/ionicons';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { MemberReplyItem } from '@/api';
import { getSelectedRowStyle } from '@/components/selectedRowStyle';
import { useAppTheme } from '@/theme/ThemeProvider';
import { radius, spacing, typography } from '@/theme/tokens';
import { isDrawerGestureBlockingTap } from '@/utils/drawerGestureGuard';

interface MemberReplyRowProps {
  item: MemberReplyItem;
  onPress: (item: MemberReplyItem) => void;
  /** 双栏里右侧正打开的就是这条回复所在的帖子。 */
  selected?: boolean;
}

export function MemberReplyRow({ item, onPress, selected = false }: MemberReplyRowProps) {
  const { colors, viewMode } = useAppTheme();
  const isCard = viewMode === 'card';

  return (
    <Pressable
      onPress={() => {
        if (isDrawerGestureBlockingTap()) return;
        onPress(item);
      }}
      style={({ pressed }) => [
        styles.base,
        isCard ? styles.cardContainer : styles.classicContainer,
        {
          backgroundColor: pressed ? colors.surface2 : selected ? `${colors.brand}12` : colors.card,
          borderBottomColor: colors.divider,
        },
        selected && getSelectedRowStyle(isCard, colors.brand),
      ]}
    >
      <View style={styles.header}>
        <Ionicons name="return-down-forward-outline" size={14} color={colors.textSecondary} />
        <Text
          style={[typography.metadata, styles.topicTitle, { color: colors.textSecondary }]}
          numberOfLines={1}
        >
          回复了「{item.topicTitle}」
        </Text>
      </View>

      <Text style={[typography.body, { color: colors.textPrimary }]} numberOfLines={4}>
        {item.content}
      </Text>

      <View style={styles.footer}>
        {item.nodeTitle ? (
          <View style={[styles.nodePill, { backgroundColor: colors.surface2 }]}>
            <Text
              style={[typography.nodePill, { color: colors.textSecondary }]}
              maxFontSizeMultiplier={1.35}
            >
              {item.nodeTitle}
            </Text>
          </View>
        ) : null}
        <View style={styles.spacer} />
        {item.timeText ? (
          <Text
            style={[typography.metadata, { color: colors.textTertiary }]}
            maxFontSizeMultiplier={1.35}
          >
            {item.timeText}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    gap: spacing.sm,
  },
  cardContainer: {
    marginHorizontal: spacing.lg,
    marginVertical: spacing.xs,
    padding: spacing.md,
    borderRadius: radius.card,
  },
  classicContainer: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderRadius: radius.none,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  topicTitle: {
    flex: 1,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  nodePill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: radius.soft,
  },
  spacer: {
    flex: 1,
  },
});
