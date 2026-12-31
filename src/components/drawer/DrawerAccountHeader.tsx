import Ionicons from '@react-native-vector-icons/ionicons';
import * as Haptics from 'expo-haptics';
import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { AvatarImage } from '@/components/AvatarImage';
import { memberLevelColors } from '@/theme/memberLevel';
import type { AppColors } from '@/theme/tokens';

import { styles } from './styles';

export interface DrawerAccountHeaderProps {
  colors: AppColors;
  isAuthenticated: boolean;
  webSessionExpired?: boolean;
  displayUsername: string;
  displayAvatar?: string;
  displayUid?: number;
  displayBio?: string;
  displayRank?: number;
  displayCoin?: number;
  displayStardust?: number;
  isCheckedIn: boolean;
  isCheckinBusy: boolean;
  onOpenProfileOrSignin: () => void;
  onOpenAccountSheet: () => void;
  onCheckin: () => void;
  onGuestSignin: () => void;
}

export function DrawerAccountHeader({
  colors,
  isAuthenticated,
  webSessionExpired = false,
  displayUsername,
  displayAvatar,
  displayUid,
  displayBio,
  displayRank,
  displayCoin,
  displayStardust,
  isCheckedIn,
  isCheckinBusy,
  onOpenProfileOrSignin,
  onOpenAccountSheet,
  onCheckin,
  onGuestSignin,
}: DrawerAccountHeaderProps) {
  const level = memberLevelColors(displayRank, colors.isDark);
  return (
    <View style={styles.accountHeader}>
      <View style={styles.headerTopRow}>
        <Pressable
          hitSlop={8}
          onPress={onOpenProfileOrSignin}
          style={({ pressed }) => [pressed && { opacity: 0.72 }]}
        >
          {isAuthenticated ? (
            <AvatarImage
              uri={displayAvatar}
              style={[styles.avatar, { backgroundColor: colors.surface2 }]}
              iconSize={20}
              transition={150}
            />
          ) : (
            <View
              style={[
                styles.avatar,
                styles.guestAvatar,
                { backgroundColor: colors.surface2, borderColor: colors.divider },
              ]}
            >
              <Ionicons name="person-outline" size={20} color={colors.textSecondary} />
            </View>
          )}
        </Pressable>

        <Pressable
          hitSlop={10}
          onPress={() => {
            void Haptics.selectionAsync();
            onOpenAccountSheet();
          }}
          accessibilityRole="button"
          accessibilityLabel="账号管理"
          style={({ pressed }) => [pressed && { opacity: 0.65 }]}
        >
          <Ionicons
            name="ellipsis-horizontal-circle-outline"
            size={24}
            color={colors.textPrimary}
          />
        </Pressable>
      </View>

      {/* Screen Name + Lv.X + Check-in Pill + Bio */}
      <View style={styles.identityBlock}>
        <View style={styles.screenNameRow}>
          <Pressable
            hitSlop={4}
            onPress={onOpenProfileOrSignin}
            style={({ pressed }) => [styles.nameAndLevelTap, pressed && { opacity: 0.72 }]}
          >
            <Text
              style={[styles.screenName, { color: colors.textPrimary }]}
              numberOfLines={1}
              allowFontScaling={false}
            >
              {displayUsername}
            </Text>
            {isAuthenticated && displayRank !== undefined ? (
              <View
                style={[
                  styles.levelBadge,
                  level?.badge ?? { backgroundColor: `${colors.brand}18` },
                ]}
              >
                <Text
                  style={[styles.levelBadgeText, { color: level ? '#FFFFFF' : colors.brand }]}
                  allowFontScaling={false}
                >
                  Lv.{displayRank}
                  {displayRank >= 7 ? ' 续算' : ''}
                </Text>
              </View>
            ) : null}
          </Pressable>

          {isAuthenticated ? (
            <Pressable
              hitSlop={8}
              disabled={isCheckinBusy}
              onPress={onCheckin}
              accessibilityRole="button"
              accessibilityLabel={isCheckedIn ? '今日已签到' : '每日签到'}
              style={({ pressed }) => [
                styles.inlineCheckinBadge,
                isCheckedIn
                  ? {
                      backgroundColor: `${colors.success}18`,
                      borderColor: `${colors.success}40`,
                      borderWidth: StyleSheet.hairlineWidth,
                    }
                  : {
                      backgroundColor: colors.textPrimary,
                    },
                pressed && { opacity: 0.74 },
              ]}
            >
              {isCheckinBusy ? (
                <ActivityIndicator
                  size="small"
                  color={isCheckedIn ? colors.success : colors.card}
                  style={styles.checkinSpinner}
                />
              ) : (
                <Ionicons
                  name={isCheckedIn ? 'checkmark-circle' : 'sparkles'}
                  size={12}
                  color={isCheckedIn ? colors.success : colors.card}
                />
              )}
              <Text
                style={[
                  styles.inlineCheckinText,
                  { color: isCheckedIn ? colors.success : colors.card },
                ]}
                allowFontScaling={false}
              >
                {isCheckinBusy ? '签到中' : isCheckedIn ? '已签到' : '签到'}
              </Text>
            </Pressable>
          ) : null}
        </View>

        <Pressable
          hitSlop={4}
          onPress={onOpenProfileOrSignin}
          style={({ pressed }) => [pressed && { opacity: 0.75 }]}
        >
          {isAuthenticated ? (
            <Text style={[styles.bioText, { color: colors.textSecondary }]} numberOfLines={2}>
              {displayBio ||
                (displayUid ? `NodeSeek 第 ${displayUid} 号会员` : '查看个人主页与发帖记录')}
            </Text>
          ) : (
            <Text style={[styles.bioText, { color: colors.textSecondary }]}>
              点按右上角或下方按钮登录 NodeSeek 账号
            </Text>
          )}
        </Pressable>
      </View>

      {/* Qingbo / X Stats Row (`鸡腿 / 等级 / 星辰` or Guest Login Pill) */}
      {isAuthenticated ? (
        <View style={styles.statsRow}>
          <Pressable
            hitSlop={6}
            onPress={onCheckin}
            style={({ pressed }) => [styles.statItem, pressed && { opacity: 0.68 }]}
          >
            <Text
              style={[styles.statNumber, { color: colors.textPrimary }]}
              allowFontScaling={false}
            >
              {displayCoin ?? 0}
            </Text>
            <Text
              style={[styles.statLabel, { color: colors.textSecondary }]}
              allowFontScaling={false}
            >
              鸡腿
            </Text>
          </Pressable>

          <Pressable
            hitSlop={6}
            onPress={onOpenProfileOrSignin}
            style={({ pressed }) => [styles.statItem, pressed && { opacity: 0.68 }]}
          >
            <Text
              style={[styles.statNumber, { color: level?.color ?? colors.textPrimary }]}
              allowFontScaling={false}
            >
              Lv.{displayRank ?? 0}
              {(displayRank ?? 0) >= 7 ? ' 续算' : ''}
            </Text>
            <Text
              style={[styles.statLabel, { color: colors.textSecondary }]}
              allowFontScaling={false}
            >
              等级
            </Text>
          </Pressable>

          {(displayStardust ?? 0) > 0 ? (
            <View style={styles.statItem}>
              <Text
                style={[styles.statNumber, { color: colors.textPrimary }]}
                allowFontScaling={false}
              >
                {displayStardust}
              </Text>
              <Text
                style={[styles.statLabel, { color: colors.textSecondary }]}
                allowFontScaling={false}
              >
                星辰
              </Text>
            </View>
          ) : null}
        </View>
      ) : (
        <Pressable
          onPress={() => {
            void Haptics.selectionAsync();
            onGuestSignin();
          }}
          style={({ pressed }) => [
            styles.guestLoginCapsule,
            {
              backgroundColor: colors.textPrimary,
              opacity: pressed ? 0.8 : 1,
            },
          ]}
        >
          <Text style={[styles.guestLoginText, { color: colors.card }]} allowFontScaling={false}>
            登录 NodeSeek 账号
          </Text>
        </Pressable>
      )}

      {isAuthenticated && webSessionExpired ? (
        <Pressable
          onPress={() => {
            void Haptics.selectionAsync();
            onGuestSignin();
          }}
          accessibilityRole="button"
          accessibilityLabel="网页登录已过期，点击重新登录"
          style={({ pressed }) => [
            styles.reloginBanner,
            {
              backgroundColor: `${colors.alert}14`,
              borderColor: `${colors.alert}3D`,
              opacity: pressed ? 0.78 : 1,
            },
          ]}
        >
          <Ionicons name="alert-circle-outline" size={16} color={colors.alert} />
          <Text
            style={[styles.reloginBannerText, { color: colors.textPrimary }]}
            numberOfLines={1}
            allowFontScaling={false}
          >
            登录态已过期 · 点击重新登录
          </Text>
          <Ionicons name="chevron-forward" size={14} color={colors.alert} />
        </Pressable>
      ) : null}
    </View>
  );
}
