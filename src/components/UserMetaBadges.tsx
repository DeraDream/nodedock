import * as Haptics from 'expo-haptics';
import { useFocusEffect } from 'expo-router';
import React, { createContext, useCallback, useContext } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { fetchMemberProfileDetail } from '@/api/account';
import { web } from '@/api/web';
import { formatJoinDays, getCachedMemberMeta, useCachedMemberMeta } from '@/store/memberMetaCache';
import { createMemberBadgeQueue } from '@/utils/memberBadgeQueue';
import { getUserTagColorPreset, useUserTag } from '@/store/userTagsStore';
import { memberLevelColors } from '@/theme/memberLevel';
import { useAppTheme } from '@/theme/ThemeProvider';
import { useDevicePrefs } from '@/store/devicePrefs';
import { displayLevel } from '@/utils/levelProgress';

export const MemberBadgeRefreshContext = createContext<string | undefined>(undefined);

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
 * 1. 先展示已有等级与注册天数，再按需更新（短时间内避免重复查询）；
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
  const refreshScope = useContext(MemberBadgeRefreshContext);
  useFocusEffect(
    useCallback(() => {
      if (!showTrustMeta || !fetchEnabled || !username?.trim()) return;
      return refreshBadge(username, uid, refreshScope);
    }, [fetchEnabled, refreshScope, showTrustMeta, uid, username]),
  );

  const { extendedLevels } = useDevicePrefs();
  const rank = showTrustMeta
    ? displayLevel(cachedMeta?.rank, cachedMeta?.coin, extendedLevels)
    : undefined;
  const days = showTrustMeta ? formatJoinDays(cachedMeta?.created) : null;
  if (rank === undefined && !days && !userTag) return null;

  const level = memberLevelColors(rank, colors.isDark);
  const tagPreset = userTag ? getUserTagColorPreset(userTag.color) : null;
  const tagAccent = tagPreset ? (colors.isDark ? tagPreset.darkHex : tagPreset.hex) : colors.brand;

  return (
    <View style={styles.row}>
      {rank !== undefined || days ? (
        <View
          accessible
          accessibilityLabel={[rank !== undefined && `等级 ${rank}`, days && `注册 ${days}`]
            .filter(Boolean)
            .join('，')}
          style={[styles.trustPill, { backgroundColor: level?.backgroundColor ?? colors.surface2 }]}
        >
          {rank !== undefined ? (
            <View style={[styles.rank, level?.badge]}>
              <Text
                style={[
                  styles.trustText,
                  styles.rankText,
                  { color: level ? '#FFFFFF' : colors.textSecondary },
                ]}
                maxFontSizeMultiplier={1.2}
                numberOfLines={1}
              >
                Lv.{rank}
                {rank >= 7 ? ' 续算' : ''}
              </Text>
            </View>
          ) : null}
          {days ? (
            <Text
              style={[
                styles.trustText,
                styles.days,
                { color: level?.color ?? colors.textSecondary },
              ]}
              maxFontSizeMultiplier={1.2}
              numberOfLines={1}
            >
              {days}
            </Text>
          ) : null}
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
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 99,
    overflow: 'hidden',
  },
  rank: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 99,
    overflow: 'hidden',
  },
  trustText: {
    fontSize: 10.5,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    lineHeight: 14,
    includeFontPadding: false,
  },
  rankText: {
    fontWeight: '800',
  },
  days: {
    paddingHorizontal: 6,
    paddingVertical: 2,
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
