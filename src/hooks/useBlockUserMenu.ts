import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useCallback, useEffect, useRef } from 'react';
import { Alert } from 'react-native';

import { fetchServerBlockList, type ServerBlockedMember } from '@/api/account';
import { useAuth } from '@/store/AuthProvider';
import { useModeration } from '@/store/ModerationProvider';
import { showActionMenu, type ActionOption } from '@/utils/moderationActions';
import { toastError, toastInfo, toastSuccess } from '@/utils/toast';
import { findServerBlockedMember, toggleServerBlock } from '@/utils/userBlockActions';

const pendingServerActions = new Set<string>();

export function useBlockUserMenu() {
  const { accountKey, hasWebSession, webSessionExpired } = useAuth();
  const { isUserBlocked, blockUser, unblockUser } = useModeration();
  const queryClient = useQueryClient();
  const current = useRef({
    accountKey,
    hasWebSession,
    webSessionExpired,
    isUserBlocked,
    blockUser,
    unblockUser,
  });
  useEffect(() => {
    current.current = {
      accountKey,
      hasWebSession,
      webSessionExpired,
      isUserBlocked,
      blockUser,
      unblockUser,
    };
  }, [accountKey, hasWebSession, webSessionExpired, isUserBlocked, blockUser, unblockUser]);
  const mounted = useRef(true);
  const generation = useRef(0);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      generation.current += 1;
    };
  }, []);

  return useCallback(
    (username: string, options?: { onLocalBlocked?: () => void }) => {
      const name = username.trim();
      if (!name) return;
      const account = current.current.accountKey;
      const sequence = ++generation.current;
      const valid = () =>
        mounted.current &&
        generation.current === sequence &&
        current.current.accountKey === account;
      const canUseServer = () =>
        current.current.hasWebSession && !current.current.webSessionExpired;
      const key = ['account', account, 'server-block-list'] as const;

      const open = async () => {
        let serverList: ServerBlockedMember[] | undefined;
        let serverError: unknown;
        if (canUseServer()) {
          toastInfo('正在读取 NodeSeek 屏蔽状态', undefined, 1);
          let timer: ReturnType<typeof setTimeout> | undefined;
          try {
            serverList = await Promise.race([
              queryClient.fetchQuery({
                queryKey: key,
                queryFn: ({ signal }) => fetchServerBlockList(signal),
                staleTime: 0,
                retry: false,
              }),
              new Promise<never>((_, reject) => {
                timer = setTimeout(() => reject(new Error('读取超时，请重试')), 5000);
              }),
            ]);
          } catch (error) {
            serverError = error;
          } finally {
            if (timer) clearTimeout(timer);
          }
        }
        if (!valid()) return;
        const localBlocked = current.current.isUserBlocked(name);
        const localOption: ActionOption = {
          label: localBlocked ? '解除本机屏蔽' : '本机屏蔽',
          onPress: () => {
            if (!valid()) return;
            const blocked = current.current.isUserBlocked(name);
            void (blocked ? current.current.unblockUser(name) : current.current.blockUser(name))
              .then(() => {
                if (!valid()) return;
                toastSuccess(blocked ? `已解除本机屏蔽 @${name}` : `已在本机屏蔽 @${name}`);
                if (!blocked) options?.onLocalBlocked?.();
              })
              .catch((error: unknown) => {
                if (valid())
                  toastError(
                    '本机屏蔽操作失败',
                    error instanceof Error ? error.message : '请稍后重试',
                  );
              });
          },
        };
        let serverOption: ActionOption;
        if (!canUseServer()) {
          serverOption = {
            label: 'NodeSeek 屏蔽（需要登录）',
            onPress: () => {
              if (!valid()) return;
              Alert.alert('需要登录', 'NodeSeek 屏蔽需要先登录论坛账号。', [
                { text: '取消', style: 'cancel' },
                { text: '去登录', onPress: () => router.push('/web-signin') },
              ]);
            },
          };
        } else if (!serverList) {
          serverOption = {
            label: 'NodeSeek 屏蔽状态读取失败，点击重试',
            onPress: () => {
              if (!valid()) return;
              if (serverError instanceof Error)
                toastError('读取 NodeSeek 屏蔽名单失败', serverError.message);
              void open();
            },
          };
        } else {
          const existing = findServerBlockedMember(serverList, name);
          serverOption = {
            label: existing ? '解除 NodeSeek 屏蔽' : 'NodeSeek 屏蔽',
            onPress: () => {
              if (!valid() || !canUseServer()) {
                toastError('账号状态已变化，请重新操作');
                return;
              }
              const pendingKey = `${account}\0${name.toLowerCase()}`;
              if (pendingServerActions.has(pendingKey)) return;
              pendingServerActions.add(pendingKey);
              void (async () => {
                try {
                  await toggleServerBlock(name, existing);
                  void queryClient.invalidateQueries({ queryKey: key });
                  if (valid())
                    toastSuccess(
                      existing
                        ? `已解除 NodeSeek 屏蔽 @${name}`
                        : `已加入 NodeSeek 屏蔽名单 @${name}`,
                    );
                } catch (error) {
                  if (valid())
                    toastError(
                      'NodeSeek 屏蔽操作失败',
                      error instanceof Error ? error.message : '请稍后重试',
                    );
                } finally {
                  pendingServerActions.delete(pendingKey);
                }
              })();
            },
          };
        }
        showActionMenu(`管理 @${name} 的屏蔽`, '本机屏蔽与 NodeSeek 屏蔽相互独立，可同时使用。', [
          localOption,
          serverOption,
        ]);
      };
      void open();
    },
    [queryClient],
  );
}
