import Ionicons from '@react-native-vector-icons/ionicons';
import { useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import React, { useCallback, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import ReanimatedSwipeable, {
  type SwipeableMethods,
} from 'react-native-gesture-handler/ReanimatedSwipeable';

import { queryKeys, topics as topicsApi, type TopicActionState } from '@/api';
import { TopicCard } from '@/components/TopicCard';
import { useAuth } from '@/store/AuthProvider';
import { useBrowsingHistoryActions, useIsTopicRead } from '@/store/BrowsingHistoryProvider';
import { useDevicePrefs } from '@/store/devicePrefs';
import { useReadLater } from '@/store/readLater';
import { useAppTheme } from '@/theme/ThemeProvider';
import { radius, spacing } from '@/theme/tokens';
import { toastError, toastSuccess } from '@/utils/toast';

type TopicCardProps = React.ComponentProps<typeof TopicCard>;

const ACTION_WIDTH = 74;

interface SwipeAction {
  key: string;
  label: string;
  symbol: SFSymbol;
  icon: React.ComponentProps<typeof Ionicons>['name'];
  color: string;
  onPress: () => void;
}

/**
 * 列表卡片左滑操作：稍后阅读 / 收藏 / 标为已读。
 * 只响应向左滑（从右侧拉出操作），向右滑完全不拦截，留给侧边栏和返回手势；
 * 需要至少横向拖动 24pt 才会激活，减少和首页左右切换分类的冲突。可以在设置里关闭。
 */
export function SwipeableTopicCard(props: TopicCardProps) {
  const { listSwipeActions } = useDevicePrefs();
  if (!listSwipeActions || Platform.OS === 'web') {
    return <TopicCard {...props} />;
  }
  return <SwipeableTopicCardInner key={props.topic.id} {...props} />;
}

function SwipeableTopicCardInner(props: TopicCardProps) {
  const { topic } = props;
  const { viewMode } = useAppTheme();
  const swipeRef = useRef<SwipeableMethods | null>(null);
  const queryClient = useQueryClient();
  const { hasWebSession } = useAuth();
  const { isInReadLater, toggle } = useReadLater();
  const { recordTopicView } = useBrowsingHistoryActions();
  const isRead = useIsTopicRead(topic.id);
  const inReadLater = isInReadLater(topic.id);

  const close = useCallback(() => swipeRef.current?.close(), []);

  const handleReadLater = useCallback(() => {
    close();
    const added = toggle(topic);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    toastSuccess(added ? '已加入稍后阅读' : '已移出稍后阅读');
  }, [close, toggle, topic]);

  const actionStateKey = queryKeys.topicActionState(topic.id);
  const cachedActionState = queryClient.getQueryData<TopicActionState>(actionStateKey);
  const isCollected = cachedActionState?.isCollected ?? false;

  const handleFavorite = useCallback(async () => {
    close();
    if (!hasWebSession) {
      toastError('收藏需要先登录 NodeSeek');
      return;
    }
    const currentlyCollected =
      queryClient.getQueryData<TopicActionState>(actionStateKey)?.isCollected ?? false;
    try {
      const nextCollected = await topicsApi.toggleFavorite(topic.id, currentlyCollected);
      queryClient.setQueryData<TopicActionState>(actionStateKey, (prev) => ({
        isCollected: nextCollected,
        isThanked: prev?.isThanked ?? false,
        thankedReplyIds: prev?.thankedReplyIds ?? [],
        replyThanksMap: prev?.replyThanksMap ?? {},
        once: prev?.once,
        mainCommentId: prev?.mainCommentId,
      }));
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      toastSuccess(nextCollected ? '已收藏主题' : '已取消收藏');
    } catch (err) {
      toastError(
        currentlyCollected ? '取消收藏失败' : '收藏失败',
        err instanceof Error ? err.message : undefined,
      );
    } finally {
      void queryClient.invalidateQueries({ queryKey: actionStateKey });
      void queryClient.invalidateQueries({ queryKey: queryKeys.favoriteTopics() });
    }
  }, [actionStateKey, close, hasWebSession, queryClient, topic.id]);

  const handleMarkRead = useCallback(() => {
    close();
    recordTopicView(topic);
    void Haptics.selectionAsync();
  }, [close, recordTopicView, topic]);

  const actions: SwipeAction[] = [
    {
      key: 'later',
      label: inReadLater ? '移出待读' : '稍后阅读',
      symbol: inReadLater ? 'bookmark.slash.fill' : 'bookmark.fill',
      icon: inReadLater ? 'bookmark' : 'bookmark-outline',
      color: '#FF9500',
      onPress: handleReadLater,
    },
    {
      key: 'favorite',
      label: isCollected ? '取消收藏' : '收藏',
      symbol: isCollected ? 'star.slash.fill' : 'star.fill',
      icon: isCollected ? 'star-outline' : 'star',
      color: '#FFCC00',
      onPress: () => void handleFavorite(),
    },
    ...(isRead
      ? []
      : [
          {
            key: 'read',
            label: '标为已读',
            symbol: 'checkmark.circle.fill',
            icon: 'checkmark-circle',
            color: '#007AFF',
            onPress: handleMarkRead,
          } satisfies SwipeAction,
        ]),
  ];

  // 操作按钮只在开始左滑后才渲染：手势库会一直把它们铺在卡片下面，
  // 卡片有外边距和圆角，不这样处理时按钮颜色会从卡片缝隙里露出来。
  const [actionsMounted, setActionsMounted] = useState(false);
  const isCardMode = viewMode === 'card';

  return (
    <ReanimatedSwipeable
      ref={swipeRef}
      onSwipeableOpenStartDrag={() => setActionsMounted(true)}
      onSwipeableClose={() => setActionsMounted(false)}
      friction={1.35}
      rightThreshold={ACTION_WIDTH / 2}
      overshootRight={false}
      dragOffsetFromRight={-10}
      dragOffsetFromLeft={10000}
      onSwipeableWillOpen={() => void Haptics.selectionAsync()}
      renderRightActions={() => (
        <View
          style={[
            styles.actions,
            isCardMode ? styles.actionsCard : null,
            { width: ACTION_WIDTH * actions.length },
          ]}
        >
          {actionsMounted
            ? actions.map((action) => (
                <Pressable
                  key={action.key}
                  onPress={action.onPress}
                  accessibilityRole="button"
                  accessibilityLabel={action.label}
                  style={({ pressed }) => [
                    styles.action,
                    { backgroundColor: action.color, opacity: pressed ? 0.8 : 1 },
                  ]}
                >
                  {Platform.OS === 'ios' ? (
                    <SymbolView name={action.symbol} size={20} tintColor="#FFFFFF" />
                  ) : (
                    <Ionicons name={action.icon} size={20} color="#FFFFFF" />
                  )}
                  <Text style={styles.actionText} numberOfLines={1}>
                    {action.label}
                  </Text>
                </Pressable>
              ))
            : null}
        </View>
      )}
    >
      <TopicCard {...props} />
    </ReanimatedSwipeable>
  );
}

const styles = StyleSheet.create({
  actions: {
    flexDirection: 'row',
    overflow: 'hidden',
  },
  actionsCard: {
    marginVertical: spacing.xs,
    marginRight: spacing.lg,
    borderRadius: radius.card,
  },
  action: {
    width: ACTION_WIDTH,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  actionText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '600',
  },
});
