import {
  Button,
  ContentUnavailableView,
  Form,
  HStack,
  Host,
  Section,
  Spacer,
  SwipeActions,
  Text,
  VStack,
} from '@expo/ui/swift-ui';
import { font, foregroundStyle, lineLimit, tint } from '@expo/ui/swift-ui/modifiers';
import * as Haptics from 'expo-haptics';
import { Stack } from 'expo-router';
import React from 'react';
import { Alert, StyleSheet } from 'react-native';

import { SafeScreen } from '@/components/SafeScreen';
import { SettingsIcon } from '@/components/settings/SettingsRows';
import { useModeration } from '@/store/ModerationProvider';
import { useAppTheme } from '@/theme/ThemeProvider';
import { formatDate } from '@/utils/format';
import { toastSuccess } from '@/utils/toast';

export function NativeModerationScreen() {
  const { colors } = useAppTheme();
  const {
    blockedUsers,
    hiddenTopics,
    hiddenReplyIds,
    unblockUser,
    unhideTopic,
    clearAllModeration,
  } = useModeration();

  const hasAny = blockedUsers.length > 0 || hiddenTopics.length > 0 || hiddenReplyIds.length > 0;

  const handleClearAll = () => {
    Alert.alert('清空全部屏蔽记录', '确定解除所有已屏蔽用户、已隐藏主题和回复吗？', [
      { text: '取消', style: 'cancel' },
      {
        text: '确认清空',
        style: 'destructive',
        onPress: async () => {
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          await clearAllModeration();
          toastSuccess('已清空全部屏蔽记录');
        },
      },
    ]);
  };

  const handleUnblock = async (username: string) => {
    void Haptics.selectionAsync();
    await unblockUser(username);
    toastSuccess(`已取消屏蔽 @${username}`);
  };

  const handleUnhideTopic = async (topicId: number) => {
    void Haptics.selectionAsync();
    await unhideTopic(topicId);
    toastSuccess('已恢复显示该主题');
  };

  return (
    <SafeScreen>
      <Stack.Screen options={{ title: '屏蔽管理' }} />
      <Host style={styles.host} colorScheme={colors.isDark ? 'dark' : 'light'}>
        {!hasAny ? (
          <ContentUnavailableView
            title="暂无屏蔽记录"
            systemImage="checkmark.shield"
            description="在主题详情、回复或用户主页中，你可以随时举报不当内容或屏蔽指定用户。"
          />
        ) : (
          <Form modifiers={[tint(colors.brand)]}>
            {blockedUsers.length > 0 ? (
              <Section
                title={`已屏蔽用户 (${blockedUsers.length})`}
                footer={
                  <Text
                    modifiers={[
                      font({ textStyle: 'footnote' }),
                      foregroundStyle({ type: 'hierarchical', style: 'secondary' }),
                    ]}
                  >
                    向左滑动或点击右侧按钮即可解除屏蔽。
                  </Text>
                }
              >
                {blockedUsers.map((item) => (
                  <SwipeActions key={item.username.toLowerCase()}>
                    <HStack spacing={12}>
                      <SettingsIcon systemName="person.crop.circle.badge.xmark" color="red" />
                      <VStack alignment="leading" spacing={2}>
                        <Text
                          modifiers={[
                            font({ weight: 'semibold' }),
                            foregroundStyle({ type: 'hierarchical', style: 'primary' }),
                          ]}
                        >
                          {`@${item.username}`}
                        </Text>
                        <Text
                          modifiers={[
                            font({ textStyle: 'caption' }),
                            foregroundStyle({ type: 'hierarchical', style: 'secondary' }),
                          ]}
                        >
                          {`屏蔽于 ${formatDate(Math.floor(item.blockedAt / 1000))}`}
                        </Text>
                      </VStack>
                      <Spacer />
                      <Button
                        label="解除"
                        onPress={() => void handleUnblock(item.username)}
                      />
                    </HStack>
                    <SwipeActions.Actions edge="trailing">
                      <Button
                        role="destructive"
                        label="解除屏蔽"
                        onPress={() => void handleUnblock(item.username)}
                      />
                    </SwipeActions.Actions>
                  </SwipeActions>
                ))}
              </Section>
            ) : null}

            {hiddenTopics.length > 0 ? (
              <Section title={`已隐藏主题 (${hiddenTopics.length})`}>
                {hiddenTopics.map((item) => (
                  <SwipeActions key={item.id}>
                    <HStack spacing={12}>
                      <SettingsIcon systemName="eye.slash.fill" color="orange" />
                      <VStack alignment="leading" spacing={2}>
                        <Text
                          modifiers={[
                            foregroundStyle({ type: 'hierarchical', style: 'primary' }),
                            lineLimit(2),
                          ]}
                        >
                          {item.title || `主题 #${item.id}`}
                        </Text>
                        <Text
                          modifiers={[
                            font({ textStyle: 'caption' }),
                            foregroundStyle({ type: 'hierarchical', style: 'secondary' }),
                          ]}
                        >
                          {`#${item.id} · 隐藏于 ${formatDate(Math.floor(item.hiddenAt / 1000))}`}
                        </Text>
                      </VStack>
                      <Spacer />
                      <Button
                        label="恢复"
                        onPress={() => void handleUnhideTopic(item.id)}
                      />
                    </HStack>
                    <SwipeActions.Actions edge="trailing">
                      <Button
                        label="恢复显示"
                        onPress={() => void handleUnhideTopic(item.id)}
                      />
                    </SwipeActions.Actions>
                  </SwipeActions>
                ))}
              </Section>
            ) : null}

            {hiddenReplyIds.length > 0 ? (
              <Section title="已隐藏回复">
                <HStack spacing={12}>
                  <SettingsIcon systemName="bubble.left.and.exclamationmark.bubble.right.fill" color="gray" />
                  <Text
                    modifiers={[
                      foregroundStyle({ type: 'hierarchical', style: 'secondary' }),
                    ]}
                  >
                    {`已隐藏 ${hiddenReplyIds.length} 条已举报回复`}
                  </Text>
                  <Spacer />
                </HStack>
              </Section>
            ) : null}

            <Section>
              <Button role="destructive" onPress={handleClearAll}>
                <HStack spacing={12}>
                  <SettingsIcon systemName="trash.fill" color="red" />
                  <Text modifiers={[foregroundStyle('#FF3B30')]}>清空全部屏蔽记录</Text>
                  <Spacer />
                </HStack>
              </Button>
            </Section>
          </Form>
        )}
      </Host>
    </SafeScreen>
  );
}

const styles = StyleSheet.create({
  host: {
    flex: 1,
  },
});
