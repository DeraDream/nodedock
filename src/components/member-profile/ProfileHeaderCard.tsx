import Ionicons from '@react-native-vector-icons/ionicons';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import React from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';

import type { BalanceInfo, Member } from '@/api';
import { AvatarImage } from '@/components/AvatarImage';
import { AccountShortcuts } from '@/components/member-profile/AccountShortcuts';
import { ProBadge } from '@/components/ProBadge';
import { typography, type AppColors } from '@/theme/tokens';
import { formatDate } from '@/utils/format';

import { styles } from './styles';

export interface ProfileHeaderCardProps {
  colors: AppColors;
  member?: Member;
  username?: string;
  isLoadingMember: boolean;
  isOwnProfile: boolean;
  isSelf: boolean;
  myBalance?: BalanceInfo | null;
  targetUsername: string;
  isFollowing: boolean;
  isBlocked: boolean;
  isTogglingFollow: boolean;
  onToggleFollow: () => void;
  onMemberMore: () => void;
}

export function ProfileHeaderCard({
  colors,
  member,
  username,
  isLoadingMember,
  isOwnProfile,
  isSelf,
  myBalance,
  targetUsername,
  isFollowing,
  isBlocked,
  isTogglingFollow,
  onToggleFollow,
  onMemberMore,
}: ProfileHeaderCardProps) {
  const rank = myBalance ? (myBalance.rank ?? myBalance.silver ?? 0) : 0;

  return (
    <View
      style={[
        styles.profileCard,
        { backgroundColor: colors.card, borderBottomColor: colors.divider },
      ]}
    >
      <View style={styles.identityRow}>
        {isSelf ? (
          <Pressable
            onPress={() => {
              void Haptics.selectionAsync();
              router.push('/profile-edit');
            }}
            accessibilityRole="button"
            accessibilityLabel="编辑资料与更换头像"
            style={({ pressed }) => ({ opacity: pressed ? 0.75 : 1 })}
          >
            <AvatarImage
              uri={member?.avatar}
              style={[
                styles.avatar,
                { backgroundColor: colors.surface2, borderColor: colors.divider },
              ]}
              iconSize={28}
              transition={150}
            />
          </Pressable>
        ) : (
          <AvatarImage
            uri={member?.avatar}
            style={[
              styles.avatar,
              { backgroundColor: colors.surface2, borderColor: colors.divider },
            ]}
            iconSize={28}
            transition={150}
          />
        )}

        <View style={styles.profileInfo}>
          <View style={styles.topRow}>
            <View style={styles.nameRow}>
              <Text
                style={[styles.usernameText, { color: colors.textPrimary }]}
                numberOfLines={1}
                ellipsizeMode="tail"
              >
                {member?.username ?? username ?? (isLoadingMember ? '加载中...' : 'NodeSeek 用户')}
              </Text>
              {member?.isPro ? <ProBadge /> : null}
              {isSelf && rank > 0 ? (
                <View style={[styles.levelPill, { backgroundColor: `${colors.brand}18` }]}>
                  <Text
                    style={[styles.levelPillText, { color: colors.brand }]}
                    allowFontScaling={false}
                  >
                    Lv.{rank}
                  </Text>
                </View>
              ) : null}
            </View>

            {!isOwnProfile && targetUsername ? (
              <View style={styles.headerActions}>
                <Pressable
                  disabled={isTogglingFollow}
                  onPress={onToggleFollow}
                  style={({ pressed }) => [
                    styles.followBtn,
                    isFollowing
                      ? {
                          backgroundColor: colors.surface2,
                          borderColor: colors.divider,
                        }
                      : {
                          backgroundColor: colors.brand,
                          borderColor: colors.brand,
                        },
                    { opacity: pressed || isTogglingFollow ? 0.72 : 1 },
                  ]}
                >
                  {isTogglingFollow ? (
                    <ActivityIndicator
                      size="small"
                      color={isFollowing ? colors.textSecondary : '#FFFFFF'}
                    />
                  ) : (
                    <Text
                      style={[
                        typography.metadata,
                        {
                          color: isFollowing ? colors.textSecondary : '#FFFFFF',
                          fontWeight: '600',
                        },
                      ]}
                      maxFontSizeMultiplier={1.35}
                    >
                      {isFollowing ? '已关注' : '+ 关注'}
                    </Text>
                  )}
                </Pressable>

                {member?.id ? (
                  <Pressable
                    hitSlop={8}
                    accessibilityLabel="发私信"
                    onPress={() => {
                      void Haptics.selectionAsync();
                      router.push({
                        pathname: '/message/[uid]',
                        params: { uid: String(member.id), name: targetUsername },
                      });
                    }}
                    style={({ pressed }) => [
                      styles.moreBtn,
                      {
                        backgroundColor: colors.surface2,
                        borderColor: colors.divider,
                        opacity: pressed ? 0.7 : 1,
                      },
                    ]}
                  >
                    <Ionicons
                      name="chatbubble-ellipses-outline"
                      size={16}
                      color={colors.textPrimary}
                    />
                  </Pressable>
                ) : null}

                <Pressable
                  hitSlop={8}
                  accessibilityLabel="更多操作"
                  onPress={onMemberMore}
                  style={({ pressed }) => [
                    styles.moreBtn,
                    {
                      backgroundColor: isBlocked ? `${colors.alert}18` : colors.surface2,
                      borderColor: isBlocked ? colors.alert : colors.divider,
                      opacity: pressed ? 0.72 : 1,
                    },
                  ]}
                >
                  <Ionicons
                    name={isBlocked ? 'ban' : 'ellipsis-horizontal'}
                    size={15}
                    color={isBlocked ? colors.alert : colors.textSecondary}
                  />
                </Pressable>
              </View>
            ) : null}
          </View>

          {member?.tagline || member?.bio ? (
            <Text style={[styles.bioText, { color: colors.textSecondary }]} numberOfLines={2}>
              {member.tagline || member.bio}
            </Text>
          ) : null}

          <View style={styles.metaRow}>
            {member?.id ? (
              <Text
                style={[typography.metadata, { color: colors.textTertiary }]}
                maxFontSizeMultiplier={1.35}
              >
                第 {member.id} 号会员
              </Text>
            ) : null}
            {member?.created ? (
              <Text
                style={[typography.metadata, { color: colors.textTertiary }]}
                maxFontSizeMultiplier={1.35}
              >
                {member?.id ? '· ' : ''}加入于 {formatDate(member.created)}
              </Text>
            ) : null}
          </View>
        </View>
      </View>

      {isSelf ? <AccountShortcuts colors={colors} balance={myBalance} /> : null}
    </View>
  );
}
