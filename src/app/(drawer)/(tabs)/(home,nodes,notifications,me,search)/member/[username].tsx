import { Stack, useIsFocused, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useCallback } from 'react';
import { Platform } from 'react-native';
import { useSharedValue } from 'react-native-reanimated';

import { useMemberProfile } from '@/api';
import { openMemberQuickCard } from '@/components/MemberQuickCardModal';
import { MemberProfileSplit } from '@/components/member-profile/MemberProfileSplit';
import { ProfileNavTitle } from '@/components/member-profile/ProfileNavTitle';
import { SafeScreen } from '@/components/SafeScreen';
import { useDuoSplitLayout } from '@/hooks/useDuo';
import { useIosHeaderInset } from '@/hooks/useIosHeaderInset';

export default function MemberDetailScreen() {
  const { username, uid } = useLocalSearchParams<{ username: string; uid?: string }>();
  const memberUsername = username ?? '';
  const parsedUid = Number(uid);
  const memberUid = Number.isSafeInteger(parsedUid) && parsedUid > 0 ? parsedUid : undefined;
  const isFocused = useIsFocused();
  const { isSplitMode } = useDuoSplitLayout();
  const collapseProgress = useSharedValue(0);

  const {
    data: member,
    isLoading: isLoadingMember,
    refetch: refetchMember,
  } = useMemberProfile(memberUsername, memberUid);

  const useImmersiveIosCover = Platform.OS === 'ios' && !isSplitMode;
  const iosHeaderInset = useIosHeaderInset(useImmersiveIosCover);
  const navTitleText = member?.username || memberUsername || '用户主页';
  const renderNavTitle = useCallback(
    () => <ProfileNavTitle title={navTitleText} progress={collapseProgress} />,
    [collapseProgress, navTitleText],
  );

  return (
    <SafeScreen>
      {isFocused && useImmersiveIosCover ? <StatusBar style="light" /> : null}
      <Stack.Screen
        options={{
          title: navTitleText,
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
      {Platform.OS === 'ios' && (member?.username || memberUsername) ? (
        <Stack.Toolbar placement="right">
          <Stack.Toolbar.Button
            icon="tag"
            accessibilityLabel="设置用户备注标签"
            onPress={() =>
              openMemberQuickCard({
                username: member?.username || memberUsername,
                uid: member?.id,
                avatar: member?.avatar,
                badges: member?.badges,
                isPro: member?.isPro,
                focusTagEditor: true,
              })
            }
          />
        </Stack.Toolbar>
      ) : null}
      <MemberProfileSplit
        owner={`member:${memberUsername}`}
        username={memberUsername}
        member={member}
        isLoadingMember={isLoadingMember}
        onRefreshMember={() => refetchMember()}
        topHeaderInset={iosHeaderInset}
        collapseProgressShared={useImmersiveIosCover ? collapseProgress : undefined}
      />
    </SafeScreen>
  );
}
