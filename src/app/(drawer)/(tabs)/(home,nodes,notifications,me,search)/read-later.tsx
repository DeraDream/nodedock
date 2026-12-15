import { LegendList } from '@legendapp/list/react-native';
import * as Haptics from 'expo-haptics';
import { router, Stack } from 'expo-router';
import React, { useCallback } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { TopicSummary } from '@/api';
import { EmptyState } from '@/components/EmptyState';
import { ListFooter } from '@/components/ListFooter';
import { SafeScreen } from '@/components/SafeScreen';
import { TopicCard } from '@/components/TopicCard';
import { TopicListSkeleton } from '@/components/TopicListSkeleton';
import { useOpenTopic } from '@/hooks/useOpenTopic';
import { useReadLater } from '@/store/readLater';
import { useAppTheme } from '@/theme/ThemeProvider';
import { spacing, typography } from '@/theme/tokens';
import { formatRelativeTime } from '@/utils/format';
import { showActionMenu } from '@/utils/moderationActions';
import { toastSuccess } from '@/utils/toast';

export default function ReadLaterScreen() {
  const { colors, viewMode } = useAppTheme();
  const { items, isLoaded, remove, clear } = useReadLater();
  const insets = useSafeAreaInsets();
  const openTopic = useOpenTopic();

  // 打开后自动移出待读列表
  const handleOpenTopic = useCallback(
    (topic: TopicSummary) => {
      openTopic(topic);
      remove(topic.id);
    },
    [openTopic, remove],
  );

  const handleLongPress = useCallback(
    (topic: TopicSummary) => {
      showActionMenu(topic.title, undefined, [
        { label: '打开主题', onPress: () => handleOpenTopic(topic) },
        {
          label: '移出稍后阅读',
          destructive: true,
          onPress: () => {
            remove(topic.id);
            toastSuccess('已移出稍后阅读');
          },
        },
      ]);
    },
    [handleOpenTopic, remove],
  );

  const handleConfirmClear = useCallback(() => {
    if (items.length === 0) return;
    void Haptics.selectionAsync();
    Alert.alert('清空稍后阅读', `确定移除全部 ${items.length} 个待读主题吗？`, [
      { text: '取消', style: 'cancel' },
      {
        text: '清空',
        style: 'destructive',
        onPress: () => {
          clear();
          toastSuccess('已清空稍后阅读');
        },
      },
    ]);
  }, [items.length, clear]);

  return (
    <SafeScreen>
      <Stack.Screen options={{ title: '稍后阅读' }} />
      {items.length > 0 ? (
        <Stack.Toolbar placement="right">
          <Stack.Toolbar.Button icon="trash" onPress={handleConfirmClear}>
            清空
          </Stack.Toolbar.Button>
        </Stack.Toolbar>
      ) : null}

      <LegendList
        data={items}
        keyExtractor={(item) => String(item.id)}
        recycleItems
        estimatedItemSize={viewMode === 'card' ? 104 : 76}
        style={{ flex: 1, backgroundColor: colors.canvas }}
        contentContainerStyle={[
          viewMode === 'card' ? styles.cardListContent : styles.classicListContent,
          { paddingBottom: insets.bottom + spacing.xl },
        ]}
        ListHeaderComponent={
          items.length > 0 ? (
            <View style={styles.summaryBar}>
              <Text style={[typography.metadata, { color: colors.textTertiary }]}>
                共 {items.length} 个 · 打开后自动移出 · 长按可移除
              </Text>
            </View>
          ) : null
        }
        renderItem={({ item }) => (
          <TopicCard
            topic={item}
            onPress={handleOpenTopic}
            onLongPress={handleLongPress}
            onPressNode={(name) => router.push({ pathname: '/node/[name]', params: { name } })}
            onPressMember={(username) =>
              router.push({ pathname: '/member/[username]', params: { username } })
            }
            showPreview={false}
            dimWhenRead={false}
            timestampLabel={`${formatRelativeTime(Math.floor(item.addedAt / 1000))}加入`}
          />
        )}
        ListEmptyComponent={
          !isLoaded ? (
            <TopicListSkeleton count={4} showPreview={false} />
          ) : (
            <EmptyState
              icon="bookmark-outline"
              title="没有待读主题"
              description="在首页或节点列表里向左滑动帖子，点「稍后阅读」即可加入"
            />
          )
        }
        ListFooterComponent={
          <ListFooter
            isLoadingMore={false}
            hasMore={false}
            hasItems={items.length > 0}
            endLabel="只保存在本机，最多 300 个"
          />
        }
      />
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
  summaryBar: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xs,
    paddingBottom: spacing.xs,
  },
});
