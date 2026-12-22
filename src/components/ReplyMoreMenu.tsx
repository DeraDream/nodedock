import Ionicons from '@react-native-vector-icons/ionicons';
import * as Haptics from 'expo-haptics';
import React from 'react';
import { Pressable, StyleSheet } from 'react-native';

import type { Reply } from '@/api';
import { useAppTheme } from '@/theme/ThemeProvider';

export interface ReplyMoreMenuProps {
  reply: Reply;
  floor: number;
  canEdit?: boolean;
  isSelf?: boolean;
  isThanked?: boolean;
  isUpvoted?: boolean;
  isChickenLegged?: boolean;
  onMore?: (reply: Reply) => void;
  onReplyToUser?: (username: string, floor?: number) => void;
  onThankReply?: (reply: Reply) => void;
  onCopyReply?: (reply: Reply) => void;
  onEditReply?: (reply: Reply, floor: number) => void;
  onReportReply?: (reply: Reply, reason: string) => void;
  onBlockAuthor?: (reply: Reply) => void;
}

export function ReplyMoreMenu({ reply, onMore }: ReplyMoreMenuProps) {
  const { colors } = useAppTheme();

  if (!onMore) return null;

  return (
    <Pressable
      hitSlop={10}
      accessibilityLabel="更多操作"
      onPress={() => {
        void Haptics.selectionAsync();
        onMore(reply);
      }}
      style={({ pressed }) => [styles.trigger, pressed ? { opacity: 0.65 } : null]}
    >
      <Ionicons name="ellipsis-horizontal" size={15} color={colors.iconInactive} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  trigger: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 2,
    paddingHorizontal: 2,
  },
});
