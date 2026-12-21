import { Stack, useIsFocused, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useCallback } from 'react';
import { Platform } from 'react-native';
import { useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useMemberProfile } from '@/api';
import { MemberProfileSplit } from '@/components/member-profile/MemberProfileSplit';
import { ProfileNavTitle } from '@/components/member-profile/ProfileNavTitle';
import { SafeScreen } from '@/components/SafeScreen';
import { useDuoSplitLayout } from '@/hooks/useDuo';

const IOS_NAV_BAR_HEIGHT = 44;

export default function MemberDetailScreen() {
  const { username } = useLocalSearchParams<{ username: string }>();
  const memberUsername = username ?? '';
  const insets = useSafeAreaInsets();
  const isFocused = useIsFocused();
  const { isSplitMode } = useDuoSplitLayout();
  const collapseProgress = useSharedValue(0);

  const {
    data: member,
    isLoading: isLoadingMember,
    refetch: refetchMember,
  } = useMemberProfile(memberUsername);

  const useImmersiveIosCover = Platform.OS === 'ios' && !isSplitMode;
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
      <MemberProfileSplit
        owner={`member:${memberUsername}`}
        username={memberUsername}
        member={member}
        isLoadingMember={isLoadingMember}
        onRefreshMember={() => refetchMember()}
        topHeaderInset={useImmersiveIosCover ? insets.top + IOS_NAV_BAR_HEIGHT : 0}
        collapseProgressShared={useImmersiveIosCover ? collapseProgress : undefined}
      />
    </SafeScreen>
  );
}
