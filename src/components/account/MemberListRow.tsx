import Ionicons from '@react-native-vector-icons/ionicons';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { memberAvatarUrl } from '@/api/account';
import { AvatarImage } from '@/components/AvatarImage';
import { useAppTheme } from '@/theme/ThemeProvider';
import { spacing } from '@/theme/tokens';
import { useDevicePrefs } from '@/store/devicePrefs';
import { displayLevel } from '@/utils/levelProgress';
import type { MemberListItem } from '@/utils/accountParsers';

/** 用户列表的一行（关注 / 粉丝 / 用户搜索共用）。 */
export function MemberListRow({
  member,
  onPress,
  onLongPress,
  action,
}: {
  member: MemberListItem;
  onPress: (member: MemberListItem) => void;
  onLongPress?: (member: MemberListItem) => void;
  action?: { label: string; onPress: (member: MemberListItem) => void; busy?: boolean };
}) {
  const { colors } = useAppTheme();
  const { extendedLevels } = useDevicePrefs();
  const rank = displayLevel(member.rank, member.coin, extendedLevels);
  const meta = [
    rank !== undefined ? `Lv.${rank}${rank >= 7 ? ' 续算' : ''}` : null,
    member.posts !== undefined ? `主题 ${member.posts}` : null,
    member.comments !== undefined ? `回复 ${member.comments}` : null,
    member.fans !== undefined ? `粉丝 ${member.fans}` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <Pressable
      onPress={() => onPress(member)}
      onLongPress={onLongPress ? () => onLongPress(member) : undefined}
      style={({ pressed }) => [
        styles.row,
        {
          backgroundColor: pressed ? colors.surface2 : colors.card,
          borderBottomColor: colors.divider,
        },
      ]}
    >
      <AvatarImage
        uri={memberAvatarUrl(member.uid)}
        style={[styles.avatar, { backgroundColor: colors.surface2 }]}
        iconSize={18}
      />
      <View style={styles.body}>
        <Text style={[styles.name, { color: colors.textPrimary }]} numberOfLines={1}>
          {member.username}
        </Text>
        {member.bio ? (
          <Text style={[styles.meta, { color: colors.textSecondary }]} numberOfLines={1}>
            {member.bio}
          </Text>
        ) : null}
        {meta ? (
          <Text style={[styles.meta, { color: colors.textTertiary }]} numberOfLines={1}>
            {meta}
          </Text>
        ) : null}
      </View>
      {action ? (
        <Pressable
          onPress={() => action.onPress(member)}
          disabled={action.busy}
          hitSlop={6}
          style={({ pressed }) => [
            styles.action,
            { borderColor: colors.divider, opacity: pressed || action.busy ? 0.6 : 1 },
          ]}
        >
          <Text style={[styles.actionText, { color: colors.textPrimary }]}>{action.label}</Text>
        </Pressable>
      ) : (
        <Ionicons name="chevron-forward" size={15} color={colors.textTertiary} />
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
  },
  body: {
    flex: 1,
    gap: 2,
  },
  name: {
    fontSize: 15.5,
    fontWeight: '600',
  },
  meta: {
    fontSize: 12.5,
  },
  action: {
    paddingHorizontal: 12,
    height: 30,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionText: {
    fontSize: 13,
    fontWeight: '500',
  },
});
