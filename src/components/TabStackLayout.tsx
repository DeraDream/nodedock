import { Stack } from 'expo-router';
import React from 'react';

import { useDuo } from '@/hooks/useDuo';
import { useAppTheme } from '@/theme/ThemeProvider';

export function TabStackLayout() {
  const { colors } = useAppTheme();
  const { isDuo } = useDuo();

  return (
    <Stack
      screenOptions={{
        headerShadowVisible: false,
        headerBackButtonDisplayMode: 'minimal',
        headerStyle: { backgroundColor: colors.tabBarBg },
        headerTintColor: colors.textPrimary,
        headerTitleStyle: { color: colors.textPrimary },
        contentStyle: { backgroundColor: isDuo ? colors.card : colors.canvas },
      }}
    >
      <Stack.Screen
        name="topic/[id]"
        options={{
          title: '主题详情',
          headerBackButtonDisplayMode: 'minimal',
        }}
      />
      <Stack.Screen
        name="node/[name]"
        options={{
          title: '节点',
          headerBackButtonDisplayMode: 'minimal',
        }}
      />
      <Stack.Screen
        name="member/[username]"
        options={{
          title: '用户主页',
          headerBackButtonDisplayMode: 'minimal',
        }}
      />
      <Stack.Screen
        name="settings"
        options={{
          title: '设置',
          headerBackButtonDisplayMode: 'minimal',
        }}
      />
      <Stack.Screen
        name="message/[uid]"
        options={{
          title: '私信',
          headerBackButtonDisplayMode: 'minimal',
        }}
      />
      <Stack.Screen
        name="profile"
        options={{
          title: '个人主页',
          headerBackButtonDisplayMode: 'minimal',
        }}
      />
      <Stack.Screen
        name="account-management"
        options={{ title: '账号管理', headerBackButtonDisplayMode: 'minimal' }}
      />
      <Stack.Screen
        name="two-factor"
        options={{ title: '双因素认证', headerBackButtonDisplayMode: 'minimal' }}
      />
      <Stack.Screen
        name="account-security"
        options={{ title: '账号安全', headerBackButtonDisplayMode: 'minimal' }}
      />
      <Stack.Screen
        name="server-block-list"
        options={{ title: 'NodeSeek 屏蔽名单', headerBackButtonDisplayMode: 'minimal' }}
      />
      <Stack.Screen
        name="rulings"
        options={{
          title: '管理记录',
          headerBackButtonDisplayMode: 'minimal',
        }}
      />
      <Stack.Screen
        name="member-rulings"
        options={{ title: '管理记录', headerBackButtonDisplayMode: 'minimal' }}
      />
      <Stack.Screen
        name="history"
        options={{
          title: '浏览历史',
          headerBackButtonDisplayMode: 'minimal',
        }}
      />
      <Stack.Screen
        name="read-later"
        options={{
          title: '稍后阅读',
          headerBackButtonDisplayMode: 'minimal',
        }}
      />
      <Stack.Screen
        name="storage"
        options={{
          title: '清理缓存',
          headerBackButtonDisplayMode: 'minimal',
        }}
      />
      <Stack.Screen
        name="moderation"
        options={{
          title: '屏蔽管理',
          headerBackButtonDisplayMode: 'minimal',
        }}
      />
      <Stack.Screen
        name="keyword-alerts"
        options={{
          title: '关键词提醒',
          headerBackButtonDisplayMode: 'minimal',
        }}
      />
      <Stack.Screen
        name="checkin-stats"
        options={{
          title: '签到统计',
          headerBackButtonDisplayMode: 'minimal',
        }}
      />
      <Stack.Screen
        name="credit-history"
        options={{
          title: '鸡腿明细',
          headerBackButtonDisplayMode: 'minimal',
        }}
      />
      <Stack.Screen
        name="stardust-history"
        options={{
          title: '星辰账簿',
          headerBackButtonDisplayMode: 'minimal',
        }}
      />
      <Stack.Screen
        name="connections"
        options={{
          title: '关注与粉丝',
          headerBackButtonDisplayMode: 'minimal',
        }}
      />
      <Stack.Screen
        name="profile-edit"
        options={{
          title: '编辑资料',
          headerBackButtonDisplayMode: 'minimal',
        }}
      />
      <Stack.Screen
        name="hot-list"
        options={{
          title: '社区热榜',
          headerBackButtonDisplayMode: 'minimal',
        }}
      />
    </Stack>
  );
}
