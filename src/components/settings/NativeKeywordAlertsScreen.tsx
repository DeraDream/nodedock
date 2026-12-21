import {
  Button,
  Form,
  HStack,
  Host,
  Section,
  Spacer,
  SwipeActions,
  Text,
  Toggle,
  VStack,
} from '@expo/ui/swift-ui';
import { font, foregroundStyle, lineLimit, tint } from '@expo/ui/swift-ui/modifiers';
import * as Haptics from 'expo-haptics';
import { Stack } from 'expo-router';
import React, { useState } from 'react';
import { Alert, Linking, StyleSheet } from 'react-native';

import { NODESEEK_CATEGORIES } from '@/api';
import { SafeScreen } from '@/components/SafeScreen';
import {
  getIosNativeFormScreenOptions,
  SettingsIcon,
  SettingsIconTitle,
} from '@/components/settings/SettingsRows';
import { disableKeywordAlerts, enableKeywordAlerts } from '@/services/backgroundNotifications';
import {
  addKeywordAlertKeyword,
  removeKeywordAlertKeyword,
  saveKeywordAlertNodeScope,
  saveKeywordHighlight,
  useKeywordAlertSettings,
} from '@/store/keywordAlerts';
import { useAppTheme } from '@/theme/ThemeProvider';
import { MAX_KEYWORD_LENGTH, MAX_KEYWORDS } from '@/utils/keywordAlerts';
import { toastSuccess } from '@/utils/toast';

function Footnote({ children }: { children: string }) {
  return (
    <Text
      modifiers={[
        font({ textStyle: 'footnote' }),
        foregroundStyle({ type: 'hierarchical', style: 'secondary' }),
      ]}
    >
      {children}
    </Text>
  );
}

/** 设置 › 通知 › 关键词提醒（仅 iOS 原生设置页使用）。 */
export function NativeKeywordAlertsScreen() {
  const { colors } = useAppTheme();
  const settings = useKeywordAlertSettings();
  const [toggling, setToggling] = useState(false);
  const [optimisticEnabled, setOptimisticEnabled] = useState<boolean | null>(null);
  // null 表示跟随已保存的版块范围；用户手动切换后以本地选择为准
  const [scopeEditing, setScopeEditing] = useState<boolean | null>(null);

  const enabled = optimisticEnabled ?? settings.enabled;
  const customScope = scopeEditing ?? settings.nodeScope.length > 0;
  const scopeSet = new Set(settings.nodeScope);

  const handleToggleEnabled = async (next: boolean) => {
    if (toggling) return;
    setToggling(true);
    setOptimisticEnabled(next);
    try {
      if (next) {
        const result = await enableKeywordAlerts();
        if (!result.granted) {
          Alert.alert(
            '未开启系统通知权限',
            '请在系统设置中允许 NodeDock 发送通知后，再打开关键词提醒。',
            [
              { text: '取消', style: 'cancel' },
              { text: '前往系统设置', onPress: () => void Linking.openSettings() },
            ],
          );
          return;
        }
        toastSuccess(
          result.backgroundAvailable
            ? '已开启关键词提醒'
            : '已开启（系统后台刷新受限，回到 App 时检查）',
        );
      } else {
        await disableKeywordAlerts();
        toastSuccess('已关闭关键词提醒');
      }
    } finally {
      setOptimisticEnabled(null);
      setToggling(false);
    }
  };

  const promptAddKeyword = (defaultValue = '') => {
    Alert.prompt(
      '添加关键词',
      `新帖标题包含它时提醒你。不区分大小写，最长 ${MAX_KEYWORD_LENGTH} 个字符。`,
      [
        { text: '取消', style: 'cancel' },
        {
          text: '添加',
          onPress: async (value?: string) => {
            const input = value ?? '';
            const error = await addKeywordAlertKeyword(input);
            if (error) {
              Alert.alert('无法添加', error, [
                { text: '取消', style: 'cancel' },
                { text: '重新编辑', onPress: () => promptAddKeyword(input) },
              ]);
              return;
            }
            void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
            toastSuccess('已添加关键词');
          },
        },
      ],
      'plain-text',
      defaultValue,
    );
  };

  const handleRemoveKeyword = async (keyword: string) => {
    void Haptics.selectionAsync();
    await removeKeywordAlertKeyword(keyword);
    toastSuccess('已删除关键词');
  };

  const handleToggleScopeEditing = (next: boolean) => {
    void Haptics.selectionAsync();
    setScopeEditing(next);
    if (!next) void saveKeywordAlertNodeScope([]);
  };

  const handleToggleNode = (name: string, selected: boolean) => {
    void Haptics.selectionAsync();
    const next = selected
      ? [...settings.nodeScope, name]
      : settings.nodeScope.filter((item) => item !== name);
    void saveKeywordAlertNodeScope(next);
  };

  return (
    <SafeScreen>
      <Stack.Screen options={getIosNativeFormScreenOptions('关键词提醒', colors.isDark)} />
      <Host style={styles.host} colorScheme={colors.isDark ? 'dark' : 'light'}>
        <Form modifiers={[tint(colors.brand)]}>
          <Section
            footer={
              <Footnote>
                新帖标题包含你设置的关键词时，推送一条本地通知。后台检查的时间由系统决定，可能会延迟几十分钟，不能保证实时。
              </Footnote>
            }
          >
            <Toggle isOn={enabled} onIsOnChange={(next) => void handleToggleEnabled(next)}>
              <SettingsIconTitle
                title="关键词提醒"
                systemName="bell.and.waves.left.and.right.fill"
                color="orange"
              />
            </Toggle>
          </Section>

          <Section
            title={`关键词 (${settings.keywords.length}/${MAX_KEYWORDS})`}
            footer={
              <Footnote>
                不区分大小写，按普通文字包含匹配（不是正则）。屏蔽的用户、隐藏的主题和标题屏蔽规则命中的帖子不会提醒。向左滑动可删除。
              </Footnote>
            }
          >
            {settings.keywords.map((keyword) => (
              <SwipeActions key={keyword}>
                <HStack spacing={12}>
                  <SettingsIcon systemName="tag.fill" color="blue" />
                  <Text
                    modifiers={[
                      foregroundStyle({ type: 'hierarchical', style: 'primary' }),
                      lineLimit(1),
                    ]}
                  >
                    {keyword}
                  </Text>
                  <Spacer />
                </HStack>
                <SwipeActions.Actions edge="trailing">
                  <Button
                    role="destructive"
                    label="删除"
                    onPress={() => void handleRemoveKeyword(keyword)}
                  />
                </SwipeActions.Actions>
              </SwipeActions>
            ))}
            {settings.keywords.length < MAX_KEYWORDS ? (
              <Button onPress={() => promptAddKeyword()}>
                <HStack spacing={12}>
                  <SettingsIcon systemName="plus" color="green" />
                  <Text>添加关键词…</Text>
                  <Spacer />
                </HStack>
              </Button>
            ) : null}
          </Section>

          <Section
            title="版块范围"
            footer={
              <Footnote>
                默认提醒全部版块。打开后可多选，只提醒所选版块的新帖；一个都不选时等同于全部版块。
              </Footnote>
            }
          >
            <Toggle isOn={customScope} onIsOnChange={handleToggleScopeEditing}>
              <SettingsIconTitle
                title="只看指定版块"
                subtitle={customScope ? undefined : '当前：全部版块'}
                systemName="square.grid.2x2.fill"
                color="indigo"
              />
            </Toggle>
            {customScope
              ? NODESEEK_CATEGORIES.map((category) => (
                  <Toggle
                    key={category.name}
                    isOn={scopeSet.has(category.name.toLowerCase())}
                    onIsOnChange={(next) => handleToggleNode(category.name.toLowerCase(), next)}
                  >
                    <VStack alignment="leading" spacing={2}>
                      <Text
                        modifiers={[foregroundStyle({ type: 'hierarchical', style: 'primary' })]}
                      >
                        {category.title}
                      </Text>
                    </VStack>
                  </Toggle>
                ))
              : null}
          </Section>

          <Section
            title="显示"
            footer={
              <Footnote>
                列表里标题命中关键词的部分会用强调色标出，和提醒共用同一份关键词。
              </Footnote>
            }
          >
            <Toggle
              isOn={settings.highlight}
              onIsOnChange={(next) => {
                void Haptics.selectionAsync();
                void saveKeywordHighlight(next);
              }}
            >
              <SettingsIconTitle
                title="在列表中高亮关键词"
                systemName="highlighter"
                color="yellow"
              />
            </Toggle>
          </Section>
        </Form>
      </Host>
    </SafeScreen>
  );
}

const styles = StyleSheet.create({
  host: {
    flex: 1,
  },
});
