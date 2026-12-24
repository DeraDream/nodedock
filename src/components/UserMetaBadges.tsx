import * as Haptics from 'expo-haptics';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { formatMemberTrustSummary, useCachedMemberMeta } from '@/store/memberMetaCache';
import { getUserTagColorPreset, useUserTag } from '@/store/userTagsStore';
import { useAppTheme } from '@/theme/ThemeProvider';

export interface UserMetaBadgesProps {
  username?: string | null;
  /** 是否同时展示被动缓存命中的 `Lv.X · XXX天`（默认展示；首页紧凑卡片列表可按需开启或关闭） */
  showTrustMeta?: boolean;
  onPressTag?: () => void;
}

/**
 * 在用户昵称旁静默渲染：
 * 1. 已缓存命中的用户等级与注册天数（`Lv.X · XXX天`，零额外网络请求）；
 * 2. 本地自定义用户备注标签（如 `靠谱卖家` / `谨慎交易` 彩色胶囊）。
 */
export function UserMetaBadges({
  username,
  showTrustMeta = true,
  onPressTag,
}: UserMetaBadgesProps) {
  const { colors } = useAppTheme();
  const cachedMeta = useCachedMemberMeta(username);
  const userTag = useUserTag(username);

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
