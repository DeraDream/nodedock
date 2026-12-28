import Ionicons from '@react-native-vector-icons/ionicons';
import { useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { router, Stack } from 'expo-router';
import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { queryKeys } from '@/api/queryKeys';
import { SafeScreen } from '@/components/SafeScreen';
import { useMessageListCacheStats } from '@/components/settings/useMessageListCacheStats';
import { NativeStorageScreen } from '@/components/settings/NativeStorageScreen';
import { useStorageStats } from '@/components/settings/useStorageStats';
import { usePullToRefresh } from '@/hooks/usePullToRefresh';
import { useAuth } from '@/store/AuthProvider';
import { clearMessageListCache } from '@/store/messageListCache';
import { useBrowsingHistoryActions } from '@/store/BrowsingHistoryProvider';
import { useHomeTabs } from '@/store/HomeTabsProvider';
import { useNodeHistoryActions } from '@/store/NodeHistoryProvider';
import { useAppTheme } from '@/theme/ThemeProvider';
import { radius, spacing } from '@/theme/tokens';
import {
  clearAllCaches,
  clearImageCache,
  clearOtherCache,
  clearQueryCache,
  formatBytes,
} from '@/utils/storageCache';
import { toastError, toastSuccess } from '@/utils/toast';

type CleaningTarget = 'all' | 'image' | 'other' | 'query' | 'messages' | null;

const COLOR_OTHER = '#FF9F0A';
const COLOR_QUERY = '#30D158';

export default function StorageScreen() {
  if (Platform.OS === 'ios') {
    return <NativeStorageScreen />;
  }
  return <LegacyStorageScreen />;
}

function LegacyStorageScreen() {
  const { colors, typography, resetTheme } = useAppTheme();
  const { resetAppAuth } = useAuth();
  const { clearHistory } = useBrowsingHistoryActions();
  const { clearNodeHistory } = useNodeHistoryActions();
  const { resetTabs } = useHomeTabs();
  const queryClient = useQueryClient();

  const { breakdown, status: statsStatus, reloadStats } = useStorageStats(queryClient);
  const { stats: messageStats, error: messageStatsError } = useMessageListCacheStats();
  const [cleaning, setCleaning] = useState<CleaningTarget>(null);
  const [resettingApp, setResettingApp] = useState(false);

  const { refreshControl } = usePullToRefresh({
    onRefresh: reloadStats,
  });

  const segments = useMemo(() => {
    const total = breakdown.imageCacheBytes + breakdown.otherCacheBytes + breakdown.queryCacheBytes;

    const items = [
      {
        key: 'image',
        label: '图片缓存',
        bytes: breakdown.imageCacheBytes,
        color: colors.brand,
      },
      {
        key: 'other',
        label: '临时缓存',
        bytes: breakdown.otherCacheBytes,
        color: COLOR_OTHER,
      },
      {
        key: 'query',
        label: '接口缓存',
        bytes: breakdown.queryCacheBytes,
        color: COLOR_QUERY,
      },
    ];

    return {
      total,
      items: items.map((item) => ({
        ...item,
        ratio: total > 0 ? item.bytes / total : 0,
      })),
    };
  }, [breakdown, colors.brand]);

  const handleClearAll = () => {
    if (breakdown.clearableBytes <= 0 && breakdown.queryCacheCount <= 0) return;
    Alert.alert(
      '一键清理缓存',
      `将清理图片缓存、临时文件与接口内存缓存（约 ${formatBytes(breakdown.clearableBytes)}），不包括私信列表缓存，也不会影响登录状态与个性化设置。`,
      [
        { text: '取消', style: 'cancel' },
        {
          text: '确认清理',
          style: 'destructive',
          onPress: async () => {
            setCleaning('all');
            try {
              await clearAllCaches(queryClient);
              toastSuccess('缓存已清理', { iosIcon: 'sparkles' });
            } finally {
              reloadStats();
              setCleaning(null);
            }
          },
        },
      ],
    );
  };

  const handleClearSingle = async (target: 'image' | 'other' | 'query') => {
    setCleaning(target);
    try {
      if (target === 'image') {
        await clearImageCache();
        toastSuccess('已清理图片缓存', { iosIcon: 'sparkles' });
      } else if (target === 'other') {
        clearOtherCache();
        toastSuccess('已清理临时缓存', { iosIcon: 'trash' });
      } else if (target === 'query') {
        clearQueryCache(queryClient);
        toastSuccess('已清理接口缓存', { iosIcon: 'sparkles' });
      }
    } finally {
      reloadStats();
      setCleaning(null);
    }
  };

  const handleClearMessages = () => {
    if (cleaning !== null || resettingApp || !messageStats?.accounts) return;
    Alert.alert(
      '清理私信列表缓存',
      '将移除本机所有账号的私信会话索引和消息预览，不会删除服务器聊天记录。退出登录后仍可在此清理。',
      [
        { text: '取消', style: 'cancel' },
        {
          text: '确认清理',
          style: 'destructive',
          onPress: async () => {
            setCleaning('messages');
            try {
              await queryClient.cancelQueries({ queryKey: queryKeys.notifications(), exact: true });
              await clearMessageListCache();
              toastSuccess('已清理私信列表缓存');
            } catch {
              toastError('清理私信列表缓存失败', '请稍后重试');
            } finally {
              setCleaning(null);
            }
          },
        },
      ],
    );
  };

  const handleResetApp = () => {
    if (resettingApp || cleaning !== null) return;
    Alert.alert(
      '重置应用',
      '此操作将清空登录信息、Cookie、设置及普通缓存，并恢复默认设置。私信列表缓存会保留，需在存储页面单独手动清理。确定要继续吗？',
      [
        { text: '取消', style: 'cancel' },
        {
          text: '确认重置',
          style: 'destructive',
          onPress: async () => {
            setResettingApp(true);
            try {
              await resetAppAuth();
              await clearHistory();
              await clearNodeHistory();
              await clearAllCaches(queryClient);
              resetTheme();
              await resetTabs();
              reloadStats();
              void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
              Alert.alert('已重置', '应用设置已恢复默认；私信列表缓存已保留。', [
                {
                  text: '好的',
                  onPress: () => router.replace('/'),
                },
              ]);
            } catch (err) {
              void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
              Alert.alert('重置失败', err instanceof Error ? err.message : '请稍后重试');
            } finally {
              setResettingApp(false);
            }
          },
        },
      ],
    );
  };

  const canClearAll =
    statsStatus === 'ready' &&
    (breakdown.clearableBytes > 0 || breakdown.queryCacheCount > 0) &&
    cleaning === null &&
    !resettingApp;

  return (
    <SafeScreen>
      <Stack.Screen options={{ title: '清理缓存' }} />
      <ScrollView
        style={[styles.container, { backgroundColor: colors.canvas }]}
        contentContainerStyle={styles.content}
        contentInsetAdjustmentBehavior="automatic"
        refreshControl={refreshControl}
      >
        {/* Overview Visualization Card */}
        <View
          style={[
            styles.overviewCard,
            { backgroundColor: colors.card, borderColor: colors.divider },
          ]}
        >
          <View style={styles.overviewHeader}>
            <View style={{ gap: 2 }}>
              <Text style={[typography.metadata, { color: colors.textSecondary }]}>
                普通缓存（不含私信）
              </Text>
              <Text style={[styles.heroBytes, { color: colors.textPrimary }]}>
                {statsStatus === 'loading'
                  ? '正在计算…'
                  : statsStatus === 'error'
                    ? '统计失败'
                    : formatBytes(breakdown.clearableBytes)}
              </Text>
            </View>
          </View>

          {/* Segmented Storage Bar */}
          <View style={[styles.barTrack, { backgroundColor: colors.surface2 }]}>
            {segments.total > 0
              ? segments.items.map((seg) =>
                  seg.bytes > 0 ? (
                    <View
                      key={seg.key}
                      style={[
                        styles.barSegment,
                        {
                          flex: Math.max(seg.ratio, 0.03),
                          backgroundColor: seg.color,
                        },
                      ]}
                    />
                  ) : null,
                )
              : null}
          </View>

          {/* Legend */}
          <View style={styles.legendGrid}>
            {segments.items.map((seg) => (
              <View key={seg.key} style={styles.legendItem}>
                <View style={[styles.legendDot, { backgroundColor: seg.color }]} />
                <Text style={[typography.metadata, { color: colors.textSecondary }]}>
                  {seg.label}
                </Text>
                <Text
                  style={[typography.metadata, { color: colors.textPrimary, fontWeight: '600' }]}
                >
                  {statsStatus === 'ready' ? formatBytes(seg.bytes) : '—'}
                </Text>
              </View>
            ))}
          </View>

          <Pressable
            disabled={!canClearAll}
            onPress={handleClearAll}
            style={({ pressed }) => [
              styles.clearAllBtn,
              {
                backgroundColor: canClearAll
                  ? pressed
                    ? colors.brandPressed
                    : colors.brand
                  : colors.surface2,
              },
            ]}
          >
            {cleaning === 'all' ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <>
                <Ionicons
                  name="sparkles-outline"
                  size={17}
                  color={canClearAll ? '#FFFFFF' : colors.textTertiary}
                />
                <Text
                  style={[
                    typography.button,
                    { color: canClearAll ? '#FFFFFF' : colors.textTertiary },
                  ]}
                >
                  {statsStatus === 'loading'
                    ? '正在计算缓存…'
                    : statsStatus === 'error'
                      ? '暂时无法统计缓存'
                      : canClearAll
                        ? '一键清理全部缓存'
                        : '当前无需清理'}
                </Text>
              </>
            )}
          </Pressable>
        </View>

        {statsStatus === 'error' ? (
          <Pressable accessibilityRole="button" onPress={() => void reloadStats()}>
            <Text style={[typography.body, { color: colors.brand }]}>重新统计</Text>
          </Pressable>
        ) : null}

        {/* Detailed Breakdown List */}
        <Text
          style={[typography.sectionHeader, styles.sectionTitle, { color: colors.textSecondary }]}
        >
          缓存明细
        </Text>
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.divider }]}>
          {/* Image Cache */}
          <View style={styles.row}>
            <View style={[styles.iconBox, { backgroundColor: `${colors.brand}16` }]}>
              <Ionicons name="images-outline" size={18} color={colors.brand} />
            </View>
            <View style={styles.rowBody}>
              <View style={styles.rowTitleLine}>
                <Text style={[typography.body, { color: colors.textPrimary, fontWeight: '600' }]}>
                  图片磁盘缓存
                </Text>
                <Text
                  style={[typography.metadata, { color: colors.textPrimary, fontWeight: '600' }]}
                >
                  {statsStatus === 'ready' ? formatBytes(breakdown.imageCacheBytes) : '—'}
                </Text>
              </View>
              <Text style={[typography.metadata, { color: colors.textSecondary }]}>
                头像、帖子插图等离线缓存图片
              </Text>
            </View>
            <Pressable
              disabled={
                statsStatus !== 'ready' || cleaning !== null || breakdown.imageCacheBytes <= 0
              }
              onPress={() => void handleClearSingle('image')}
              style={({ pressed }) => [
                styles.rowActionBtn,
                {
                  borderColor: colors.divider,
                  backgroundColor: colors.surface2,
                  opacity:
                    cleaning !== null || breakdown.imageCacheBytes <= 0 ? 0.45 : pressed ? 0.7 : 1,
                },
              ]}
            >
              {cleaning === 'image' ? (
                <ActivityIndicator size="small" color={colors.brand} />
              ) : (
                <Text
                  style={[typography.metadata, { color: colors.textPrimary, fontWeight: '600' }]}
                >
                  清理
                </Text>
              )}
            </Pressable>
          </View>

          <View style={[styles.divider, { backgroundColor: colors.divider }]} />

          {/* Other Cache */}
          <View style={styles.row}>
            <View style={[styles.iconBox, { backgroundColor: `${COLOR_OTHER}1A` }]}>
              <Ionicons name="folder-open-outline" size={18} color={COLOR_OTHER} />
            </View>
            <View style={styles.rowBody}>
              <View style={styles.rowTitleLine}>
                <Text style={[typography.body, { color: colors.textPrimary, fontWeight: '600' }]}>
                  临时与网络缓存
                </Text>
                <Text
                  style={[typography.metadata, { color: colors.textPrimary, fontWeight: '600' }]}
                >
                  {statsStatus === 'ready' ? formatBytes(breakdown.otherCacheBytes) : '—'}
                </Text>
              </View>
              <Text style={[typography.metadata, { color: colors.textSecondary }]}>
                网页视图、网络请求等系统临时文件
              </Text>
            </View>
            <Pressable
              disabled={
                statsStatus !== 'ready' || cleaning !== null || breakdown.otherCacheBytes <= 0
              }
              onPress={() => void handleClearSingle('other')}
              style={({ pressed }) => [
                styles.rowActionBtn,
                {
                  borderColor: colors.divider,
                  backgroundColor: colors.surface2,
                  opacity:
                    cleaning !== null || breakdown.otherCacheBytes <= 0 ? 0.45 : pressed ? 0.7 : 1,
                },
              ]}
            >
              {cleaning === 'other' ? (
                <ActivityIndicator size="small" color={colors.brand} />
              ) : (
                <Text
                  style={[typography.metadata, { color: colors.textPrimary, fontWeight: '600' }]}
                >
                  清理
                </Text>
              )}
            </Pressable>
          </View>

          <View style={[styles.divider, { backgroundColor: colors.divider }]} />

          {/* Query Memory Cache */}
          <View style={styles.row}>
            <View style={[styles.iconBox, { backgroundColor: `${COLOR_QUERY}1A` }]}>
              <Ionicons name="server-outline" size={18} color={COLOR_QUERY} />
            </View>
            <View style={styles.rowBody}>
              <View style={styles.rowTitleLine}>
                <Text style={[typography.body, { color: colors.textPrimary, fontWeight: '600' }]}>
                  接口内存缓存
                </Text>
                <Text
                  style={[typography.metadata, { color: colors.textPrimary, fontWeight: '600' }]}
                >
                  {statsStatus === 'ready' ? formatBytes(breakdown.queryCacheBytes) : '—'}
                </Text>
              </View>
              <Text style={[typography.metadata, { color: colors.textSecondary }]}>
                {statsStatus === 'ready'
                  ? `当前已缓存 ${breakdown.queryCacheCount} 条主题与回复接口数据`
                  : '正在获取接口缓存信息'}
              </Text>
            </View>
            <Pressable
              disabled={
                statsStatus !== 'ready' || cleaning !== null || breakdown.queryCacheCount <= 0
              }
              onPress={() => void handleClearSingle('query')}
              style={({ pressed }) => [
                styles.rowActionBtn,
                {
                  borderColor: colors.divider,
                  backgroundColor: colors.surface2,
                  opacity:
                    cleaning !== null || breakdown.queryCacheCount <= 0 ? 0.45 : pressed ? 0.7 : 1,
                },
              ]}
            >
              {cleaning === 'query' ? (
                <ActivityIndicator size="small" color={colors.brand} />
              ) : (
                <Text
                  style={[typography.metadata, { color: colors.textPrimary, fontWeight: '600' }]}
                >
                  清理
                </Text>
              )}
            </Pressable>
          </View>
        </View>

        <Text
          style={[typography.sectionHeader, styles.sectionTitle, { color: colors.textSecondary }]}
        >
          私信列表缓存
        </Text>
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.divider }]}>
          <View style={styles.row}>
            <View style={[styles.iconBox, { backgroundColor: `${colors.brand}16` }]}>
              <Ionicons name="chatbubbles-outline" size={18} color={colors.brand} />
            </View>
            <View style={styles.rowBody}>
              <Text style={[typography.body, { color: colors.textPrimary, fontWeight: '600' }]}>
                私信列表缓存
              </Text>
              <Text style={[typography.metadata, { color: colors.textSecondary }]}>
                {messageStatsError
                  ? '统计失败，请重新打开页面'
                  : messageStats
                    ? `${messageStats.accounts} 个账号 · 约 ${formatBytes(messageStats.bytes)}`
                    : '正在统计…'}
              </Text>
              <Text style={[typography.metadata, { color: colors.textSecondary }]}>
                退出、重置、一键清理和缓存上限均不删除；仅手动清理。消息预览保存在应用本地存储中，未额外加密，不含聊天记录。
              </Text>
            </View>
            <Pressable
              disabled={cleaning !== null || resettingApp || !messageStats?.accounts}
              onPress={handleClearMessages}
              style={styles.rowActionBtn}
            >
              <Text style={[typography.metadata, { color: colors.brand }]}>清理</Text>
            </Pressable>
          </View>
        </View>

        {/* Danger Zone: Reset App */}
        <Text
          style={[typography.sectionHeader, styles.sectionTitle, { color: colors.textSecondary }]}
        >
          重置
        </Text>
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.divider }]}>
          <Pressable
            disabled={resettingApp || cleaning !== null}
            onPress={handleResetApp}
            style={({ pressed }) => [
              styles.row,
              { opacity: resettingApp || cleaning !== null || pressed ? 0.65 : 1 },
            ]}
          >
            <View style={[styles.iconBox, { backgroundColor: `${colors.alert}16` }]}>
              <Ionicons name="refresh-circle-outline" size={20} color={colors.alert} />
            </View>
            <View style={styles.rowBody}>
              <Text style={[typography.body, { color: colors.alert, fontWeight: '600' }]}>
                重置应用
              </Text>
              <Text style={[typography.metadata, { color: colors.textSecondary }]}>
                清空登录、设置和普通缓存；保留私信列表缓存
              </Text>
            </View>
            {resettingApp ? (
              <ActivityIndicator size="small" color={colors.alert} />
            ) : (
              <Ionicons name="chevron-forward" size={16} color={colors.textTertiary} />
            )}
          </Pressable>
        </View>
      </ScrollView>
    </SafeScreen>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    padding: spacing.lg,
    gap: spacing.md,
    paddingBottom: spacing.xxl,
  },
  overviewCard: {
    borderRadius: radius.card,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    padding: spacing.lg,
    gap: spacing.md,
  },
  overviewHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  heroBytes: {
    fontSize: 30,
    fontWeight: '700',
    letterSpacing: -0.5,
  },
  clearableBadge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.pill,
  },
  barTrack: {
    height: 12,
    borderRadius: 6,
    overflow: 'hidden',
    flexDirection: 'row',
    gap: 2,
  },
  barSegment: {
    height: '100%',
    borderRadius: 3,
  },
  legendGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    rowGap: spacing.xs,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginRight: spacing.sm,
  },
  legendDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  clearAllBtn: {
    height: 44,
    borderRadius: radius.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: spacing.xs,
  },
  sectionTitle: {
    paddingHorizontal: 4,
    marginTop: spacing.xs,
  },
  card: {
    borderRadius: radius.card,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
  },
  iconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowBody: {
    flex: 1,
    gap: 2,
  },
  rowTitleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  rowActionBtn: {
    minWidth: 52,
    height: 30,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  protectedTag: {
    height: 28,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: spacing.md + 36 + spacing.md,
  },
});
