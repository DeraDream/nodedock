import Ionicons from '@react-native-vector-icons/ionicons';
import * as Haptics from 'expo-haptics';
import React, { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import type { Reply } from '@/api';
import { AvatarImage } from '@/components/AvatarImage';
import { DrumstickIcon } from '@/components/DrumstickIcon';
import { openMemberQuickCard } from '@/components/MemberQuickCardModal';
import { ProBadge } from '@/components/ProBadge';
import { ReplyBadge } from '@/components/ReplyBadge';
import { ReplyMoreMenu } from '@/components/ReplyMoreMenu';
import { RichContent } from '@/components/RichContent';
import { RoleBadges } from '@/components/RoleBadges';
import { UserMetaBadges } from '@/components/UserMetaBadges';
import { UserSignature } from '@/components/UserSignature';
import { useAppTheme } from '@/theme/ThemeProvider';
import { spacing } from '@/theme/tokens';
import { formatRelativeTime } from '@/utils/format';
import { toastError } from '@/utils/toast';
import { THREAD_GEOMETRY, type ReplyThreadRow } from '@/utils/replyThreading';

const ACTION_ROW_HEIGHT = 26; // 与 iOS 三点菜单的点击区域等高

interface ReplyItemProps {
  reply: Reply;
  floor: number;
  topicId?: number;
  commentsPerPage?: number;
  isOp: boolean;
  isThanked?: boolean;
  isUpvoted?: boolean;
  isChickenLegged?: boolean;
  threadRow?: ReplyThreadRow;
  onToggleThreadCollapse?: (replyId: number) => void;
  isHighlighted?: boolean;
  onReplyToUser?: (username: string, floor?: number) => void;
  onUpvoteReply?: (reply: Reply) => Promise<void>;
  onChickenLegReply?: (reply: Reply) => Promise<void>;
  onEditReply?: (reply: Reply, floor: number) => void;
  canEdit?: boolean;
  isSelf?: boolean;
  onPressMember?: (username: string) => void;
  onMore?: (reply: Reply) => void;
  onCopyReply?: (reply: Reply) => void;
  onReportReply?: (reply: Reply, reason: string) => void;
  onBlockAuthor?: (reply: Reply) => void;
  onLongPress?: (reply: Reply) => void;
}

/**
 * Long-press anywhere on a floor opens the native action sheet (iOS convention, like Mail / Messages).
 */
export function ReplyItem(props: ReplyItemProps) {
  const { onLongPress, reply } = props;
  if (!onLongPress) {
    return <ReplyItemBody {...props} />;
  }
  return (
    <Pressable
      delayLongPress={380}
      onLongPress={() => {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
        onLongPress(reply);
      }}
      accessibilityActions={[{ name: 'longpress', label: '更多操作' }]}
      onAccessibilityAction={(e) => {
        if (e.nativeEvent.actionName === 'longpress') onLongPress(reply);
      }}
    >
      <ReplyItemBody {...props} />
    </Pressable>
  );
}

function ReplyItemBody({
  reply,
  floor,
  topicId,
  commentsPerPage,
  isOp,
  isUpvoted = false,
  isChickenLegged = false,
  threadRow,
  onToggleThreadCollapse,
  isHighlighted = false,
  onReplyToUser,
  onUpvoteReply,
  onChickenLegReply,
  onEditReply,
  canEdit = false,
  isSelf = false,
  onPressMember,
  onMore,
  onCopyReply,
  onReportReply,
  onBlockAuthor,
}: ReplyItemProps) {
  const { colors, typography, viewMode } = useAppTheme();
  const isCard = viewMode === 'card';
  const likeCount = Math.max(0, reply.likeCount ?? 0);
  const chickenLegCount = Math.max(0, reply.chickenLegCount ?? 0);
  const [pendingUpvoteReplyId, setPendingUpvoteReplyId] = useState<number | null>(null);
  const isUpvotePending = pendingUpvoteReplyId === reply.id;
  const [pendingChickenReplyId, setPendingChickenReplyId] = useState<number | null>(null);
  const isChickenPending = pendingChickenReplyId === reply.id;
  const handlePressAuthorCard = (focusTagEditor = false) => {
    if (!reply.member.username) return;
    openMemberQuickCard({
      username: reply.member.username,
      uid: reply.member.id,
      avatar: reply.member.avatar,
      badges: reply.member.badges ?? reply.badges,
      isPro: reply.member.isPro,
      focusTagEditor,
    });
  };

  // 平铺复用独立一级回复的布局，不添加树线、折叠按钮或子楼缩进。
  const depth = threadRow?.depth ?? 0;
  const isTreeEnd = threadRow?.isTreeEnd ?? true;
  const avatarSize = THREAD_GEOMETRY.avatarSize(depth);
  const avatarLeft = THREAD_GEOMETRY.avatarLeadingX(depth);
  const ownSpineX = THREAD_GEOMETRY.avatarCenterX(depth);
  const rowTopPad = depth > 0 ? spacing.xs : spacing.md;
  // 操作文字在菜单行内居中，扣掉行内留白后与顶部用户名对齐。
  const actionInset = Math.max(2, (ACTION_ROW_HEIGHT - typography.metadata.lineHeight) / 2);
  const rowBottomPad = !isTreeEnd ? 3 : spacing.md - actionInset;
  const avatarMidY = rowTopPad + avatarSize / 2;
  const avatarBottom = rowTopPad + avatarSize;
  const toggleCenterFromBottom = rowBottomPad + (threadRow?.isCollapsed ? 14 : 15);
  const spineColor = colors.isDark ? 'rgba(155, 162, 175, 0.34)' : 'rgba(120, 126, 138, 0.36)';

  const lastAncestorLevel = (threadRow?.ancestorContinues.length ?? 0) - 1;
  const parentSpineX =
    lastAncestorLevel >= 0 ? THREAD_GEOMETRY.avatarCenterX(lastAncestorLevel) : 0;
  const cappedLaneX = (lane: number) => avatarLeft - 8 - lane * 5;

  return (
    <View
      style={[
        styles.threadRowRoot,
        {
          paddingTop: rowTopPad,
          paddingBottom: rowBottomPad,
          paddingLeft: avatarLeft,
          paddingRight: 14,
          backgroundColor: isHighlighted ? `${colors.brand}14` : colors.card,
          borderBottomWidth: !isCard && isTreeEnd ? StyleSheet.hairlineWidth : 0,
          borderBottomColor: colors.divider,
        },
      ]}
    >
      {/* Continuing ancestor vertical spines */}
      {threadRow?.ancestorContinues.map((keep, level) =>
        keep ? (
          <View
            key={`spine-${level}`}
            pointerEvents="none"
            style={{
              position: 'absolute',
              left: THREAD_GEOMETRY.avatarCenterX(level) - 0.75,
              top: 0,
              bottom: 0,
              width: 1.5,
              backgroundColor: spineColor,
            }}
          />
        ) : null,
      )}

      {/* Lines for real parent/child links after visual indentation reaches its cap. */}
      {threadRow?.cappedThroughLanes?.map((lane) => (
        <View
          key={`capped-${lane}`}
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: cappedLaneX(lane) - 0.75,
            top: 0,
            bottom: 0,
            width: 1.5,
            backgroundColor: spineColor,
          }}
        />
      ))}
      {threadRow?.cappedOutgoingLane !== undefined && !threadRow.isCollapsed ? (
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: cappedLaneX(threadRow.cappedOutgoingLane) - 0.75,
            bottom: 0,
            width: ownSpineX - cappedLaneX(threadRow.cappedOutgoingLane) - 6,
            height: toggleCenterFromBottom,
            borderLeftWidth: 1.5,
            borderTopWidth: 1.5,
            borderTopLeftRadius: 6,
            borderColor: spineColor,
          }}
        />
      ) : null}

      {/* Curved elbow from the actual parent's line to the avatar's left edge. */}
      {lastAncestorLevel >= 0 ? (
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            left:
              (threadRow?.cappedIncomingLane !== undefined
                ? cappedLaneX(threadRow.cappedIncomingLane)
                : parentSpineX) - 0.75,
            top: 0,
            width: Math.max(
              THREAD_GEOMETRY.ELBOW_RADIUS,
              avatarLeft -
                (threadRow?.cappedIncomingLane !== undefined
                  ? cappedLaneX(threadRow.cappedIncomingLane)
                  : parentSpineX) -
                1,
            ),
            height: avatarMidY + 0.75,
            borderLeftWidth: 1.5,
            borderBottomWidth: 1.5,
            borderBottomLeftRadius: THREAD_GEOMETRY.ELBOW_RADIUS,
            borderColor: spineColor,
          }}
        />
      ) : null}

      {/* Own vertical spine broken cleanly around the [-]/[+] collapse toggle */}
      {threadRow?.hasChildren ? (
        <>
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              left: ownSpineX - 0.75,
              top: avatarBottom + 4,
              bottom: toggleCenterFromBottom + 9,
              width: 1.5,
              backgroundColor: spineColor,
            }}
          />
          {threadRow.extendsOwnLine &&
          threadRow.cappedOutgoingLane === undefined &&
          !threadRow.isCollapsed ? (
            <View
              pointerEvents="none"
              style={{
                position: 'absolute',
                left: ownSpineX - 0.75,
                height: Math.max(0, toggleCenterFromBottom - 9),
                bottom: 0,
                width: 1.5,
                backgroundColor: spineColor,
              }}
            />
          ) : null}
        </>
      ) : null}

      {/* Left column: circular avatar */}
      <Pressable
        hitSlop={6}
        disabled={!reply.member.username && !onPressMember}
        onPress={() => {
          if (reply.member.username) {
            handlePressAuthorCard(false);
          } else if (onPressMember) {
            onPressMember(reply.member.username);
          }
        }}
        style={({ pressed }) => [pressed ? { opacity: 0.65 } : null]}
      >
        <AvatarImage
          uri={reply.member.avatar}
          style={{
            width: avatarSize,
            height: avatarSize,
            borderRadius: avatarSize / 2,
            backgroundColor: colors.surface2,
          }}
          iconSize={depth > 0 ? 12 : 15}
        />
      </Pressable>

      {/* Right column: author header + body + Reddit action bar + collapsed summary */}
      <View style={styles.threadBodyCol}>
        <View style={styles.header}>
          <Pressable
            hitSlop={6}
            disabled={!reply.member.username && !onPressMember}
            onPress={() => {
              if (reply.member.username) {
                handlePressAuthorCard(false);
              } else if (onPressMember) {
                onPressMember(reply.member.username);
              }
            }}
            style={({ pressed }) => [styles.authorTrigger, pressed ? { opacity: 0.65 } : null]}
          >
            <Text
              style={[typography.username, { color: colors.textPrimary }]}
              maxFontSizeMultiplier={1.35}
            >
              {reply.member.username}
            </Text>
          </Pressable>

          <UserMetaBadges
            username={reply.member.username}
            uid={reply.member.id}
            onPressTag={() => handlePressAuthorCard(true)}
          />

          {reply.member.isPro ? <ProBadge /> : null}
          <RoleBadges
            badges={reply.member.badges ?? reply.badges}
            skipPro={Boolean(reply.member.isPro)}
          />

          {isOp ? <ReplyBadge label="楼主" /> : null}
          {reply.isHot ? <ReplyBadge label="热评" /> : null}
          {reply.isPinned || reply.isPinnedCopy ? <ReplyBadge label="置顶" /> : null}

          <Text
            style={[typography.metadata, { color: colors.textSecondary }]}
            maxFontSizeMultiplier={1.35}
          >
            {formatRelativeTime(reply.created) || reply.createdText || ''}
            {reply.editedText ? ' · 已编辑' : ''}
          </Text>

          <View style={styles.spacer} />

          <Text
            style={[typography.metadata, { color: colors.textTertiary, fontSize: 11 }]}
            maxFontSizeMultiplier={1.35}
          >
            #{floor}
          </Text>
        </View>

        {threadRow?.unresolvedParentFloor ? (
          <Text
            style={[typography.metadata, { color: colors.textSecondary, marginBottom: spacing.xs }]}
            maxFontSizeMultiplier={1.35}
          >
            回复 #{threadRow.unresolvedParentFloor} 楼
          </Text>
        ) : null}

        <RichContent
          content={reply.content}
          contentRendered={reply.contentRendered}
          topicId={topicId}
          floor={floor}
          commentsPerPage={commentsPerPage}
        />

        <UserSignature signature={reply.signatureHtml ?? reply.signature} />

        <View style={styles.threadActions}>
          {onUpvoteReply ? (
            <Pressable
              hitSlop={12}
              accessibilityRole="button"
              accessibilityLabel={`点赞 ${likeCount}`}
              accessibilityState={{
                selected: isUpvoted,
                busy: isUpvotePending,
                disabled: isUpvotePending,
              }}
              disabled={isUpvotePending}
              onPress={() => {
                void Haptics.selectionAsync();
                const id = reply.id;
                setPendingUpvoteReplyId(id);
                void onUpvoteReply(reply)
                  .catch((error) =>
                    toastError('点赞失败', error instanceof Error ? error.message : '请稍后重试'),
                  )
                  .finally(() =>
                    setPendingUpvoteReplyId((current) => (current === id ? null : current)),
                  );
              }}
              style={({ pressed }) => [styles.replyAction, pressed ? { opacity: 0.65 } : null]}
            >
              {isUpvotePending ? (
                <ActivityIndicator size="small" color={colors.brand} />
              ) : (
                <Ionicons
                  name={isUpvoted ? 'thumbs-up' : 'thumbs-up-outline'}
                  size={15}
                  color={isUpvoted ? colors.brand : colors.iconInactive}
                />
              )}
              <Text
                style={[
                  typography.metadata,
                  { color: isUpvoted ? colors.brand : colors.textSecondary },
                ]}
                maxFontSizeMultiplier={1.35}
              >
                {likeCount}
              </Text>
            </Pressable>
          ) : null}

          {onChickenLegReply ? (
            <Pressable
              hitSlop={12}
              accessibilityRole="button"
              accessibilityLabel={isChickenLegged ? '已投喂鸡腿' : '投喂鸡腿'}
              accessibilityState={{ busy: isChickenPending, disabled: isChickenPending }}
              disabled={isChickenPending}
              onPress={() => {
                void Haptics.selectionAsync();
                const id = reply.id;
                setPendingChickenReplyId(id);
                void onChickenLegReply(reply)
                  .catch((error) =>
                    toastError('加鸡腿失败', error instanceof Error ? error.message : '请稍后重试'),
                  )
                  .finally(() =>
                    setPendingChickenReplyId((current) => (current === id ? null : current)),
                  );
              }}
              style={({ pressed }) => [styles.replyAction, pressed ? { opacity: 0.65 } : null]}
            >
              {isChickenPending ? (
                <ActivityIndicator size="small" color={colors.brand} />
              ) : (
                <DrumstickIcon
                  size={15}
                  color={isChickenLegged ? colors.brand : colors.iconInactive}
                />
              )}
              <Text
                style={[
                  typography.metadata,
                  { color: isChickenLegged ? colors.brand : colors.textSecondary },
                ]}
                maxFontSizeMultiplier={1.35}
              >
                {chickenLegCount}
              </Text>
            </Pressable>
          ) : null}

          {onReplyToUser ? (
            <Pressable
              hitSlop={12}
              onPress={() => {
                void Haptics.selectionAsync();
                onReplyToUser(reply.member.username, floor);
              }}
              style={styles.replyAction}
            >
              <Ionicons name="arrow-undo-outline" size={14} color={colors.iconInactive} />
              <Text
                style={[typography.metadata, { color: colors.textSecondary }]}
                maxFontSizeMultiplier={1.35}
              >
                回复
              </Text>
            </Pressable>
          ) : null}

          {onMore ? (
            <ReplyMoreMenu
              reply={reply}
              floor={floor}
              canEdit={canEdit}
              isSelf={isSelf}
              onMore={onMore}
              onReplyToUser={onReplyToUser}
              onCopyReply={onCopyReply}
              onEditReply={onEditReply}
              onReportReply={onReportReply}
              onBlockAuthor={onBlockAuthor}
            />
          ) : null}
        </View>

        {threadRow?.isCollapsed ? (
          <Pressable
            hitSlop={6}
            onPress={() => {
              void Haptics.selectionAsync();
              onToggleThreadCollapse?.(reply.id);
            }}
            style={({ pressed }) => [styles.collapsedSummaryBtn, pressed && { opacity: 0.65 }]}
          >
            <Text style={[styles.collapsedSummaryText, { color: colors.brand }]}>
              {`${threadRow.descendantCount} 条回复`}
            </Text>
          </Pressable>
        ) : null}
      </View>

      {/* Reddit [-]/[+] collapse toggle sitting right over the spine gap */}
      {threadRow?.hasChildren ? (
        <Pressable
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel={
            threadRow.isCollapsed ? `展开 ${threadRow.descendantCount} 条回复` : '折叠子回复'
          }
          onPress={() => {
            void Haptics.selectionAsync();
            onToggleThreadCollapse?.(reply.id);
          }}
          style={({ pressed }) => [
            styles.threadToggleHit,
            {
              left: ownSpineX - 13,
              bottom: toggleCenterFromBottom - 13,
              opacity: pressed ? 0.6 : 1,
            },
          ]}
        >
          <Ionicons
            name={threadRow.isCollapsed ? 'add-circle-outline' : 'remove-circle-outline'}
            size={14}
            color={threadRow.isCollapsed ? colors.brand : colors.textTertiary}
          />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: 6,
    rowGap: 4,
  },
  authorTrigger: {
    flexDirection: 'row',
    maxWidth: '100%',
    alignItems: 'center',
    gap: 6,
  },
  spacer: {
    flex: 1,
  },
  replyAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 2,
  },
  threadRowRoot: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  threadBodyCol: {
    flex: 1,
    marginLeft: THREAD_GEOMETRY.TEXT_GAP,
    gap: 5,
  },
  threadActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    paddingTop: 3,
    minHeight: ACTION_ROW_HEIGHT + 3,
  },
  threadToggleHit: {
    position: 'absolute',
    width: 26,
    height: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  collapsedSummaryBtn: {
    paddingVertical: 3,
    alignSelf: 'flex-start',
  },
  collapsedSummaryText: {
    fontSize: 13,
    fontWeight: '500',
  },
});
