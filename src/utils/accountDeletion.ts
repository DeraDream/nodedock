import type { QueryClient } from '@tanstack/react-query';
import { Alert } from 'react-native';

import { clearAllCaches } from '@/utils/storageCache';
import { clearAllStorage, deleteSecureItem, STORAGE_KEYS } from '@/store/storage';

export function confirmDeleteAccount(run: () => Promise<void>): void {
  Alert.alert(
    '删除账号？',
    '这会永久删除本机上的登录状态、浏览历史、缓存、草稿、屏蔽和举报记录，不能恢复。NodeSeek 网站账号不会因此注销，需要在 NodeSeek 官网继续处理。',
    [
      { text: '取消', style: 'cancel' },
      {
        text: '删除账号',
        style: 'destructive',
        onPress: () => {
          void run().then(
            () => Alert.alert('账号已删除', '本机数据已经删除。'),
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
}): Promise<void> {
  await options.logout();
  await clearAllCaches(options.queryClient);
  await deleteSecureItem(STORAGE_KEYS.NODEIMAGE_API_KEY);
  await clearAllStorage();
  await options.clearModeration();
  await options.resetEula();
}
