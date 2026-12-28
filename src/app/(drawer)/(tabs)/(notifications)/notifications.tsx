import { useQueryClient } from '@tanstack/react-query';
import Ionicons from '@react-native-vector-icons/ionicons';
import * as Haptics from 'expo-haptics';
import { router, Stack, useFocusEffect } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Tabs, type TabBarRenderProps } from 'react-native-collapsible-tab';
import { TabLegendList } from 'react-native-collapsible-tab/legend-list';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  queryKeys,
  useMarkAllNotificationsViewed,
  useMarkNotificationViewed,
  useNotifications,
  useNotificationUnreadCounts,
  type NotificationItem,
  type NotificationTabCategory,
} from '@/api';
import { CategoryChipTabBar } from '@/components/CategoryChipTabBar';
import { EmptyState } from '@/components/EmptyState';
import { ListFooter } from '@/components/ListFooter';
import { NotificationRow } from '@/components/NotificationRow';
import { RefreshFeedbackPill } from '@/components/RefreshFeedbackPill';
import { SafeScreen } from '@/components/SafeScreen';
import { SplitLayout } from '@/components/SplitLayout';
import { SplitTopicPane } from '@/components/SplitTopicPane';
import { USER_LISTS_SNAPSHOT_KEY_BUILDERS } from '@/components/UserListsSnapshotSync';
import { useHasVisitedScreen } from '@/hooks/useHasVisitedScreen';
import { usePullToRefresh } from '@/hooks/usePullToRefresh';
import { useSplitOwnerKey, useSplitTopicPane } from '@/hooks/useSplitTopicPane';
import { syncAppBadgeCount } from '@/services/backgroundNotifications';
import { useAuth } from '@/store/AuthProvider';
import {
  combineMessageConversations,
  mergeMessageListCache,
  useMessageListCache,
} from '@/store/messageListCache';
import { useModeration } from '@/store/ModerationProvider';
import { getPrefItem, setPrefItem, STORAGE_KEYS } from '@/store/storage';
import { useAppTheme } from '@/theme/ThemeProvider';
import { radius, spacing, typography } from '@/theme/tokens';
import { isDrawerGestureBlockingTap } from '@/utils/drawerGestureGuard';
import { extractQueryDataIds } from '@/utils/refreshResult';
import { getSplitLeftPaneWidth, LIST_SPLIT_PANE_WIDTH } from '@/utils/splitLayout';
import { isTopicSelected } from '@/utils/splitSelection';
import { scheduleTabBarScrollSync } from '@/utils/tabBarScrollSync';
import { toastError, toastSuccess } from '@/utils/toast';
import { hydrateUserListsSnapshotIfNeeded } from '@/utils/userListsSnapshotCache';

/** NodeSeek 站内提醒只有「回复我的 / @我的 / 私信」三类 */
const NOTIFICATION_TABS: { key: NotificationTabCategory; label: string }[] = [
  { key: 'reply', label: '回复' },
  { key: 'atMe', label: '@我' },
  { key: 'message', label: '私信' },
];

function matchesTab(item: NotificationItem, tab: NotificationTabCategory): boolean {
  if (item.tab) return item.tab === tab;
  if (tab === 'atMe') return item.kind === 'mention';
  if (tab === 'message') return false;
  return item.kind !== 'mention';
}

export default function NotificationsScreen() {
  const { colors, viewMode } = useAppTheme();
  const { isHydrated, isAuthenticated, accountKey, hasWebSession } = useAuth();
  const { isUserBlocked, isTopicHidden } = useModeration();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const splitPane = useSplitTopicPane(useSplitOwnerKey('notifications'));
  const { openTopic, selectedTopicId } = splitPane;
  const { hasVisited } = useHasVisitedScreen(`${accountKey}|${hasWebSession ? 1 : 0}`);

  useEffect(() => {
    if (!isHydrated || !isAuthenticated || accountKey === 'guest' || !hasVisited) return;
    hydrateUserListsSnapshotIfNeeded(
      queryClient,
      { accountKey, hasWebSession },
      USER_LISTS_SNAPSHOT_KEY_BUILDERS,
    );
  }, [accountKey, hasVisited, hasWebSession, isAuthenticated, isHydrated, queryClient]);

  const { data, dataUpdatedAt, isLoading, error, refetch } = useNotifications(hasVisited);

  const messageCache = useMessageListCache(hasWebSession ? accountKey : 'guest');
  const cachedConversations = messageCache.items;
  const cacheWarningAt = useRef(0);
  const lastArchivedUpdate = useRef<{ accountKey: string; updatedAt: number } | null>(null);
  const serverPage = data?.pages[0];
  useEffect(() => {
    if (
      !hasWebSession ||
      accountKey === 'guest' ||
      !serverPage ||
      dataUpdatedAt <= 1 ||
      serverPage.accountKey !== accountKey ||
      serverPage.failedTabs?.includes('message')
    )
      return;
    if (
      lastArchivedUpdate.current?.accountKey === accountKey &&
      lastArchivedUpdate.current.updatedAt >= dataUpdatedAt
    )
      return;
    lastArchivedUpdate.current = { accountKey, updatedAt: dataUpdatedAt };
    void mergeMessageListCache(accountKey, serverPage.items).catch(() => {
      if (
        lastArchivedUpdate.current?.accountKey === accountKey &&
        lastArchivedUpdate.current.updatedAt === dataUpdatedAt
      )
        lastArchivedUpdate.current = null;
      if (Date.now() - cacheWarningAt.current < 60_000) return;
      cacheWarningAt.current = Date.now();
      toastError('私信列表缓存读写失败', '请检查设备存储空间，原有缓存不会自动清除');
    });
  }, [accountKey, dataUpdatedAt, hasWebSession, serverPage]);

  const { data: unreadCounts, refetch: refetchUnreadCounts } =
    useNotificationUnreadCounts(hasVisited);
  const markOneMutation = useMarkNotificationViewed();
  const markAllMutation = useMarkAllNotificationsViewed();

  useFocusEffect(
    useCallback(() => {
      scheduleTabBarScrollSync({ force: true });
      if (!isHydrated || !isAuthenticated) return;
      let active = true;

      void (async () => {
        const listAlreadyFetching =
          queryClient.getQueryState(queryKeys.notifications())?.fetchStatus === 'fetching';
        const countsAlreadyFetching =
          queryClient.getQueryState(queryKeys.notificationUnreadCounts())?.fetchStatus ===
          'fetching';

        const [listRes, countRes] = await Promise.all([
          listAlreadyFetching ? Promise.resolve(null) : refetch(),
          hasWebSession && !countsAlreadyFetching ? refetchUnreadCounts() : Promise.resolve(null),
        ]);
        if (!active) return;

        if (countRes?.data) {
          await syncAppBadgeCount(countRes.data.total);
          await setPrefItem(STORAGE_KEYS.LAST_NOTIFIED_UNREAD_COUNT, String(countRes.data.total));
        }

        const latestId = listRes?.data?.pages[0]?.items[0]?.id ?? data?.pages[0]?.items[0]?.id;
        if (latestId) {
          const prevRaw = await getPrefItem(STORAGE_KEYS.LAST_NOTIFIED_ID);
          const prevId = prevRaw ? Number(prevRaw) : 0;
          if (!Number.isFinite(prevId) || latestId > prevId) {
            await setPrefItem(STORAGE_KEYS.LAST_NOTIFIED_ID, String(latestId));
          }
        }
      })();

      return () => {
        active = false;
      };
    }, [
      data,
      hasWebSession,
      isAuthenticated,
      isHydrated,
      queryClient,
      refetch,
      refetchUnreadCounts,
    ]),
  );

  const allNotifications = useMemo<NotificationItem[]>(() => {
    const firstPage = data?.pages[0];
    const rawItems =
      firstPage?.accountKey && firstPage.accountKey !== accountKey ? [] : (firstPage?.items ?? []);
    const seen = new Set<number>();
    return rawItems.filter((item) => {
      if (seen.has(item.id)) return false;
      if (isUserBlocked(item.actorUsername)) return false;
      if (item.topicId && isTopicHidden(item.topicId)) return false;
      seen.add(item.id);
      return true;
    });
  }, [accountKey, data, isUserBlocked, isTopicHidden]);

  const grouped = useMemo<Record<NotificationTabCategory, NotificationItem[]>>(
    () => ({
      reply: allNotifications.filter((n) => matchesTab(n, 'reply')),
      atMe: allNotifications.filter((n) => matchesTab(n, 'atMe')),
      message: combineMessageConversations(
        allNotifications.filter((n) => matchesTab(n, 'message')),
        cachedConversations.filter((n) => !isUserBlocked(n.actorUsername)),
      ),
    }),
    [allNotifications, cachedConversations, isUserBlocked],
  );

  const loadedUnreadByTab = useMemo<Record<NotificationTabCategory, number>>(
    () => ({
      reply: grouped.reply.filter((n) => n.isUnread).length,
      atMe: grouped.atMe.filter((n) => n.isUnread).length,
      message: grouped.message.filter((n) => n.isUnread).length,
    }),
    [grouped],
  );

  const tabUnreadCounts = useMemo<Record<NotificationTabCategory, number>>(
    () => ({
      reply: unreadCounts ? unreadCounts.reply : loadedUnreadByTab.reply,
      atMe: unreadCounts ? unreadCounts.atMe : loadedUnreadByTab.atMe,
      message: unreadCounts ? unreadCounts.message : loadedUnreadByTab.message,
    }),
    [unreadCounts, loadedUnreadByTab],
  );

  const totalUnreadCount = unreadCounts
    ? unreadCounts.total
    : loadedUnreadByTab.reply + loadedUnreadByTab.atMe + loadedUnreadByTab.message;

  const handleMarkOneRead = useCallback(
    (item: NotificationItem) => {
      if (!item.isUnread) return;
      markOneMutation.mutate(item, {
        onError: (err) => {
          toastError('标记已读失败', err instanceof Error ? err.message : '请稍后重试');
        },
      });
    },
    [markOneMutation],
  );

  const handleMarkAllRead = useCallback(
    (scope: NotificationTabCategory | 'all' = 'all') => {
      if (markAllMutation.isPending) return;
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      markAllMutation.mutate(scope, {
        onSuccess: () => {
          if (scope === 'all') {
            void syncAppBadgeCount(0);
            void setPrefItem(STORAGE_KEYS.LAST_NOTIFIED_UNREAD_COUNT, '0');
          }
          toastSuccess('已标为已读', {
            iosIcon: 'checkmark.circle.fill',
            iosIconColor: colors.brand,
          });
        },
        onError: (err) => {
          toastError('标记已读失败', err instanceof Error ? err.message : '请稍后重试');
        },
      });
    },
    [colors.brand, markAllMutation],
  );

  const handlePressItem = useCallback(
    (item: NotificationItem) => {
      if (isDrawerGestureBlockingTap()) return;
      if (item.isUnread && item.tab !== 'message') {
        markOneMutation.mutate(item);
      }
      if (item.topicId) {
        openTopic(item.topicId, { floor: item.floor });
        return;
      }
      if (item.tab === 'message') {
        if (item.actorUid) {
          if (item.isUnread) {
            markOneMutation.mutate(item);
          }
          router.push({
            pathname: '/message/[uid]',
            params: { uid: String(item.actorUid), name: item.actorUsername },
          });
        } else {
          router.push({
            pathname: '/in-app-browser',
            params: { url: 'https://www.nodeseek.com/notification#/message?mode=list' },
          });
        }
      }
    },
    [markOneMutation, openTopic],
  );

  const handleRefresh = useCallback(async () => {
    const tasks: Promise<unknown>[] = [refetch()];
    if (hasWebSession) {
      tasks.push(refetchUnreadCounts());
    }
    const [listResult] = await Promise.allSettled(tasks);
    return listResult;
  }, [hasWebSession, refetch, refetchUnreadCounts]);

  const { refreshControl, refreshing, feedback, clearFeedback } = usePullToRefresh({
    onRefresh: handleRefresh,
    getItemIds: () => extractQueryDataIds(data),
  });

  const renderTabBar = useCallback(
    (props: TabBarRenderProps) => <CategoryChipTabBar {...props} equalDistribution />,
    [],
  );

  if (!isAuthenticated) {
    return (
      <SafeScreen>
        <Stack.Screen options={{ title: '消息', headerBackButtonDisplayMode: 'minimal' }} />
        <EmptyState
          icon="notifications-off-outline"
          title="登录后查看提醒"
          description="完成 NodeSeek 登录后即可接收 @提及、主题回复与站内私信提醒。"
          actionLabel="登录 NodeSeek"
          onAction={() => router.push('/web-signin')}
        />
      </SafeScreen>
    );
  }

  const tabsBody = !hasVisited ? (
    <EmptyState loading title="正在加载提醒..." />
  ) : (
    <Tabs.Container
      lazy
      renderTabBar={renderTabBar}
      headerBackgroundColor={colors.card}
      headerContainerStyle={[styles.headerContainer, { backgroundColor: colors.card }]}
      onTabChange={() => {
        void Haptics.selectionAsync();
        scheduleTabBarScrollSync();
      }}
    >
      {NOTIFICATION_TABS.map((tab) => {
        const items = grouped[tab.key];
        const tabUnread = tabUnreadCounts[tab.key];
        const olderUnreadCount = Math.max(0, tabUnread - loadedUnreadByTab[tab.key]);
        const tabLabel = tabUnread > 0 ? `${tab.label} (${tabUnread})` : tab.label;
        const tabFailed = Boolean(error) || Boolean(data?.pages[0]?.failedTabs?.includes(tab.key));

        return (
          <Tabs.Tab key={tab.key} name={tab.key} label={tabLabel}>
            <TabLegendList
              data={items}
              extraData={`${tabUnread}:${selectedTopicId ?? ''}`}
              keyExtractor={(item) => String(item.id)}
              estimatedItemSize={viewMode === 'card' ? 84 : 76}
              recycleItems
              style={{ backgroundColor: colors.canvas }}
              contentContainerStyle={[
                viewMode === 'card' ? styles.cardListContent : styles.classicListContent,
                { paddingBottom: insets.bottom + spacing.lg },
              ]}
              refreshControl={refreshControl}
              ListHeaderComponent={
                <>
                  {tab.key === 'message' && messageCache.error ? (
                    <View style={[styles.olderUnreadBanner, { borderColor: colors.alert }]}>
                      <Text style={[typography.metadata, { color: colors.alert }]}>
                        本地私信列表缓存读取失败，服务器最近会话不受影响
                      </Text>
                    </View>
                  ) : null}
                  {tabFailed && items.length > 0 ? (
                    <Pressable
                      onPress={() => void handleRefresh()}
                      style={[styles.olderUnreadBanner, { borderColor: colors.alert }]}
                    >
                      <Text style={[typography.metadata, { color: colors.alert }]}>
                        本栏刷新失败，当前显示的是已有数据 · 点击重试
                      </Text>
                    </Pressable>
                  ) : null}
                  {olderUnreadCount > 0 && !tabFailed ? (
                    <View
                      style={[
                        styles.olderUnreadBanner,
                        {
                          backgroundColor: `${colors.brand}14`,
                          borderColor: `${colors.brand}35`,
                        },
                      ]}
                    >
                      <Ionicons name="mail-unread-outline" size={16} color={colors.brand} />
                      <Text
                        style={[
                          typography.metadata,
                          styles.olderUnreadText,
                          { color: colors.textPrimary },
                        ]}
                      >
                        还有 {olderUnreadCount} 条未读{tab.label}未显示在列表中
                      </Text>
                      <Pressable
                        hitSlop={8}
                        disabled={markAllMutation.isPending}
                        onPress={() => handleMarkAllRead(tab.key)}
                        style={({ pressed }) => [
                          styles.olderUnreadBtn,
                          {
                            backgroundColor: colors.brand,
                            opacity: pressed || markAllMutation.isPending ? 0.7 : 1,
                          },
                        ]}
                      >
                        <Text style={styles.olderUnreadBtnText} allowFontScaling={false}>
                          本栏已读
                        </Text>
                      </Pressable>
                    </View>
                  ) : null}
                </>
              }
              renderItem={({ item }) => (
                <NotificationRow
                  item={item}
                  onPress={handlePressItem}
                  onMarkRead={handleMarkOneRead}
                  selected={isTopicSelected(selectedTopicId, item.topicId)}
                />
              )}
              ListEmptyComponent={
                (!hasVisited || isLoading) && !data ? (
                  <EmptyState loading title="正在加载提醒..." />
                ) : tabFailed ? (
                  <EmptyState
                    icon="cloud-offline-outline"
                    title={`加载${tab.label}失败`}
                    description={
                      error instanceof Error ? error.message : '请检查网络或登录状态后重试'
                    }
                    actionLabel="重试"
                    onAction={() => void handleRefresh()}
                  />
                ) : (
                  <EmptyState
                    icon="checkmark-done-outline"
                    title="暂无提醒"
                    description={`暂无${tab.label}提醒`}
                  />
                )
              }
              ListFooterComponent={
                <ListFooter
                  isLoadingMore={false}
                  hasMore={false}
                  hasItems={items.length > 0 && !tabFailed}
                  endLabel={
                    tab.key === 'message' && items.some((item) => item.isCachedConversation)
                      ? '包含本地缓存会话'
                      : '仅显示接口返回的最近消息'
                  }
                />
              }
            />
            <RefreshFeedbackPill
              refreshing={refreshing}
              feedback={feedback}
              onHidden={clearFeedback}
              followCollapsibleHeader
            />
          </Tabs.Tab>
        );
      })}
    </Tabs.Container>
  );

  return (
    <SafeScreen>
      <Stack.Screen options={{ title: '消息', headerBackButtonDisplayMode: 'minimal' }} />
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Button
          icon="envelope.open"
          accessibilityLabel="全部标为已读"
          disabled={totalUnreadCount === 0 || markAllMutation.isPending}
          onPress={() => handleMarkAllRead('all')}
        >
          全部已读
        </Stack.Toolbar.Button>
      </Stack.Toolbar>

      {splitPane.isSplitMode ? (
        <SplitLayout
          leftWidth={getSplitLeftPaneWidth(splitPane.width, LIST_SPLIT_PANE_WIDTH)}
          left={tabsBody}
          right={<SplitTopicPane selection={splitPane.selection} placeholder="notifications" />}
        />
      ) : (
        tabsBody
      )}
    </SafeScreen>
  );
}

const styles = StyleSheet.create({
  headerContainer: {
    shadowOpacity: 0,
    elevation: 0,
  },
  tabLabel: {
    fontSize: 13.5,
    fontWeight: '600',
  },
  cardListContent: {
    paddingTop: spacing.xs,
  },
  classicListContent: {
    paddingTop: 0,
  },
  olderUnreadBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: spacing.sm,
    marginTop: spacing.xs,
    marginBottom: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: 9,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  olderUnreadText: {
    flex: 1,
  },
  olderUnreadBtn: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.pill,
  },
  olderUnreadBtnText: {
    color: '#FFFFFF',
    fontSize: 11.5,
    fontWeight: '600',
  },
});
