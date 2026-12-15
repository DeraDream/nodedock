import { router, Stack } from 'expo-router';
import React from 'react';
import { Platform } from 'react-native';

import { useCurrentMember } from '@/api';
import { EmptyState } from '@/components/EmptyState';
import { MemberProfileSplit } from '@/components/member-profile/MemberProfileSplit';
import { SafeScreen } from '@/components/SafeScreen';
import { useAuth } from '@/store/AuthProvider';

/** 当前登录账号的个人主页（从「我的」顶部账号卡片 / 侧边栏「个人资料」进入） */
export default function MyProfileScreen() {
  const { isAuthenticated } = useAuth();
  const { data: member, isLoading, refetch } = useCurrentMember();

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
      <Stack.Screen options={{ title: member?.username || '个人主页' }} />
      {Platform.OS === 'ios' ? (
        <Stack.Toolbar placement="right">
          <Stack.Toolbar.Button
            icon="square.and.pencil"
            onPress={() => router.push('/profile-edit')}
          >
            编辑资料
          </Stack.Toolbar.Button>
        </Stack.Toolbar>
      ) : null}
      <MemberProfileSplit
        owner="profile"
        username={member?.username}
        member={member}
        isLoadingMember={isLoading}
        onRefreshMember={() => refetch()}
        isSelf
      />
    </SafeScreen>
  );
}
