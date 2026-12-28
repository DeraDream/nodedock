import type { QueryClient } from '@tanstack/react-query';
import { Alert } from 'react-native';

import { resetSeekMailEntryData } from '@/hooks/useSeekMailEntry';
import { clearAllCaches } from '@/utils/storageCache';
import { clearAllStorage, deleteSecureItem, STORAGE_KEYS } from '@/store/storage';

export const DELETE_ACCOUNT_DISCLAIMER =
  '此操作清除本应用内的登录凭证、浏览记录、草稿、普通缓存及屏蔽设置，私信列表缓存保留，需在存储页面单独手动清理。不会注销或删除您的 NodeSeek 社区官方账号。';

export function confirmDeleteAccount(
  run: () => Promise<void>,
  onCompletedDismiss?: () => void,
): void {
  Alert.alert(
    '删除本机登录账号？',
    '此操作将清除本应用内的登录凭证、浏览历史、普通缓存、草稿及屏蔽与举报记录，且不可恢复。私信列表缓存会保留，需在存储页面单独手动清理。NodeSeek 官方账号不会被删除。',
    [
      { text: '取消', style: 'cancel' },
      {
        text: '删除账号',
        style: 'destructive',
        onPress: () => {
          void run().then(
            () =>
              Alert.alert(
                '本机账号数据已删除',
                '登录状态与普通本地数据已清除；私信列表缓存已保留。',
                [
                  {
                    text: '好',
                    onPress: () => {
                      onCompletedDismiss?.();
                    },
                  },
                ],
              ),
            () => Alert.alert('删除失败', '请稍后再试。'),
          );
        },
      },
    ],
  );
}

export async function eraseLocalAccount(options: {
  logout: () => Promise<void>;
  queryClient: QueryClient;
  clearModeration: () => Promise<void>;
  resetEula: () => Promise<void>;
  deferResetEula?: boolean;
}): Promise<void> {
  await options.logout();
  await clearAllCaches(options.queryClient);
  await deleteSecureItem(STORAGE_KEYS.NODEIMAGE_API_KEY);
  await resetSeekMailEntryData();
  await clearAllStorage();
  await options.clearModeration();
  if (!options.deferResetEula) {
    await options.resetEula();
  }
}
