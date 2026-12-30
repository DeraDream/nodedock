import Ionicons from '@react-native-vector-icons/ionicons';
import { useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { router, Stack, useIsFocused } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useCallback, useEffect } from 'react';
import { Platform, Pressable } from 'react-native';
import { useSharedValue } from 'react-native-reanimated';

import { useCurrentMember } from '@/api';
import { EmptyState } from '@/components/EmptyState';
import { MemberProfileSplit } from '@/components/member-profile/MemberProfileSplit';
import { ProfileNavTitle } from '@/components/member-profile/ProfileNavTitle';
import { SafeScreen } from '@/components/SafeScreen';
import { USER_LISTS_SNAPSHOT_KEY_BUILDERS } from '@/components/UserListsSnapshotSync';
import { useDuoSplitLayout } from '@/hooks/useDuo';
import { useIosHeaderInset } from '@/hooks/useIosHeaderInset';
import { useAuth } from '@/store/AuthProvider';
import { useAppTheme } from '@/theme/ThemeProvider';
import { matchMemberForUsername } from '@/utils/memberProfilePolicy';
import {
  PROFILE_COVER_PRESETS,
  useProfileCoverPreference,
  type ProfileCoverPreference,
} from '@/utils/profileCoverTheme';
import { hydrateUserListsSnapshotIfNeeded } from '@/utils/userListsSnapshotCache';

/** 当前登录账号的个人主页（从「我的」顶部账号卡片 / 侧边栏「个人资料」进入） */
export default function MyProfileScreen() {
  const { isAuthenticated, accountKey, hasWebSession, webSession } = useAuth();
  const { colors } = useAppTheme();
  const queryClient = useQueryClient();
  const isFocused = useIsFocused();
  const { isSplitMode } = useDuoSplitLayout();
  const collapseProgress = useSharedValue(0);
  const { preference: coverPreference, setPreference: setCoverPreference } =
    useProfileCoverPreference(accountKey);

  const activeUsername = webSession?.username;
  const { data: rawMember, isLoading, refetch } = useCurrentMember({ includeProfileDetail: true });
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

  const handleSelectCoverColor = useCallback(
    (next: ProfileCoverPreference) => {
      void Haptics.selectionAsync();
      setCoverPreference(next);
    },
    [setCoverPreference],
  );

  const useImmersiveIosCover = Platform.OS === 'ios' && !isSplitMode;
  const iosHeaderInset = useIosHeaderInset(useImmersiveIosCover);
  const navTitleText = resolvedUsername || '个人主页';
  const renderNavTitle = useCallback(
    () => <ProfileNavTitle title={navTitleText} progress={collapseProgress} />,
    [collapseProgress, navTitleText],
  );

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
      {isFocused && useImmersiveIosCover ? <StatusBar style="light" /> : null}
      <Stack.Screen
        options={{
          title: navTitleText,
          ...(Platform.OS !== 'ios'
            ? {
                headerRight: () => (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="账号管理"
                    onPress={() => router.push('/account-management')}
                    hitSlop={8}
                  >
                    <Ionicons name="settings-outline" size={22} color={colors.textPrimary} />
                  </Pressable>
                ),
              }
            : {}),
          ...(useImmersiveIosCover
            ? {
                headerTransparent: true,
                headerStyle: { backgroundColor: 'transparent' },
                headerShadowVisible: false,
                headerTintColor: '#FFFFFF',
                headerTitle: renderNavTitle,
                scrollEdgeEffects: { top: 'hidden' },
              }
            : {}),
        }}
      />
      {Platform.OS === 'ios' ? (
        <Stack.Toolbar placement="right">
          <Stack.Toolbar.Menu icon="paintpalette" accessibilityLabel="封面配色">
            {PROFILE_COVER_PRESETS.map((preset) => (
              <Stack.Toolbar.MenuAction
                key={preset.key}
                isOn={coverPreference === preset.key}
                onPress={() => handleSelectCoverColor(preset.key)}
              >
                {preset.label}
              </Stack.Toolbar.MenuAction>
            ))}
            <Stack.Toolbar.MenuAction
              icon="sparkles"
              isOn={coverPreference === 'auto'}
              onPress={() => handleSelectCoverColor('auto')}
            >
              按账号自动配色
            </Stack.Toolbar.MenuAction>
          </Stack.Toolbar.Menu>
          <Stack.Toolbar.Button
            icon="gearshape"
            accessibilityLabel="账号管理"
            onPress={() => router.push('/account-management')}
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
        topHeaderInset={iosHeaderInset}
        collapseProgressShared={useImmersiveIosCover ? collapseProgress : undefined}
      />
    </SafeScreen>
  );
}
