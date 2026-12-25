import * as Haptics from 'expo-haptics';
import { useFocusEffect } from 'expo-router';
import React, { useCallback } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { fetchMemberProfileDetail } from '@/api/account';
import { web } from '@/api/web';
import {
  formatMemberTrustSummary,
  getCachedMemberMeta,
  useCachedMemberMeta,
} from '@/store/memberMetaCache';
import { createMemberBadgeQueue } from '@/utils/memberBadgeQueue';
import { getUserTagColorPreset, useUserTag } from '@/store/userTagsStore';
import { useAppTheme } from '@/theme/ThemeProvider';

const refreshBadge = createMemberBadgeQueue(async (username, uid) => {
  const memberId = uid || getCachedMemberMeta(username)?.uid;
  if (memberId && memberId > 0) {
    await fetchMemberProfileDetail(memberId, { summaryOnly: true });
  } else {
    await web.members.get(username);
  }
});

export interface UserMetaBadgesProps {
  username?: string | null;
  uid?: number;
  /** 非当前板块、预览用的虚拟用户无需请求资料。 */
  fetchEnabled?: boolean;
  /** 是否展示等级和注册天数。 */
  showTrustMeta?: boolean;
  onPressTag?: () => void;
}

/**
 * 在用户昵称旁静默渲染：
 * 1. 先展示已有等级与注册天数，每次挂载、切换用户或重新进入页面时主动更新；
 * 2. 本地自定义用户备注标签（如 `靠谱卖家` / `谨慎交易` 彩色胶囊）。
 */
export function UserMetaBadges({
  username,
  uid,
  fetchEnabled = true,
  showTrustMeta = true,
  onPressTag,
}: UserMetaBadgesProps) {
  const { colors } = useAppTheme();
  const cachedMeta = useCachedMemberMeta(username);
  const userTag = useUserTag(username);
  useFocusEffect(
    useCallback(() => {
      if (!showTrustMeta || !fetchEnabled || !username?.trim()) return;
      return refreshBadge(username, uid);
    }, [fetchEnabled, showTrustMeta, uid, username]),
  );

  const trustSummary = showTrustMeta ? formatMemberTrustSummary(cachedMeta) : null;
  if (!trustSummary && !userTag) {
    return null;
  }

  const tagPreset = userTag ? getUserTagColorPreset(userTag.color) : null;
  const tagAccent = tagPreset ? (colors.isDark ? tagPreset.darkHex : tagPreset.hex) : colors.brand;

  return (
    <View style={styles.row}>
      {trustSummary ? (
        <View
          style={[
            styles.trustPill,
            {
              backgroundColor: colors.isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.045)',
            },
          ]}
        >
          <Text
            style={[styles.trustText, { color: colors.textSecondary }]}
            numberOfLines={1}
            maxFontSizeMultiplier={1.2}
          >
            {trustSummary}
          </Text>
        </View>
      ) : null}

      {userTag ? (
        <Pressable
          disabled={!onPressTag}
          hitSlop={4}
          onPress={() => {
            if (onPressTag) {
              void Haptics.selectionAsync();
              onPressTag();
            }
          }}
          style={({ pressed }) => [
            styles.tagPill,
            {
              backgroundColor: `${tagAccent}1E`,
              borderColor: `${tagAccent}4D`,
              opacity: pressed && onPressTag ? 0.68 : 1,
            },
          ]}
        >
          <Text
            style={[styles.tagText, { color: tagAccent }]}
            numberOfLines={1}
            maxFontSizeMultiplier={1.2}
          >
            {userTag.label}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 4,
  },
  trustPill: {
    paddingHorizontal: 5,
    paddingVertical: 1.5,
    borderRadius: 5,
    borderCurve: 'continuous',
  },
  trustText: {
    fontSize: 10.5,
    fontWeight: '600',
    lineHeight: 13,
  },
  tagPill: {
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 5,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
  },
  tagText: {
    fontSize: 10.5,
    fontWeight: '700',
    lineHeight: 13,
  },
});
