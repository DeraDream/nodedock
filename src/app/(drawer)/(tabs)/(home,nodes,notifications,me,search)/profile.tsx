import { useQueryClient } from '@tanstack/react-query';
import { router, Stack } from 'expo-router';
import React, { useEffect } from 'react';
import { Platform } from 'react-native';

import { useCurrentMember } from '@/api';
import { EmptyState } from '@/components/EmptyState';
import { MemberProfileSplit } from '@/components/member-profile/MemberProfileSplit';
import { SafeScreen } from '@/components/SafeScreen';
import { USER_LISTS_SNAPSHOT_KEY_BUILDERS } from '@/components/UserListsSnapshotSync';
import { useAuth } from '@/store/AuthProvider';
import { matchMemberForUsername } from '@/utils/memberProfilePolicy';
import { hydrateUserListsSnapshotIfNeeded } from '@/utils/userListsSnapshotCache';

/** 当前登录账号的个人主页（从「我的」顶部账号卡片 / 侧边栏「个人资料」进入） */
export default function MyProfileScreen() {
  const { isAuthenticated, accountKey, hasWebSession, webSession } = useAuth();
  const queryClient = useQueryClient();
  const activeUsername = webSession?.username;
  const { data: rawMember, isLoading, refetch } = useCurrentMember();
  const member = matchMemberForUsername(rawMember, activeUsername);
  const resolvedUsername = member?.username ?? activeUsername;

  useEffect(() => {
    if (!isAuthenticated || accountKey === 'guest') return;
    hydrateUserListsSnapshotIfNeeded(
      queryClient,
      { accountKey, username: resolvedUsername, hasWebSession },
      USER_LISTS_SNAPSHOT_KEY_BUILDERS,
    );
  }, [accountKey, hasWebSession, isAuthenticated, queryClient, resolvedUsername]);

  if (!isAuthenticated) {
    return (
      <SafeScreen>
        <Stack.Screen options={{ title: '个人主页' }} />
        <EmptyState
          icon="person-circle-outline"
          title="尚未登录 NodeSeek"
          description="登录后即可查看个人资料、发布的主题、收藏和历史回复。"
          actionLabel="登录 NodeSeek"
          onAction={() => router.push('/web-signin')}
        />
      </SafeScreen>
    );
  }

  return (
    <SafeScreen>
      <Stack.Screen options={{ title: resolvedUsername || '个人主页' }} />
      {Platform.OS === 'ios' ? (
        <Stack.Toolbar placement="right">
          <Stack.Toolbar.Button
            icon="square.and.pencil"
            accessibilityLabel="编辑资料"
            onPress={() => router.push('/profile-edit')}
          />
        </Stack.Toolbar>
      ) : null}
      <MemberProfileSplit
        owner="profile"
        username={resolvedUsername}
        member={member}
        isLoadingMember={isLoading && !member}
        onRefreshMember={() => refetch()}
        isSelf
      />
    </SafeScreen>
  );
}
