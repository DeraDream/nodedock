import Ionicons from '@react-native-vector-icons/ionicons';
import * as Haptics from 'expo-haptics';
import { SymbolView } from 'expo-symbols';
import React from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { stripHtml, type TopicSummary } from '@/api';
import { AvatarImage } from '@/components/AvatarImage';
import { HighlightedTitle } from '@/components/HighlightedTitle';
import { ProBadge } from '@/components/ProBadge';
import { RoleBadges } from '@/components/RoleBadges';
import { UserMetaBadges } from '@/components/UserMetaBadges';
import { useIsTopicRead } from '@/store/BrowsingHistoryProvider';
import { useAppTheme, type ViewMode } from '@/theme/ThemeProvider';
import { radius, spacing, type AppTypography } from '@/theme/tokens';
import { isDrawerGestureBlockingTap } from '@/utils/drawerGestureGuard';
import { formatCount, formatRelativeTime } from '@/utils/format';

interface TopicCardProps {
  topic: TopicSummary;
  onPress: (topic: TopicSummary) => void;
  onLongPress?: (topic: TopicSummary) => void;
  onPressNode?: (nodeName: string) => void;
  onPressMember?: (username: string, uid?: number) => void;
  showPreview?: boolean;
  timestampLabel?: string;
  selected?: boolean;
  /** 已读主题标题变淡。浏览记录页本身全是已读，传 false 关闭。 */
  dimWhenRead?: boolean;
  typographyOverride?: AppTypography;
  viewModeOverride?: ViewMode;
  showTopicPreviewOverride?: boolean;
  fetchMemberMeta?: boolean;
}

export function TopicCard({
  topic,
  onPress,
  onLongPress,
  onPressNode,
  onPressMember,
  showPreview = true,
  timestampLabel,
  selected = false,
  dimWhenRead = true,
  typographyOverride,
  viewModeOverride,
  showTopicPreviewOverride,
  fetchMemberMeta = true,
}: TopicCardProps) {
  const theme = useAppTheme();
  const { colors, accentColor } = theme;
  const viewMode = viewModeOverride ?? theme.viewMode;
  const typography = typographyOverride ?? theme.typography;
  const showTopicPreview = showTopicPreviewOverride ?? theme.showTopicPreview;
  const isRead = useIsTopicRead(topic.id);
  const showAsRead = dimWhenRead && isRead && !selected;
  const titleColor = showAsRead ? colors.textSecondary : colors.textPrimary;
  const isCard = viewMode === 'card';
  const pinColor = accentColor === 'default' ? '#FF6B2C' : colors.brand;
  const previewText =
    showTopicPreview && showPreview
      ? (topic.content || stripHtml(topic.contentRendered))
          .slice(0, 320)
          .replace(/\s+/g, ' ')
          .trim()
      : '';
  const timeLabel = timestampLabel ?? formatRelativeTime(topic.lastTouched || topic.created);
  const pinBadge = topic.isPinned ? (
    <View
      accessibilityLabel="置顶"
      style={[styles.pinBadge, !isCard && styles.classicPin, { backgroundColor: `${pinColor}1A` }]}
    >
      {Platform.OS === 'ios' ? (
        <SymbolView name="pin.fill" size={11.5} tintColor={pinColor} style={styles.pinIcon} />
      ) : (
        <Ionicons name="pin" size={12} color={pinColor} style={styles.pinIcon} />
      )}
    </View>
  ) : null;

  return (
    <Pressable
      onPress={() => {
        if (isDrawerGestureBlockingTap()) return;
        onPress(topic);
      }}
      accessibilityHint={showAsRead ? '已读' : undefined}
      onLongPress={
        onLongPress
          ? () => {
              if (isDrawerGestureBlockingTap()) return;
              void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
              onLongPress(topic);
            }
          : undefined
      }
      style={({ pressed }) => [
        styles.base,
        isCard ? styles.cardContainer : styles.classicContainer,
        selected && (isCard ? styles.cardSelected : styles.classicSelected),
        {
          backgroundColor: pressed ? colors.surface2 : selected ? `${colors.brand}12` : colors.card,
          borderBottomColor: colors.divider,
          borderColor: selected ? `${colors.brand}45` : undefined,
          borderLeftColor: selected && !isCard ? colors.brand : undefined,
        },
      ]}
    >
      {/* 卡片模式将时间放在底栏，为作者信息留出空间。 */}
      <View style={styles.header}>
        <Pressable
          hitSlop={6}
          disabled={!topic.member?.username || !onPressMember}
          onPress={() => {
            if (isDrawerGestureBlockingTap()) return;
            if (topic.member?.username && onPressMember) {
              void Haptics.selectionAsync();
              onPressMember(topic.member.username, topic.member.id);
            }
          }}
          style={({ pressed }) => [
            styles.authorTrigger,
            pressed && onPressMember ? styles.authorTriggerPressed : null,
          ]}
        >
          <AvatarImage
            uri={topic.member?.avatar}
            style={[
              isCard ? styles.cardAvatar : styles.avatar,
              { backgroundColor: colors.surface2 },
            ]}
            iconSize={12}
          />

          <Text
            style={[typography.username, { color: colors.textPrimary }]}
            numberOfLines={1}
            maxFontSizeMultiplier={1.35}
          >
            {topic.member?.username ?? '匿名'}
          </Text>
          <UserMetaBadges
            username={topic.member?.username}
            uid={topic.member?.id}
            fetchEnabled={fetchMemberMeta && topic.id > 0}
          />
          {topic.member?.isPro ? <ProBadge /> : null}
          <RoleBadges badges={topic.member?.badges} skipPro={Boolean(topic.member?.isPro)} />
        </Pressable>

        {!isCard && timeLabel ? (
          <>
            <Text
              style={[styles.dot, { color: colors.textSecondary }]}
              maxFontSizeMultiplier={1.35}
            >
              •
            </Text>

            <Text
              style={[typography.metadata, { color: colors.textSecondary }]}
              numberOfLines={1}
              maxFontSizeMultiplier={1.35}
            >
              {timeLabel}
            </Text>
          </>
        ) : null}

        <View style={styles.spacer} />

        {isCard ? pinBadge : null}
        {topic.isLocked ? (
          <View style={[styles.lockPill, { backgroundColor: `${colors.alert}16` }]}>
            {Platform.OS === 'ios' ? (
              <SymbolView name="lock.fill" size={10} tintColor={colors.alert} />
            ) : (
              <Ionicons name="lock-closed" size={10} color={colors.alert} />
            )}
            {topic.requiredReadingLevel ? (
              <Text
                style={[styles.lockLevelText, { color: colors.alert }]}
                maxFontSizeMultiplier={1.2}
              >
                {`Lv.${topic.requiredReadingLevel}`}
              </Text>
            ) : null}
          </View>
        ) : null}

        {topic.node ? (
          <Pressable
            hitSlop={8}
            onPress={() => {
              if (isDrawerGestureBlockingTap()) return;
              if (topic.node?.name && onPressNode) {
                void Haptics.selectionAsync();
                onPressNode(topic.node.name);
              }
            }}
            style={[styles.nodePill, { backgroundColor: colors.surface2 }]}
          >
            <Text
              style={[typography.nodePill, { color: colors.textSecondary }]}
              numberOfLines={1}
              maxFontSizeMultiplier={1.35}
            >
              {topic.node.title || topic.node.name}
            </Text>
          </Pressable>
        ) : null}
      </View>

      {!isCard && pinBadge ? (
        <View style={styles.pinnedTitleRow}>
          {pinBadge}
          <Text
            style={[typography.postTitle, styles.pinnedTitleText, { color: titleColor }]}
            numberOfLines={2}
          >
            <HighlightedTitle title={topic.title} color={colors.brand} />
          </Text>
        </View>
      ) : (
        <Text style={[typography.postTitle, { color: titleColor }]} numberOfLines={2}>
          <HighlightedTitle title={topic.title} color={colors.brand} />
        </Text>
      )}

      {/* Optional Body Preview */}
      {previewText.length > 0 ? (
        <Text
          style={[
            typography.body,
            { color: showAsRead ? colors.textTertiary : colors.textSecondary },
          ]}
          numberOfLines={2}
        >
          {previewText}
        </Text>
      ) : null}

      {!topic.repliesUnknown || topic.lastReplyBy || (isCard && timeLabel) ? (
        <View style={styles.footer}>
          {topic.repliesUnknown ? null : (
            <View style={styles.footerItem}>
              <Ionicons name="chatbubble-outline" size={15} color={colors.iconInactive} />
              <Text
                style={[typography.metadata, { color: colors.textSecondary }]}
                maxFontSizeMultiplier={1.35}
              >
                {formatCount(topic.replies)} 回复
              </Text>
            </View>
          )}

          {topic.lastReplyBy ? (
            <Text
              style={[
                typography.metadata,
                isCard ? styles.cardLastReply : styles.lastReply,
                { color: colors.textTertiary },
              ]}
              numberOfLines={1}
              maxFontSizeMultiplier={1.35}
            >
              最后回复 {topic.lastReplyBy}
            </Text>
          ) : null}

          {isCard && timeLabel ? (
            <Text
              style={[typography.metadata, styles.cardTime, { color: colors.textSecondary }]}
              numberOfLines={1}
              maxFontSizeMultiplier={1.35}
            >
              {timeLabel}
            </Text>
          ) : null}
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    gap: spacing.sm,
  },
  cardContainer: {
    marginHorizontal: spacing.sm,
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
  cardSelected: {
    borderWidth: 1,
  },
  classicSelected: {
    borderLeftWidth: 3,
    paddingLeft: spacing.lg - 3,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  authorTrigger: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    minWidth: 0,
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
  },
  authorTriggerPressed: {
    opacity: 0.65,
  },
  avatar: {
    width: 20,
    height: 20,
    borderRadius: 10,
  },
  cardAvatar: {
    width: 22,
    height: 22,
    borderRadius: 11,
  },
  dot: {
    fontSize: 12,
  },
  spacer: {
    flex: 1,
  },
  pinnedTitleRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
  },
  pinBadge: {
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  classicPin: {
    marginTop: 2,
  },
  pinIcon: {
    transform: [{ rotate: '45deg' }],
  },
  pinnedTitleText: {
    flex: 1,
  },
  lockPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: radius.soft,
  },
  lockLevelText: {
    fontSize: 11,
    fontWeight: '700',
    lineHeight: 14,
  },
  nodePill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.soft,
    maxWidth: 120,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginTop: 2,
  },
  footerItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  lastReply: {
    flexShrink: 1,
  },
  cardLastReply: {
    flex: 1,
  },
  cardTime: {
    marginLeft: 'auto',
    flexShrink: 1,
    fontVariant: ['tabular-nums'],
  },
});
