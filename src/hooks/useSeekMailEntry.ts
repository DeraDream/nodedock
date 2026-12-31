import { useEffect, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

import {
  clearNativeSeekMailData,
  getNativeSeekMailState,
  isNativeSeekMailSupported,
  presentNativeSeekMail,
  type NativeSeekMailState,
} from '@/utils/cookieBridge';
import { toastError } from '@/utils/toast';

const DEFAULT_STATE: NativeSeekMailState = {
  configured: false,
  unreadCount: 0,
  badgeEnabled: true,
};

let currentState: NativeSeekMailState = DEFAULT_STATE;
let hasInitialized = false;
const listeners = new Set<() => void>();

function emitIfChanged(next: NativeSeekMailState) {
  if (
    currentState.configured === next.configured &&
    currentState.unreadCount === next.unreadCount &&
    currentState.badgeEnabled === next.badgeEnabled
  ) {
    return;
  }
  currentState = next;
  for (const listener of listeners) {
    listener();
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): NativeSeekMailState {
  return currentState;
}

export async function refreshSeekMailEntryState(): Promise<NativeSeekMailState> {
  if (!isNativeSeekMailSupported()) {
    return DEFAULT_STATE;
  }
  const next = await getNativeSeekMailState();
  emitIfChanged(next);
  return next;
}

export async function openNativeSeekMailModal(isDark: boolean, accentColor: string): Promise<void> {
  if (!isNativeSeekMailSupported()) {
    return;
  }
  try {
    const next = await presentNativeSeekMail(isDark ? 'dark' : 'light', accentColor);
    emitIfChanged(next);
    // Delayed follow-up refresh in case SeekMailHomeViewController triggered force unread check on dismiss
    setTimeout(() => {
      void refreshSeekMailEntryState();
    }, 800);
  } catch (err) {
    toastError('打开邮箱失败', err instanceof Error ? err.message : '请稍后重试');
  }
}

export async function resetSeekMailEntryData(): Promise<void> {
  await clearNativeSeekMailData();
  emitIfChanged(DEFAULT_STATE);
}

export function formatSeekMailUnreadBadge(state: NativeSeekMailState): string | undefined {
  if (!state.configured || !state.badgeEnabled || state.unreadCount <= 0) {
    return undefined;
  }
  return state.unreadCount > 99 ? '99+' : String(state.unreadCount);
}

export function formatSeekMailSettingsValue(state: NativeSeekMailState): string {
  if (!state.configured) {
    return '未配置';
  }
  const badge = formatSeekMailUnreadBadge(state);
  if (badge) {
    return `${badge} 封未读`;
  }
  return '已授权';
}

export function useSeekMailEntry(activeTrigger?: boolean) {
  const supported = isNativeSeekMailSupported();
  const state = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

  useEffect(() => {
    if (!supported) return;
    if (!hasInitialized || activeTrigger) {
      hasInitialized = true;
      void refreshSeekMailEntryState();
    }
  }, [supported, activeTrigger]);

  useEffect(() => {
    if (!supported) return;
    const sub = AppState.addEventListener('change', (nextAppState) => {
      if (nextAppState === 'active') {
        void refreshSeekMailEntryState();
      }
    });
    return () => {
      sub.remove();
    };
  }, [supported]);

  return {
    supported,
    state,
    drawerBadge: formatSeekMailUnreadBadge(state),
    settingsValue: formatSeekMailSettingsValue(state),
  };
}
