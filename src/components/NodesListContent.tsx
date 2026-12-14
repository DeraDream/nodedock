import Ionicons from '@react-native-vector-icons/ionicons';
import { LegendList } from '@legendapp/list/react-native';
import * as Haptics from 'expo-haptics';
import { router, Stack } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAllNodes, type NodeSummary } from '@/api';
import { EmptyState } from '@/components/EmptyState';
import { FilterPills, type FilterPillOption } from '@/components/FilterPills';
import { ListFooter } from '@/components/ListFooter';
import { NodeRow } from '@/components/NodeRow';
import { SafeScreen } from '@/components/SafeScreen';
import { usePullToRefresh } from '@/hooks/usePullToRefresh';
import { useAppTheme } from '@/theme/ThemeProvider';
import { radius, spacing } from '@/theme/tokens';
import { isDrawerGestureBlockingTap } from '@/utils/drawerGestureGuard';
import { scheduleTabBarScrollSync } from '@/utils/tabBarScrollSync';

type NodeSeekBoardGroupKey = 'all' | 'discuss' | 'tech' | 'market' | 'community';

const NODESEEK_BOARD_GROUPS: FilterPillOption[] = [
  { key: 'all', label: '全部版块' },
  { key: 'discuss', label: '综合交流' },
  { key: 'tech', label: '技术测评' },
  { key: 'market', label: '情报交易' },
  { key: 'community', label: '站内专区' },
];

const GROUP_BOARD_SLUGS: Record<Exclude<NodeSeekBoardGroupKey, 'all'>, Set<string>> = {
  discuss: new Set(['daily', 'life', 'photo-share', 'award']),
  tech: new Set(['tech', 'dev', 'review']),
  market: new Set(['info', 'trade', 'carpool', 'promotion', 'expose']),
  community: new Set(['inside', 'sandbox', 'meaningless']),
};

const NODES_PAGE_SIZE = 30;

interface NodesListContentProps {
  mode?: 'screen' | 'split-primary';
  selectedNodeName?: string | null;
  onSelectNode?: (node: NodeSummary) => void;
}

export function NodesListContent({
  mode = 'screen',
  selectedNodeName = null,
  onSelectNode,
}: NodesListContentProps) {
  const isSplitPrimary = mode === 'split-primary';
  const { colors, typography } = useAppTheme();
  const insets = useSafeAreaInsets();
  const [category, setCategory] = useState<NodeSeekBoardGroupKey>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [visibleCount, setVisibleCount] = useState(NODES_PAGE_SIZE);

  const { data: allNodes = [], isLoading, error, refetch } = useAllNodes();

  const trimmedQuery = searchQuery.trim().toLowerCase();

  const handleSearchChange = useCallback((text: string) => {
    setSearchQuery(text);
    setVisibleCount(NODES_PAGE_SIZE);
  }, []);

  const handleSelectCategory = useCallback(
    (key: string) => {
      setCategory(key as NodeSeekBoardGroupKey);
      setVisibleCount(NODES_PAGE_SIZE);
      if (!isSplitPrimary) {
        scheduleTabBarScrollSync();
      }
    },
    [isSplitPrimary],
  );

  const displayedNodes = useMemo<NodeSummary[]>(() => {
    if (trimmedQuery.length > 0) {
      return allNodes.filter(
        (node) =>
          node.title.toLowerCase().includes(trimmedQuery) ||
          node.name.toLowerCase().includes(trimmedQuery) ||
          Boolean(node.header && node.header.toLowerCase().includes(trimmedQuery)),
      );
    }

    if (category === 'all') {
      return allNodes;
    }

    const groupSet = GROUP_BOARD_SLUGS[category];
    return allNodes.filter((node) => groupSet.has(node.name.toLowerCase()));
  }, [allNodes, category, trimmedQuery]);

  const visibleNodes = useMemo(
    () => displayedNodes.slice(0, visibleCount),
    [displayedNodes, visibleCount],
  );
  const hasMoreNodes = visibleNodes.length < displayedNodes.length;

  const hadVisibleNodesRef = useRef(visibleNodes.length > 0);
  useEffect(() => {
    const hasNodes = visibleNodes.length > 0;
    if (!isSplitPrimary && hasNodes && !hadVisibleNodesRef.current) {
      scheduleTabBarScrollSync();
    }
    hadVisibleNodesRef.current = hasNodes;
  }, [isSplitPrimary, visibleNodes.length]);

  const handleLoadMore = useCallback(() => {
    if (hasMoreNodes) {
      setVisibleCount((prev) => prev + NODES_PAGE_SIZE);
    }
  }, [hasMoreNodes]);

  const handleRefresh = useCallback(async () => {
    setVisibleCount(NODES_PAGE_SIZE);
    await refetch();
  }, [refetch]);

  const { refreshControl } = usePullToRefresh({ onRefresh: handleRefresh });

  const handleOpenNode = useCallback(
    (node: NodeSummary) => {
      if (isDrawerGestureBlockingTap()) return;
      void Haptics.selectionAsync();
      if (isSplitPrimary && onSelectNode) {
        onSelectNode(node);
        return;
      }
      router.push({ pathname: '/node/[name]', params: { name: node.name } });
    },
    [isSplitPrimary, onSelectNode],
  );

  const activeSelectedNode = isSplitPrimary ? selectedNodeName : null;
  const useNativeIosSearchBar = !isSplitPrimary && Platform.OS === 'ios';

  const filterHeader =
    trimmedQuery.length === 0 ? (
      <FilterPills
        options={NODESEEK_BOARD_GROUPS}
        selectedKey={category}
        onSelect={handleSelectCategory}
      />
    ) : null;

  const body = (
    <>
      {/* Custom Search Bar (Split mode or Android) */}
      {!useNativeIosSearchBar ? (
        <>
          <View
            style={[
              styles.searchContainer,
              { backgroundColor: colors.card, borderBottomColor: colors.divider },
            ]}
          >
            <View style={[styles.searchBox, { backgroundColor: colors.surface2 }]}>
              <Ionicons name="search" size={16} color={colors.textTertiary} />
              <TextInput
                value={searchQuery}
                onChangeText={handleSearchChange}
                placeholder="搜索版块名称或标识（如 日常 / trade / dev）..."
                placeholderTextColor={colors.textTertiary}
                autoCapitalize="none"
                autoCorrect={false}
                returnKeyType="search"
                style={[styles.searchInput, { color: colors.textPrimary }]}
              />
              {searchQuery.length > 0 ? (
                <Pressable hitSlop={8} onPress={() => handleSearchChange('')}>
                  <Ionicons name="close-circle" size={16} color={colors.textTertiary} />
                </Pressable>
              ) : null}
            </View>
          </View>
          {filterHeader}
        </>
      ) : null}

      {isLoading && allNodes.length === 0 ? (
        <EmptyState loading title="正在加载版块列表..." />
      ) : error && allNodes.length === 0 ? (
        <EmptyState
          icon="cloud-offline-outline"
          title="加载版块失败"
          description={error instanceof Error ? error.message : '请检查网络后重试'}
          actionLabel="重试"
          onAction={() => void refetch()}
        />
      ) : (
        <LegendList
          data={visibleNodes}
          extraData={activeSelectedNode}
          keyExtractor={(item) => item.name}
          estimatedItemSize={64}
          recycleItems
          contentInsetAdjustmentBehavior={isSplitPrimary ? 'never' : 'automatic'}
          keyboardDismissMode="on-drag"
          contentContainerStyle={[
            styles.listContent,
            { paddingBottom: insets.bottom + spacing.xl },
          ]}
          refreshControl={refreshControl}
          onEndReached={handleLoadMore}
          onEndReachedThreshold={0.4}
          ListHeaderComponent={useNativeIosSearchBar ? filterHeader : undefined}
          ListFooterComponent={
            <ListFooter
              isLoadingMore={false}
              hasMore={hasMoreNodes}
              hasItems={visibleNodes.length > 0}
              endLabel="已显示全部版块"
            />
          }
          renderItem={({ item }) => (
            <NodeRow
              node={item}
              selected={activeSelectedNode === item.name}
              onPress={handleOpenNode}
            />
          )}
          ListEmptyComponent={
            <EmptyState
              icon="search-outline"
              title="未找到匹配的版块"
              description={
                trimmedQuery.length > 0
                  ? `没有找到包含「${searchQuery.trim()}」的版块`
                  : '该分组下暂无版块'
              }
            />
          }
        />
      )}
    </>
  );

  if (isSplitPrimary) {
    return (
      <View style={[styles.splitContainer, { backgroundColor: colors.canvas }]}>
        <View
          style={[
            styles.splitHeader,
            {
              backgroundColor: colors.card,
              borderBottomColor: colors.divider,
            },
          ]}
        >
          <View style={styles.splitHeaderRow}>
            <Text style={[typography.navTitle, { color: colors.textPrimary }]}>节点</Text>
            {displayedNodes.length > 0 ? (
              <Text style={[typography.metadata, { color: colors.textTertiary }]}>
                {displayedNodes.length} 个版块
              </Text>
            ) : null}
          </View>
        </View>
        {body}
      </View>
    );
  }

  return (
    <SafeScreen>
      <Stack.Screen options={{ title: '节点' }} />
      {useNativeIosSearchBar ? (
        <Stack.SearchBar
          placeholder="搜索版块名称或标识（如 日常 / trade / dev）"
          cancelButtonText="取消"
          autoCapitalize="none"
          obscureBackground={false}
          hideWhenScrolling={false}
          onChangeText={(event) => {
            handleSearchChange(event.nativeEvent.text);
          }}
          onCancelButtonPress={() => {
            handleSearchChange('');
          }}
        />
      ) : null}
      {body}
    </SafeScreen>
  );
}

const styles = StyleSheet.create({
  splitContainer: {
    flex: 1,
  },
  splitHeader: {
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  splitHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 44,
    paddingHorizontal: spacing.lg,
  },
  searchContainer: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    height: 36,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    paddingVertical: 0,
  },
  listContent: {
    paddingBottom: spacing.xl,
  },
});
