import { Stack, useLocalSearchParams } from 'expo-router';
import React from 'react';

import { useMemberProfile } from '@/api';
import { MemberProfileSplit } from '@/components/member-profile/MemberProfileSplit';
import { SafeScreen } from '@/components/SafeScreen';

export default function MemberDetailScreen() {
  const { username } = useLocalSearchParams<{ username: string }>();
  const memberUsername = username ?? '';

  const {
    data: member,
    isLoading: isLoadingMember,
    refetch: refetchMember,
  } = useMemberProfile(memberUsername);

  return (
    <SafeScreen>
      <Stack.Screen options={{ title: member?.username || memberUsername || '用户主页' }} />
      <MemberProfileSplit
        owner={`member:${memberUsername}`}
        username={memberUsername}
        member={member}
        isLoadingMember={isLoadingMember}
        onRefreshMember={() => refetchMember()}
      />
    </SafeScreen>
  );
}
