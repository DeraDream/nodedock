import Ionicons from '@react-native-vector-icons/ionicons';
import * as Haptics from 'expo-haptics';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import ReanimatedSwipeable from 'react-native-gesture-handler/ReanimatedSwipeable';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';

import type { NotificationItem } from '@/api';
import { AvatarImage } from '@/components/AvatarImage';
import { getSelectedRowStyle } from '@/components/selectedRowStyle';
import { useAppTheme } from '@/theme/ThemeProvider';
import { radius, spacing } from '@/theme/tokens';
import { formatNotificationTime, getNotificationRowContent } from '@/utils/notificationRow';

interface NotificationRowProps {
  item: NotificationItem;
  onPress: (item: NotificationItem) => void;
  onMarkRead?: (item: NotificationItem) => void;
  /** 双栏里右侧正打开的就是这条通知对应的帖子。 */
  selected?: boolean;
}

export function NotificationRow({
  item,
  onPress,
  onMarkRead,
  selected = false,
}: NotificationRowProps) {
  const { colors, typography, viewMode } = useAppTheme();
  const isCard = viewMode === 'card';
  const isMessage = item.tab === 'message';
  const isUnread = Boolean(item.isUnread);
  const avatarSize = isMessage ? 42 : 36;
  const { activity, preview } = getNotificationRowContent(item);
  const floor =
    activity && item.floor !== undefined ? (item.floor === 0 ? '主帖' : `#${item.floor}`) : '';
  const time = formatNotificationTime(item);
  const markRead =
    isUnread && onMarkRead
      ? () => {
          void Haptics.selectionAsync();
          onMarkRead(item);
        }
      : undefined;

  const row = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[isUnread && '未读', item.actorUsername, activity, floor, preview, time]
        .filter(Boolean)
        .join('，')}
      accessibilityActions={markRead ? [{ name: 'markRead', label: '标为已读' }] : undefined}
      onAccessibilityAction={({ nativeEvent }) => {
        if (nativeEvent.actionName === 'markRead') markRead?.();
      }}
      onPress={() => onPress(item)}
      onLongPress={markRead}
      style={({ pressed }) => [
        styles.row,
        isCard ? styles.card : styles.classic,
        {
          backgroundColor: pressed ? colors.surface2 : selected ? `${colors.brand}12` : colors.card,
        },
        selected && getSelectedRowStyle(isCard, colors.brand),
      ]}
    >
      <View style={styles.avatar}>
        <AvatarImage
          uri={item.actorAvatar}
          iconSize={isMessage ? 21 : 18}
          style={{
            width: avatarSize,
            height: avatarSize,
            borderRadius: avatarSize / 2,
            backgroundColor: colors.surface2,
          }}
        />
        {isUnread ? (
          <View
            style={[styles.unreadDot, { backgroundColor: colors.alert, borderColor: colors.card }]}
          />
        ) : null}
      </View>

      <View style={styles.content}>
        <View style={styles.header}>
          <Text
            style={[
              isMessage ? typography.button : typography.username,
              styles.name,
              { color: colors.textPrimary },
            ]}
            numberOfLines={1}
            maxFontSizeMultiplier={1.35}
          >
            {item.actorUsername}
          </Text>
          {isMessage && item.isCachedConversation ? (
            <Text style={[typography.metadata, { color: colors.textTertiary }]} numberOfLines={1}>
              本地缓存
            </Text>
          ) : null}
          {activity ? (
            <Text
              style={[typography.metadata, styles.activity, { color: colors.textSecondary }]}
              adjustsFontSizeToFit
              minimumFontScale={0.8}
              numberOfLines={1}
              maxFontSizeMultiplier={1.35}
            >
              {activity}
            </Text>
          ) : null}
          {floor ? (
            <Text
              style={[typography.metadata, { color: colors.textSecondary }]}
              numberOfLines={1}
              maxFontSizeMultiplier={1.35}
            >
              {floor}
            </Text>
          ) : null}
          {time ? (
            <Text
              style={[typography.metadata, styles.time, { color: colors.textSecondary }]}
              numberOfLines={1}
              maxFontSizeMultiplier={1.35}
            >
              {time}
            </Text>
          ) : null}
        </View>
        <Text
          style={[
            typography.body,
            {
              fontSize: isMessage ? typography.button.fontSize : typography.body.fontSize,
              lineHeight: typography.navTitle.lineHeight,
              fontWeight: isUnread ? '500' : '400',
              color: isUnread
                ? colors.textPrimary
                : isMessage
                  ? colors.textSecondary
                  : `${colors.textPrimary}BF`,
            },
          ]}
          numberOfLines={2}
        >
          {preview}
        </Text>
      </View>
      {!isCard ? (
        <View
          style={[
            styles.divider,
            { left: spacing.lg + avatarSize + styles.row.gap, backgroundColor: colors.divider },
          ]}
        />
      ) : null}
    </Pressable>
  );

  if (!markRead) return row;

  // 只从时间所在的右侧区域起滑，其他区域留给三个 Tab 的横向切换。
  return (
    <ReanimatedSwipeable
      key={item.id}
      hitSlop={{ right: 0, width: 96 }}
      dragOffsetFromLeft={10000}
      overshootRight={false}
      renderRightActions={(progress, _translation, swipeable) => (
        <MarkReadAction
          progress={progress}
          onPress={() => {
            swipeable.close();
            markRead();
          }}
        />
      )}
    >
      {row}
    </ReanimatedSwipeable>
  );
}

function MarkReadAction({
  progress,
  onPress,
}: {
  progress: SharedValue<number>;
  onPress: () => void;
}) {
  const { colors, typography, viewMode } = useAppTheme();
  // 收起时完全隐藏，避免按钮从圆角卡片或双栏选中态的半透明背景透出。
  const reveal = useAnimatedStyle(() => ({ opacity: progress.value }));
  return (
    <Animated.View style={reveal}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="标为已读"
        onPress={onPress}
        style={({ pressed }) => [
          styles.action,
          viewMode === 'card' && styles.cardAction,
          { backgroundColor: pressed ? colors.brandPressed : colors.brand },
        ]}
      >
        <Ionicons name="mail-open-outline" size={20} color="#FFFFFF" />
        <Text style={[typography.nodePill, styles.actionLabel]}>标为已读</Text>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    paddingVertical: spacing.md,
  },
  card: {
    marginHorizontal: spacing.sm,
    marginVertical: spacing.xs,
    paddingHorizontal: spacing.md,
    borderRadius: radius.card,
    borderCurve: 'continuous',
  },
  classic: {
    paddingHorizontal: spacing.lg,
  },
  avatar: {
    marginTop: 1,
  },
  unreadDot: {
    position: 'absolute',
    top: -2,
    right: -3,
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 2,
  },
  content: {
    flex: 1,
    gap: 6,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  name: {
    flexShrink: 1,
    minWidth: 24,
  },
  activity: {
    flexShrink: 0.25,
  },
  time: {
    marginLeft: 'auto',
    maxWidth: '38%',
  },
  divider: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    height: StyleSheet.hairlineWidth,
  },
  action: {
    flex: 1,
    minWidth: 80,
    paddingHorizontal: spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  cardAction: {
    marginVertical: spacing.xs,
    marginRight: spacing.sm,
    borderRadius: radius.card,
    borderCurve: 'continuous',
  },
  actionLabel: {
    color: '#FFFFFF',
  },
});
