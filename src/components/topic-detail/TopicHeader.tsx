import Ionicons from '@react-native-vector-icons/ionicons';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import React from 'react';
import { ActivityIndicator, Pressable, Text, View, type LayoutChangeEvent } from 'react-native';

import type { TopicDetail } from '@/api';
import { AvatarImage } from '@/components/AvatarImage';
import { openMemberQuickCard } from '@/components/MemberQuickCardModal';
import { NativeSegmentedControl } from '@/components/NativeSegmentedControl';
import { SelectableTopicTitle } from '@/components/topic-detail/SelectableTopicTitle';
import { ProBadge } from '@/components/ProBadge';
import { RichContent } from '@/components/RichContent';
import { RoleBadges } from '@/components/RoleBadges';
import { UserMetaBadges } from '@/components/UserMetaBadges';
import { UserSignature } from '@/components/UserSignature';
import type { ReplyDisplayMode } from '@/theme/ThemeProvider';
import type { AppColors, AppTypography } from '@/theme/tokens';
import { formatRelativeTime } from '@/utils/format';
import { getLoadErrorKind } from '@/utils/floorJump';
import { openChallengeVerificationPage } from '@/utils/challengeRecovery';
import { REPLY_MODE_OPTIONS } from '@/utils/replyDisplayMode';
import type { ReplyTreePrefetchProgress } from '@/utils/replyTreePrefetch';

import { styles } from './styles';

export interface TopicHeaderProps {
  topic: TopicDetail;
  reactions?: React.ReactNode;
  colors: AppColors;
  typography: AppTypography;
  isCard: boolean;
  isSelfTopic: boolean;
  hasBody: boolean;
  isTopicPreview?: boolean;
  isTopicPaused?: boolean;
  useFrostedIosHeader?: boolean;
  replyDisplayMode: ReplyDisplayMode;
  reverseReplies: boolean;
  onToggleReverseReplies: () => void;
  treePrefetchProgress?: ReplyTreePrefetchProgress | null;
  treePrefetchError?: unknown;
  onRetryTreePrefetch?: () => void;
  onTitleLayout?: (event: LayoutChangeEvent) => void;
  onOpenMember: (username?: string, uid?: number) => void;
  onOpenEditTopic: () => void;
  onSelectReplyMode: (nextMode: ReplyDisplayMode) => void;
}

export function TopicHeader({
  topic,
  reactions,
  colors,
  typography,
  isCard,
  isSelfTopic,
  hasBody,
  isTopicPreview = false,
  isTopicPaused = false,
  useFrostedIosHeader = false,
  replyDisplayMode,
  reverseReplies,
  onToggleReverseReplies,
  treePrefetchProgress,
  treePrefetchError,
  onRetryTreePrefetch,
  onTitleLayout,
  onOpenMember,
  onOpenEditTopic,
  onSelectReplyMode,
}: TopicHeaderProps) {
  return (
    <View>
      {useFrostedIosHeader ? (
        <View
          pointerEvents="none"
          style={[
            styles.liquidHeaderTopCap,
            { backgroundColor: isCard ? colors.canvas : colors.card },
          ]}
        />
      ) : null}
      <View
        style={[
          styles.topicHeader,
          isCard ? styles.topicCard : styles.classicTopicHeader,
          { backgroundColor: colors.card },
        ]}
      >
        <View style={styles.authorRow}>
          <Pressable
            disabled={!topic.member?.username}
            onPress={() => {
              if (topic.member?.username) {
                openMemberQuickCard({
                  username: topic.member.username,
                  uid: topic.member.id,
                  avatar: topic.member.avatar,
                  badges: topic.member.badges,
                  isPro: topic.member.isPro,
                });
              } else {
                onOpenMember(topic.member?.username, topic.member?.id);
              }
            }}
            style={({ pressed }) => [styles.authorPressable, pressed && { opacity: 0.65 }]}
          >
            <AvatarImage
              uri={topic.member?.avatar}
              style={[styles.avatar, { backgroundColor: colors.surface2 }]}
              iconSize={14}
            />

            <View style={styles.authorMeta}>
              <View style={styles.authorNameRow}>
                <Text style={[typography.username, { color: colors.textPrimary }]}>
                  {topic.member?.username ?? '匿名'}
                </Text>
                <UserMetaBadges
                  username={topic.member?.username}
                  uid={topic.member?.id}
                  onPressTag={() => {
                    if (topic.member?.username) {
                      openMemberQuickCard({
                        username: topic.member.username,
                        uid: topic.member.id,
                        avatar: topic.member.avatar,
                        badges: topic.member.badges,
                        isPro: topic.member.isPro,
                        focusTagEditor: true,
                      });
                    }
                  }}
                />
                {topic.member?.isPro ? <ProBadge /> : null}
                <RoleBadges badges={topic.member?.badges} skipPro={Boolean(topic.member?.isPro)} />
              </View>
              <Text style={[typography.metadata, { color: colors.textSecondary }]}>
                {topic.created ? `${formatRelativeTime(topic.created)} • ` : ''}
                {topic.replies} 条回复
                {topic.editedText ? ' • 已编辑' : ''}
              </Text>
            </View>
          </Pressable>

          {isSelfTopic && !topic.isLocked ? (
            <Pressable
              hitSlop={8}
              onPress={() => {
                void Haptics.selectionAsync();
                onOpenEditTopic();
              }}
              style={({ pressed }) => [
                styles.editTopicChip,
                {
                  backgroundColor: `${colors.brand}16`,
                  opacity: pressed ? 0.68 : 1,
                },
              ]}
            >
              <Ionicons name="create-outline" size={13} color={colors.brand} />
              <Text style={[typography.nodePill, { color: colors.brand }]}>编辑</Text>
            </Pressable>
          ) : null}

          {topic.node ? (
            <Pressable
              onPress={() =>
                router.push({
                  pathname: '/node/[name]',
                  params: { name: topic.node!.name },
                })
              }
              style={[styles.nodePill, { backgroundColor: colors.surface2 }]}
            >
              <Text style={[typography.nodePill, { color: colors.textPrimary }]}>
                {topic.node.title || topic.node.name}
              </Text>
            </Pressable>
          ) : null}
        </View>

        <SelectableTopicTitle
          text={topic.title}
          onLayout={onTitleLayout}
          style={[typography.largeTitle, styles.title, { color: colors.textPrimary }]}
        />

        {hasBody ? (
          <RichContent
            content={topic.content}
            contentRendered={topic.contentRendered}
            topicId={topic.id}
            floor={0}
            commentsPerPage={topic.commentsPerPage}
          />
        ) : null}

        {isTopicPreview &&
          (isTopicPaused ? (
            <Text style={[typography.metadata, { color: colors.textSecondary }]}>
              网络恢复后将加载完整主题
            </Text>
          ) : (
            <ActivityIndicator color={colors.textSecondary} accessibilityLabel="正在加载主题" />
          ))}

        {topic.supplements && topic.supplements.length > 0 ? (
          <View style={styles.supplementsWrap}>
            {topic.supplements.map((sup, idx) => (
              <View
                key={sup.id ?? idx}
                style={[
                  styles.supplementBox,
                  {
                    backgroundColor: colors.surface2,
                  },
                ]}
              >
                <View
                  pointerEvents="none"
                  style={[styles.supplementAccent, { backgroundColor: colors.brand }]}
                />
                <Text style={[typography.metadata, { color: colors.textSecondary }]}>
                  附言 {idx + 1} • {formatRelativeTime(sup.created)}
                </Text>
                <RichContent
                  content={sup.content}
                  contentRendered={sup.content_rendered}
                  topicId={topic.id}
                  floor={0}
                  commentsPerPage={topic.commentsPerPage}
                />
              </View>
            ))}
          </View>
        ) : null}
        <UserSignature signature={topic.signatureHtml ?? topic.signature} />
        {reactions}
      </View>
      <View
        style={
          isCard
            ? styles.cardRepliesSection
            : [
                styles.classicRepliesSection,
                { backgroundColor: colors.card, borderBottomColor: colors.divider },
              ]
        }
      >
        <View
          style={[
            styles.repliesRow,
            !isCard && [styles.repliesDivider, { borderTopColor: colors.divider }],
          ]}
        >
          <View style={styles.repliesHeading}>
            <Text style={[typography.sectionHeader, { color: colors.textSecondary }]}>
              全部回复 ({topic.replies})
            </Text>
            {treePrefetchProgress ? (
              <View
                style={styles.replyTreeProgress}
                accessibilityRole="progressbar"
                accessibilityLabel="正在整理已加载范围的回复树"
                accessibilityValue={{
                  min: 0,
                  max: treePrefetchProgress.targetPages,
                  now: treePrefetchProgress.loadedPages,
                }}
              >
                <ActivityIndicator size="small" color={colors.textTertiary} />
                <Text style={[styles.replyTreeProgressText, { color: colors.textTertiary }]}>
                  加载并整理 · {treePrefetchProgress.loadedPages}/{treePrefetchProgress.targetPages}{' '}
                  页
                </Text>
              </View>
            ) : treePrefetchError ? (
              <View style={styles.replyTreeProgress}>
                <Text style={[styles.replyTreeProgressText, { color: colors.textSecondary }]}>
                  {getLoadErrorKind(treePrefetchError) === 'rate-limited'
                    ? '请求过于频繁，请稍后再试'
                    : getLoadErrorKind(treePrefetchError) === 'challenge'
                      ? '需要完成安全验证'
                      : '整理暂停'}
                </Text>
                {getLoadErrorKind(treePrefetchError) === 'challenge' ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => openChallengeVerificationPage(`/post-${topic.id}-1`)}
                  >
                    <Text style={[styles.replyTreeProgressText, { color: colors.brand }]}>
                      去验证
                    </Text>
                  </Pressable>
                ) : null}
                <Pressable accessibilityRole="button" onPress={onRetryTreePrefetch}>
                  <Text style={[styles.replyTreeProgressText, { color: colors.brand }]}>重试</Text>
                </Pressable>
              </View>
            ) : null}
          </View>
          <View style={styles.replyControls}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={reverseReplies ? '当前倒序，切换为正序' : '当前正序，切换为倒序'}
              accessibilityState={{ selected: reverseReplies }}
              onPress={() => {
                void Haptics.selectionAsync();
                onToggleReverseReplies();
              }}
              hitSlop={4}
              style={({ pressed }) => [
                styles.replySortButton,
                {
                  backgroundColor: colors.surface2,
                  borderColor: colors.divider,
                  opacity: pressed ? 0.65 : 1,
                },
              ]}
            >
              <Ionicons
                name={reverseReplies ? 'arrow-down' : 'arrow-up'}
                size={15}
                color={colors.brand}
              />
              <Text
                style={[styles.replySortLabel, { color: colors.brand }]}
                maxFontSizeMultiplier={1.2}
              >
                {reverseReplies ? '倒序' : '正序'}
              </Text>
            </Pressable>
            <NativeSegmentedControl
              accessibilityLabel="回复样式"
              useNative={false}
              value={replyDisplayMode}
              onChange={onSelectReplyMode}
              options={REPLY_MODE_OPTIONS}
              style={styles.replyModeNative}
            />
          </View>
        </View>
      </View>
    </View>
  );
}
