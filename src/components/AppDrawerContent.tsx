import Ionicons, { type IoniconsIconName } from '@react-native-vector-icons/ionicons';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import {
  DrawerContentScrollView,
  getDrawerStatusFromState,
  type DrawerContentComponentProps,
} from 'expo-router/drawer';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  useCurrentMember,
  useDailyCheckin,
  useDailyCheckinStatus,
  useMyBalance,
} from '@/api';
import { AvatarImage } from '@/components/AvatarImage';
import { markDailyCheckinCompleted } from '@/services/autoCheckin';
import { useAuth } from '@/store/AuthProvider';
import { useAppTheme, type ThemeMode, type ViewMode } from '@/theme/ThemeProvider';
import { ACCENT_COLOR_PRESETS, radius, spacing } from '@/theme/tokens';
import { toastError, toastSuccess } from '@/utils/toast';
import { syncDailyCheckinWidget } from '@/widgets';

const APPEARANCE_OPTIONS: { key: ThemeMode; label: string }[] = [
  { key: 'light', label: '日间纯白' },
  { key: 'dark', label: '纯黑夜间 (OLED)' },
  { key: 'system', label: '跟随系统' },
];

const VIEW_MODE_CARDS: { key: ViewMode; title: string; subtitle: string }[] = [
  { key: 'card', title: '卡片视图', subtitle: '圆角分区 · 层级清晰' },
  { key: 'classic', title: '经典紧凑', subtitle: '通栏列表 · 高效密度' },
];

export function AppDrawerContent(props: DrawerContentComponentProps) {
  const {
    colors,
    themeMode,
    setThemeMode,
    viewMode,
    setViewMode,
    accentColor,
    setAccentColor,
  } = useAppTheme();
  const { isAuthenticated, hasWebSession, webSession, accountKey, logout } = useAuth();
  const { data: member } = useCurrentMember();
  const { data: myBalance } = useMyBalance();

  const isDrawerOpen = getDrawerStatusFromState(props.state, 'closed') === 'open';
  const { data: checkinStatus, refetch: refetchCheckinStatus } =
    useDailyCheckinStatus(isDrawerOpen);
  const checkinMutation = useDailyCheckin();
  const [isRechecking, setIsRechecking] = useState(false);

  const [showAccountSheet, setShowAccountSheet] = useState(false);
  const [showAppearanceSheet, setShowAppearanceSheet] = useState(false);

  const insets = useSafeAreaInsets();

  const isCheckedIn = Boolean(hasWebSession && checkinStatus?.checkedIn);
  const isCheckinBusy = checkinMutation.isPending || isRechecking;

  const displayUsername = member?.username ?? webSession?.username ?? '未登录账号';
  const displayAvatar = member?.avatar ?? webSession?.avatar;
  const displayUid = member?.id ?? webSession?.uid;
  const displayBio = member?.bio?.trim() || undefined;
  const displayRank = myBalance?.rank ?? member?.rank ?? webSession?.rank;
  const displayCoin = myBalance?.coin ?? myBalance?.bronze ?? member?.coin ?? webSession?.coin;
  const displayStardust =
    myBalance?.stardust ?? myBalance?.gold ?? member?.stardust ?? webSession?.stardust;
  const unreadNotifications = isAuthenticated ? (myBalance?.unreadNotifications ?? 0) : 0;

  useEffect(() => {
    if (!hasWebSession || !checkinStatus) return;
    syncDailyCheckinWidget({
      status: checkinStatus.checkedIn ? 'checked_in' : 'not_checked_in',
      streakDays: checkinStatus.streakDays,
      balance: myBalance,
      username: webSession?.username,
      avatarUrl: displayAvatar,
    });
  }, [hasWebSession, checkinStatus, myBalance, webSession?.username, displayAvatar]);

  const closeAndRun = (action: () => void) => {
    props.navigation.closeDrawer();
    setTimeout(action, 90);
  };

  const performCheckin = async () => {
    try {
      const result = await checkinMutation.mutateAsync();
      if (accountKey && accountKey !== 'guest' && result.checkedIn) {
        await markDailyCheckinCompleted(accountKey, {
          alreadyCheckedIn: result.alreadyCheckedIn,
        });
      }
      syncDailyCheckinWidget({
        status: result.checkedIn ? 'checked_in' : 'not_checked_in',
        streakDays: result.streakDays,
        amount: result.amount > 0 ? result.amount : undefined,
        balance: result.balance ?? myBalance,
        username: webSession?.username,
        avatarUrl: displayAvatar,
      });

      if (result.alreadyCheckedIn) {
        toastSuccess('今日已签到', {
          message: result.streakDays ? `已连续登录 ${result.streakDays} 天` : '今日登录奖励已领取',
          iosIcon: 'checkmark.circle.fill',
        });
        return;
      }

      const parts: string[] = [];
      if (result.amount > 0) {
        parts.push(`已领取 ${result.amount} 个鸡腿`);
      }
      if (result.streakDays) {
        parts.push(`已连续登录 ${result.streakDays} 天`);
      }
      toastSuccess('签到成功', {
        message: parts.length > 0 ? parts.join(' · ') : '今日登录奖励已领取',
        iosIcon: 'checkmark.circle.fill',
      });
    } catch (err) {
      toastError('签到失败', err instanceof Error ? err.message : '请稍后重试');
    }
  };

  const handleCheckin = async () => {
    if (isCheckinBusy) return;
    void Haptics.selectionAsync();

    if (!hasWebSession) {
      Alert.alert('需要登录', '每日签到需要先登录 NodeSeek 账号，是否前往完成登录？', [
        { text: '取消', style: 'cancel' },
        {
          text: '前往登录',
          onPress: () => closeAndRun(() => router.push('/web-signin')),
        },
      ]);
      return;
    }

    if (isCheckedIn) {
      setIsRechecking(true);
      try {
        const refreshed = await refetchCheckinStatus();
        if (refreshed.data && !refreshed.data.checkedIn) {
          setIsRechecking(false);
          await performCheckin();
          return;
        }
        const streakDays = refreshed.data?.streakDays ?? checkinStatus?.streakDays;
        toastSuccess('今日已签到', {
          message: streakDays ? `已连续登录 ${streakDays} 天` : '今日登录奖励已领取',
          iosIcon: 'checkmark.circle.fill',
        });
      } finally {
        setIsRechecking(false);
      }
      return;
    }

    await performCheckin();
  };

  const handleLogout = () => {
    Alert.alert('退出登录', '确定要退出当前账号并清除本地登录态与缓存吗？', [
      { text: '取消', style: 'cancel' },
      {
        text: '退出登录',
        style: 'destructive',
        onPress: async () => {
          setShowAccountSheet(false);
          props.navigation.closeDrawer();
          await logout();
          toastSuccess('已退出登录');
        },
      },
    ]);
  };

  const handleOpenProfileOrSignin = () => {
    void Haptics.selectionAsync();
    if (isAuthenticated) {
      closeAndRun(() => router.push('/profile'));
    } else {
      closeAndRun(() => router.push('/web-signin'));
    }
  };

  return (
    <View style={[styles.root, { backgroundColor: colors.card }]}>
      <DrawerContentScrollView
        {...props}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingTop: Math.max(insets.top, spacing.lg) + 6 },
        ]}
      >
        {/* 1. Top Qingbo / X Account Header (42pt Avatar + Check-in Pill & Ellipsis Circle) */}
        <View style={styles.accountHeader}>
          <View style={styles.headerTopRow}>
            <Pressable
              hitSlop={8}
              onPress={handleOpenProfileOrSignin}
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
                setShowAccountSheet(true);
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
                onPress={handleOpenProfileOrSignin}
                style={({ pressed }) => [
                  styles.nameAndLevelTap,
                  pressed && { opacity: 0.72 },
                ]}
              >
                <Text
                  style={[styles.screenName, { color: colors.textPrimary }]}
                  numberOfLines={1}
                  allowFontScaling={false}
                >
                  {displayUsername}
                </Text>
                {isAuthenticated && displayRank !== undefined ? (
                  <View style={[styles.levelBadge, { backgroundColor: `${colors.brand}18` }]}>
                    <Text
                      style={[styles.levelBadgeText, { color: colors.brand }]}
                      allowFontScaling={false}
                    >
                      Lv.{displayRank}
                    </Text>
                  </View>
                ) : null}
              </Pressable>

              {isAuthenticated ? (
                <Pressable
                  hitSlop={8}
                  disabled={isCheckinBusy}
                  onPress={() => void handleCheckin()}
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
              onPress={handleOpenProfileOrSignin}
              style={({ pressed }) => [pressed && { opacity: 0.75 }]}
            >
              {isAuthenticated ? (
                <Text
                  style={[styles.bioText, { color: colors.textSecondary }]}
                  numberOfLines={2}
                >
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

          {/* Qingbo / X Stats Row (`鸡腿 / 等级 / 星尘` or Guest Login Pill) */}
          {isAuthenticated ? (
            <View style={styles.statsRow}>
              <Pressable
                hitSlop={6}
                onPress={() => void handleCheckin()}
                style={({ pressed }) => [styles.statItem, pressed && { opacity: 0.68 }]}
              >
                <Text style={[styles.statNumber, { color: colors.textPrimary }]} allowFontScaling={false}>
                  {displayCoin ?? 0}
                </Text>
                <Text style={[styles.statLabel, { color: colors.textSecondary }]} allowFontScaling={false}>
                  鸡腿
                </Text>
              </Pressable>

              <Pressable
                hitSlop={6}
                onPress={handleOpenProfileOrSignin}
                style={({ pressed }) => [styles.statItem, pressed && { opacity: 0.68 }]}
              >
                <Text style={[styles.statNumber, { color: colors.textPrimary }]} allowFontScaling={false}>
                  Lv.{displayRank ?? 0}
                </Text>
                <Text style={[styles.statLabel, { color: colors.textSecondary }]} allowFontScaling={false}>
                  等级
                </Text>
              </Pressable>

              {(displayStardust ?? 0) > 0 ? (
                <View style={styles.statItem}>
                  <Text style={[styles.statNumber, { color: colors.textPrimary }]} allowFontScaling={false}>
                    {displayStardust}
                  </Text>
                  <Text style={[styles.statLabel, { color: colors.textSecondary }]} allowFontScaling={false}>
                    星尘
                  </Text>
                </View>
              ) : null}
            </View>
          ) : (
            <Pressable
              onPress={() => {
                void Haptics.selectionAsync();
                closeAndRun(() => router.push('/web-signin'));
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
        </View>

        <View style={[styles.insetDivider, { backgroundColor: colors.divider }]} />

        {/* 2. Main Qingbo / X Navigation Menu Rows (`19.5pt bold` + `21pt` crisp outline icons) */}
        <View style={styles.xMenuContainer}>
          <QingboMenuRow
            icon="person-outline"
            title="个人资料"
            onPress={handleOpenProfileOrSignin}
          />
          <QingboMenuRow
            icon="list-outline"
            title="首页版块"
            onPress={() => closeAndRun(() => router.push('/edit-tabs'))}
          />
          <QingboMenuRow
            icon="notifications-outline"
            title="消息提醒"
            badge={unreadNotifications > 0 ? (unreadNotifications > 99 ? '99+' : String(unreadNotifications)) : undefined}
            onPress={() => closeAndRun(() => router.navigate('/notifications'))}
          />
          <QingboMenuRow
            icon="grid-outline"
            title="全部节点"
            onPress={() => closeAndRun(() => router.navigate('/nodes'))}
          />
          <QingboMenuRow
            icon="time-outline"
            title="浏览历史"
            onPress={() => closeAndRun(() => router.push('/history'))}
          />
          <QingboMenuRow
            icon="eye-off-outline"
            title="内容屏蔽"
            onPress={() => closeAndRun(() => router.push('/moderation'))}
          />
        </View>

        <View style={[styles.insetDivider, { backgroundColor: colors.divider }]} />

        <View style={styles.xMenuContainer}>
          <QingboMenuRow
            icon="settings-outline"
            title="设置"
            onPress={() => closeAndRun(() => router.navigate('/me'))}
          />
        </View>
      </DrawerContentScrollView>

      {/* 4. Bottom 49pt Bar (Qingbo Sun/Moon Appearance Sheet Button + 1-Tap ViewMode Capsule Pill) */}
      <View
        style={[
          styles.bottomBarWrap,
          { paddingBottom: Math.max(insets.bottom, 10) },
        ]}
      >
        <View style={styles.bottomBar}>
          <Pressable
            hitSlop={8}
            onPress={() => {
              void Haptics.selectionAsync();
              setShowAppearanceSheet(true);
            }}
            accessibilityRole="button"
            accessibilityLabel="主题风格与外观"
            style={({ pressed }) => [styles.sunMoonBtn, pressed && { opacity: 0.65 }]}
          >
            <Ionicons
              name={colors.isDark ? 'moon' : 'sunny-outline'}
              size={21}
              color={colors.textPrimary}
            />
          </Pressable>

          {/* 1-Tap `卡片 ⇄ 经典` Segmented Capsule Pill (1:1 with Qingbo's bottom-right persona pill) */}
          <View
            style={[
              styles.personaCapsule,
              {
                backgroundColor: colors.surface2,
                borderColor: colors.divider,
              },
            ]}
          >
            {(
              [
                { key: 'card', label: '卡片' },
                { key: 'classic', label: '经典' },
              ] as { key: ViewMode; label: string }[]
            ).map((item) => {
              const selected = viewMode === item.key;
              return (
                <Pressable
                  key={item.key}
                  onPress={() => {
                    if (!selected) {
                      void Haptics.selectionAsync();
                      setViewMode(item.key);
                    }
                  }}
                  style={[
                    styles.personaOption,
                    selected && { backgroundColor: colors.textPrimary },
                  ]}
                >
                  <Text
                    style={[
                      styles.personaOptionText,
                      {
                        color: selected ? colors.card : colors.textSecondary,
                        fontWeight: selected ? '700' : '500',
                      },
                    ]}
                    allowFontScaling={false}
                  >
                    {item.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      </View>

      {/* Qingbo Account Switcher Bottom Sheet (`账号`) */}
      <Modal
        visible={showAccountSheet}
        transparent
        animationType="fade"
        onRequestClose={() => setShowAccountSheet(false)}
      >
        <View style={styles.sheetBackdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setShowAccountSheet(false)} />
          <View
            style={[
              styles.bottomSheet,
              {
                backgroundColor: colors.card,
                paddingBottom: Math.max(insets.bottom, 20) + 8,
              },
            ]}
          >
            <View style={[styles.sheetGrabber, { backgroundColor: colors.divider }]} />
            <Text style={[styles.sheetTitle, { color: colors.textPrimary }]}>账号</Text>

            {isAuthenticated ? (
              <Pressable
                onPress={() => {
                  setShowAccountSheet(false);
                  closeAndRun(() => router.push('/profile'));
                }}
                style={({ pressed }) => [styles.sheetAccountRow, pressed && { opacity: 0.75 }]}
              >
                <AvatarImage
                  uri={displayAvatar}
                  style={[styles.avatar, { backgroundColor: colors.surface2 }]}
                  iconSize={20}
                />
                <View style={styles.sheetAccountMeta}>
                  <Text
                    style={[styles.sheetAccountName, { color: colors.textPrimary }]}
                    numberOfLines={1}
                  >
                    {displayUsername}
                  </Text>
                  <Text
                    style={[styles.sheetAccountSub, { color: colors.textSecondary }]}
                    numberOfLines={1}
                  >
                    Lv.{displayRank ?? 0} · 鸡腿 {displayCoin ?? 0}
                  </Text>
                </View>
                <Ionicons name="checkmark-circle" size={22} color={colors.success} />
              </Pressable>
            ) : null}

            <View style={styles.sheetButtonGroup}>
              <Pressable
                onPress={() => {
                  void Haptics.selectionAsync();
                  setShowAccountSheet(false);
                  closeAndRun(() => router.push('/web-signin'));
                }}
                style={({ pressed }) => [
                  styles.sheetOutlineCapsule,
                  {
                    borderColor: colors.divider,
                    opacity: pressed ? 0.72 : 1,
                  },
                ]}
              >
                <Text style={[styles.sheetOutlineCapsuleText, { color: colors.textPrimary }]}>
                  {isAuthenticated ? '重新登录 / 切换 NodeSeek 账号' : '登录 NodeSeek 账号'}
                </Text>
              </Pressable>

              {isAuthenticated ? (
                <Pressable
                  onPress={handleLogout}
                  style={({ pressed }) => [
                    styles.sheetDestructiveBtn,
                    { opacity: pressed ? 0.65 : 1 },
                  ]}
                >
                  <Text style={[styles.sheetDestructiveText, { color: colors.accentWarm }]}>
                    退出当前账号
                  </Text>
                </Pressable>
              ) : null}
            </View>
          </View>
        </View>
      </Modal>

      {/* Qingbo Appearance & Accent Theme Quick Sheet (`主题风格与外观`) */}
      <Modal
        visible={showAppearanceSheet}
        transparent
        animationType="fade"
        onRequestClose={() => setShowAppearanceSheet(false)}
      >
        <View style={styles.sheetBackdrop}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setShowAppearanceSheet(false)}
          />
          <View
            style={[
              styles.bottomSheet,
              {
                backgroundColor: colors.card,
                paddingBottom: Math.max(insets.bottom, 20) + 10,
              },
            ]}
          >
            <View style={[styles.sheetGrabber, { backgroundColor: colors.divider }]} />
            <Text style={[styles.sheetTitle, { color: colors.textPrimary }]}>主题风格与外观</Text>

            {/* Dual Layout Persona Quick Cards */}
            <View style={styles.personaCardsRow}>
              {VIEW_MODE_CARDS.map((card) => {
                const selected = viewMode === card.key;
                return (
                  <Pressable
                    key={card.key}
                    onPress={() => {
                      void Haptics.selectionAsync();
                      setViewMode(card.key);
                    }}
                    style={[
                      styles.personaCard,
                      {
                        backgroundColor: colors.surface2,
                        borderColor: selected ? colors.brand : colors.divider,
                        borderWidth: selected ? 1.6 : StyleSheet.hairlineWidth * 2,
                      },
                    ]}
                  >
                    <View style={styles.personaCardHeader}>
                      <Text style={[styles.personaCardTitle, { color: colors.textPrimary }]}>
                        {card.title}
                      </Text>
                      <Ionicons
                        name={selected ? 'checkmark-circle' : 'ellipse-outline'}
                        size={17}
                        color={selected ? colors.brand : colors.textSecondary}
                      />
                    </View>
                    <Text
                      style={[styles.personaCardSub, { color: colors.textSecondary }]}
                      numberOfLines={1}
                    >
                      {card.subtitle}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {/* Appearance Radio List */}
            <View style={styles.appearanceList}>
              {APPEARANCE_OPTIONS.map((opt) => {
                const active = themeMode === opt.key;
                return (
                  <Pressable
                    key={opt.key}
                    onPress={() => {
                      void Haptics.selectionAsync();
                      setThemeMode(opt.key);
                    }}
                    style={({ pressed }) => [
                      styles.appearanceRow,
                      pressed && { opacity: 0.7 },
                    ]}
                  >
                    <Text style={[styles.appearanceRowLabel, { color: colors.textPrimary }]}>
                      {opt.label}
                    </Text>
                    <Ionicons
                      name={active ? 'checkmark-circle' : 'ellipse-outline'}
                      size={21}
                      color={active ? colors.brand : colors.textSecondary}
                    />
                  </Pressable>
                );
              })}
            </View>

            {/* Brand Accent Color Swatches */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.swatchesRow}
            >
              {ACCENT_COLOR_PRESETS.map((preset) => {
                const swatchHex = colors.isDark ? preset.dark : preset.light;
                const selected = accentColor === preset.key;
                return (
                  <Pressable
                    key={preset.key}
                    hitSlop={6}
                    onPress={() => {
                      void Haptics.selectionAsync();
                      setAccentColor(preset.key);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={preset.label}
                    style={[styles.swatchCircle, { backgroundColor: swatchHex }]}
                  >
                    {selected ? <Ionicons name="checkmark" size={14} color="#FFFFFF" /> : null}
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

interface QingboMenuRowProps {
  icon: IoniconsIconName;
  title: string;
  badge?: string;
  onPress: () => void;
}

function QingboMenuRow({ icon, title, badge, onPress }: QingboMenuRowProps) {
  const { colors } = useAppTheme();

  return (
    <Pressable
      onPress={() => {
        void Haptics.selectionAsync();
        onPress();
      }}
      style={({ pressed }) => [
        styles.xMenuRow,
        pressed && { backgroundColor: colors.surface2 },
      ]}
    >
      <View style={styles.xMenuIconBox}>
        <Ionicons name={icon} size={22} color={colors.textPrimary} />
      </View>
      <Text style={[styles.xMenuTitle, { color: colors.textPrimary }]} numberOfLines={1}>
        {title}
      </Text>
      <View style={styles.flexSpacer} />
      {badge ? (
        <View style={[styles.unreadBadge, { backgroundColor: colors.brand }]}>
          <Text style={styles.unreadBadgeText} allowFontScaling={false}>
            {badge}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 0,
    paddingBottom: spacing.xl,
  },
  accountHeader: {
    paddingHorizontal: 24,
    paddingTop: 10,
    paddingBottom: 18,
  },
  headerTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  avatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
  },
  guestAvatar: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
  },
  checkinSpinner: {
    transform: [{ scale: 0.68 }],
  },
  identityBlock: {
    marginTop: 11,
    gap: 4,
  },
  screenNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  nameAndLevelTap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
  },
  screenName: {
    fontSize: 18.5,
    fontWeight: '800',
    letterSpacing: -0.2,
    flexShrink: 1,
  },
  levelBadge: {
    height: 22,
    paddingHorizontal: 8,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  levelBadgeText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  inlineCheckinBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3.5,
    height: 22,
    paddingHorizontal: 8.5,
    borderRadius: radius.pill,
  },
  inlineCheckinText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  bioText: {
    fontSize: 14.5,
    lineHeight: 20,
    fontWeight: '400',
  },
  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    marginTop: 11,
  },
  statItem: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 4,
  },
  statNumber: {
    fontSize: 14.5,
    fontWeight: '700',
  },
  statLabel: {
    fontSize: 14.5,
    fontWeight: '400',
  },
  guestLoginCapsule: {
    alignSelf: 'flex-start',
    marginTop: 12,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: radius.pill,
  },
  guestLoginText: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  insetDivider: {
    height: StyleSheet.hairlineWidth,
    marginHorizontal: 24,
  },
  xMenuContainer: {
    paddingVertical: 12,
    paddingHorizontal: 14,
    gap: 2,
  },
  xMenuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 18,
    paddingHorizontal: 10,
    paddingVertical: 13.5,
    borderRadius: radius.md,
    borderCurve: 'continuous',
  },
  xMenuIconBox: {
    width: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  xMenuTitle: {
    fontSize: 19,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  flexSpacer: {
    flex: 1,
  },
  unreadBadge: {
    minWidth: 22,
    height: 22,
    paddingHorizontal: 7,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unreadBadgeText: {
    color: '#FFFFFF',
    fontSize: 11.5,
    fontWeight: '700',
  },
  bottomBarWrap: {
    paddingTop: 4,
  },
  bottomBar: {
    height: 49,
    paddingHorizontal: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sunMoonBtn: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  personaCapsule: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    padding: 3,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  personaOption: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.pill,
  },
  personaOptionText: {
    fontSize: 12.5,
  },
  sheetBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.4)',
    justifyContent: 'flex-end',
  },
  bottomSheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderCurve: 'continuous',
    paddingTop: 10,
  },
  sheetGrabber: {
    alignSelf: 'center',
    width: 38,
    height: 4.5,
    borderRadius: 2.5,
  },
  sheetTitle: {
    fontSize: 18,
    fontWeight: '800',
    textAlign: 'center',
    marginTop: 14,
    marginBottom: 14,
  },
  sheetAccountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 22,
    paddingVertical: 12,
  },
  sheetAccountMeta: {
    flex: 1,
    gap: 2,
  },
  sheetAccountName: {
    fontSize: 15.5,
    fontWeight: '700',
  },
  sheetAccountSub: {
    fontSize: 13.5,
  },
  sheetButtonGroup: {
    paddingHorizontal: 20,
    marginTop: 10,
    gap: 10,
  },
  sheetOutlineCapsule: {
    paddingVertical: 12.5,
    borderRadius: radius.pill,
    borderWidth: 1.2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetOutlineCapsuleText: {
    fontSize: 15,
    fontWeight: '700',
  },
  sheetDestructiveBtn: {
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetDestructiveText: {
    fontSize: 14.5,
    fontWeight: '600',
  },
  personaCardsRow: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 20,
    marginBottom: 12,
  },
  personaCard: {
    flex: 1,
    padding: 12,
    borderRadius: 14,
    borderCurve: 'continuous',
    gap: 5,
  },
  personaCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  personaCardTitle: {
    fontSize: 14.5,
    fontWeight: '700',
  },
  personaCardSub: {
    fontSize: 12,
  },
  appearanceList: {
    marginBottom: 14,
  },
  appearanceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 24,
    paddingVertical: 11,
  },
  appearanceRowLabel: {
    fontSize: 15.5,
    fontWeight: '600',
  },
  swatchesRow: {
    paddingHorizontal: 24,
    gap: 14,
    paddingVertical: 4,
  },
  swatchCircle: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
