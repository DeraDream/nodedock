import { LegendList } from '@legendapp/list/react-native';
import * as Haptics from 'expo-haptics';
import { router, Stack } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { TopicSummary } from '@/api';
import { EmptyState } from '@/components/EmptyState';
import { ListFooter } from '@/components/ListFooter';
import { SafeScreen } from '@/components/SafeScreen';
import { SplitLayout } from '@/components/SplitLayout';
import { SplitTopicPane } from '@/components/SplitTopicPane';
import { TopicCard } from '@/components/TopicCard';
import { TopicListSkeleton } from '@/components/TopicListSkeleton';
import { useSplitOwnerKey, useSplitTopicPane } from '@/hooks/useSplitTopicPane';
import { useBrowsingHistory, type BrowsingHistoryItem } from '@/store/BrowsingHistoryProvider';
import { useAuth } from '@/store/AuthProvider';
import { useModeration } from '@/store/ModerationProvider';
import { useAppTheme } from '@/theme/ThemeProvider';
import { spacing, typography } from '@/theme/tokens';
import { formatViewedTime } from '@/utils/format';
import { historyDayKey, historyDayLabel } from '@/utils/historyView';
import { getSplitLeftPaneWidth, LIST_SPLIT_PANE_WIDTH } from '@/utils/splitLayout';
import { showActionMenu } from '@/utils/moderationActions';
import { toastSuccess } from '@/utils/toast';

export default function BrowsingHistoryScreen() {
  const { colors, viewMode } = useAppTheme();
  const { items, isLoaded, removeHistoryItem, restoreHistoryItem, clearHistory } =
    useBrowsingHistory();
  const { accountKey } = useAuth();
  const [query, setQuery] = useState('');
  const [undo, setUndo] = useState<{ item: BrowsingHistoryItem; account: string } | null>(null);

  useEffect(() => {
    if (!undo) return;
    const timer = setTimeout(() => setUndo(null), 5000);
    return () => clearTimeout(timer);
  }, [undo]);
  const { isTopicHidden, isUserBlocked } = useModeration();
  const insets = useSafeAreaInsets();

  const historyItems = useMemo<BrowsingHistoryItem[]>(
    () => items.filter((item) => !isTopicHidden(item.id) && !isUserBlocked(item.member?.username)),
    [items, isTopicHidden, isUserBlocked],
  );

  const visibleItems = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase();
    return normalized
      ? historyItems.filter((item) => item.title.toLocaleLowerCase().includes(normalized))
      : historyItems;
  }, [historyItems, query]);

  const splitPane = useSplitTopicPane(useSplitOwnerKey('history'));
  const { openTopic: handleOpenTopic, selectedTopicId } = splitPane;

  const handleOpenNode = useCallback((nodeName: string) => {
    router.push({ pathname: '/node/[name]', params: { name: nodeName } });
  }, []);

  const handleOpenMember = useCallback((username: string, uid?: number) => {
    router.push({
      pathname: '/member/[username]',
      params: { username, ...(uid ? { uid: String(uid) } : {}) },
    });
  }, []);

  const handleLongPressItem = useCallback(
    (topic: TopicSummary) => {
      showActionMenu(topic.title, undefined, [
        {
          label: '打开主题',
          onPress: () => handleOpenTopic(topic),
        },
        {
          label: '删除此条记录',
          destructive: true,
          onPress: () => {
            const item = historyItems.find((entry) => entry.id === topic.id);
            if (!item) return;
            removeHistoryItem(topic.id);
            setUndo({ item, account: accountKey });
          },
        },
      ]);
    },
    [accountKey, handleOpenTopic, historyItems, removeHistoryItem],
  );

  const handleConfirmClear = useCallback(() => {
    if (items.length === 0) return;
    void Haptics.selectionAsync();
    Alert.alert(
      '清空浏览历史',
      `确定要清空全部 ${items.length} 条本地浏览记录吗？${items.length > historyItems.length ? '其中包含被屏蔽的记录。' : ''}`,
      [
        { text: '取消', style: 'cancel' },
        {
          text: '确认清空',
          style: 'destructive',
          onPress: () => {
            setUndo(null);
            void clearHistory();
            toastSuccess('已清空浏览历史');
          },
        },
      ],
    );
  }, [historyItems.length, items.length, clearHistory]);

  const listBody = (
    <LegendList
      data={visibleItems}
      extraData={selectedTopicId}
      keyExtractor={(item) => String(item.id)}
      recycleItems
      estimatedItemSize={viewMode === 'card' ? 104 : 76}
      style={{ flex: 1, backgroundColor: colors.canvas }}
      contentContainerStyle={[
        viewMode === 'card' ? styles.cardListContent : styles.classicListContent,
        { paddingBottom: insets.bottom + spacing.xl },
      ]}
      ListHeaderComponent={
        <View>
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="搜索浏览历史标题"
            placeholderTextColor={colors.textTertiary}
            accessibilityLabel="搜索浏览历史标题"
            returnKeyType="search"
            style={[
              styles.searchInput,
              { backgroundColor: colors.surface2, color: colors.textPrimary },
            ]}
          />
          {historyItems.length > 0 ? (
            <View style={styles.summaryBar}>
              <Text
                style={[typography.metadata, { color: colors.textTertiary }]}
                maxFontSizeMultiplier={1.35}
              >
                {query.trim()
                  ? `找到 ${visibleItems.length} 条记录`
                  : `共 ${historyItems.length} 条记录 · 长按单条可删除`}
              </Text>
            </View>
          ) : null}
        </View>
      }
      renderItem={({ item, index }) => (
        <View>
          {index === 0 ||
          historyDayKey(visibleItems[index - 1].viewedAt) !== historyDayKey(item.viewedAt) ? (
            <Text style={[typography.metadata, styles.dayLabel, { color: colors.textSecondary }]}>
              {historyDayLabel(item.viewedAt)}
            </Text>
          ) : null}
          <TopicCard
            topic={item}
            selected={selectedTopicId === item.id}
            onPress={handleOpenTopic}
            onLongPress={handleLongPressItem}
            onPressNode={handleOpenNode}
            onPressMember={handleOpenMember}
            showPreview={false}
            dimWhenRead={false}
            timestampLabel={formatViewedTime(item.viewedAt)}
          />
        </View>
      )}
      ListEmptyComponent={
        !isLoaded ? (
          <TopicListSkeleton count={6} showPreview={false} />
        ) : (
          <EmptyState
            icon="time-outline"
            title={
              query.trim() && historyItems.length > 0
                ? '未找到匹配的浏览记录'
                : items.length > 0
                  ? '暂无可显示的浏览记录'
                  : '暂无浏览历史'
            }
            description={
              query.trim() && historyItems.length > 0
                ? '试试其他标题关键词'
                : items.length > 0
                  ? '现有记录已被屏蔽规则隐藏，可前往内容屏蔽查看设置。'
                  : '浏览过的主题会自动保存在本地，方便随时回看'
            }
            actionLabel={!historyItems.length && items.length > 0 ? '查看内容屏蔽' : undefined}
            onAction={
              !historyItems.length && items.length > 0
                ? () => router.push('/moderation')
                : undefined
            }
          />
        )
      }
      ListFooterComponent={
        <ListFooter
          isLoadingMore={false}
          hasMore={false}
          hasItems={visibleItems.length > 0}
          endLabel="仅保留最近 200 条浏览记录"
        />
      }
    />
  );

  return (
    <SafeScreen>
      <Stack.Screen options={{ title: '浏览历史' }} />
      {items.length > 0 ? (
        <Stack.Toolbar placement="right">
          <Stack.Toolbar.Button icon="trash" onPress={handleConfirmClear}>
            清空
          </Stack.Toolbar.Button>
        </Stack.Toolbar>
      ) : null}

      {splitPane.isSplitMode ? (
        <SplitLayout
          leftWidth={getSplitLeftPaneWidth(splitPane.width, LIST_SPLIT_PANE_WIDTH)}
          left={listBody}
          right={<SplitTopicPane selection={splitPane.selection} placeholder="history" />}
        />
      ) : (
        listBody
      )}
      {undo && undo.account === accountKey ? (
        <View
          style={[
            styles.undoBar,
            { backgroundColor: colors.surface2, bottom: insets.bottom + spacing.md },
          ]}
        >
          <Text style={{ color: colors.textPrimary, flex: 1 }}>已删除浏览记录</Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              restoreHistoryItem(undo.item);
              setUndo(null);
            }}
            hitSlop={8}
          >
            <Text style={{ color: colors.brand, fontWeight: '600' }}>撤销</Text>
          </Pressable>
        </View>
      ) : null}
    </SafeScreen>
  );
}

const styles = StyleSheet.create({
  cardListContent: {
    paddingVertical: spacing.sm,
    paddingBottom: spacing.xl,
  },
  classicListContent: {
    paddingBottom: spacing.xl,
  },
  searchInput: {
    marginHorizontal: spacing.lg,
    marginVertical: spacing.sm,
    borderRadius: 12,
    minHeight: 42,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  dayLabel: { paddingHorizontal: spacing.lg, paddingTop: spacing.md, paddingBottom: spacing.xs },
  undoBar: {
    position: 'absolute',
    left: spacing.lg,
    right: spacing.lg,
    padding: spacing.md,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
  },
  summaryBar: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xs,
    paddingBottom: spacing.xs,
  },
});
