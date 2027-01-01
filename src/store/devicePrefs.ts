import { useSyncExternalStore } from 'react';

import { getPrefItem, setPrefItem, STORAGE_KEYS } from '@/store/storage';
import { resolveTelegramClient, type TelegramClient } from '@/utils/telegramLinks';

/**
 * 跟设备和网络环境相关、不随账号切换的偏好：
 * - imageWifiOnly：仅在 Wi-Fi 下自动加载正文图片
 * - clipboardLinkDetect：回到 App 时识别剪贴板里的帖子链接
 * - listSwipeActions：列表卡片左滑操作（稍后阅读 / 收藏 / 标为已读）
 * - silentChallengeVerify：遇到 Cloudflare 验证时先在后台静默尝试
 * - imageCacheLimitMB：图片磁盘缓存上限，0 表示不限
 * - showPinnedTopics：首页各标签和节点列表是否显示置顶帖
 */
export interface DevicePrefs {
  imageWifiOnly: boolean;
  clipboardLinkDetect: boolean;
  listSwipeActions: boolean;
  silentChallengeVerify: boolean;
  imageCacheLimitMB: number;
  showPinnedTopics: boolean;
  showFeedSortButton: boolean;
  extendedLevels: boolean;
  showUserSignatures: boolean;
  autoMinimizeTabBar: boolean;
  telegramClient: TelegramClient;
}

export const IMAGE_CACHE_LIMIT_OPTIONS = [0, 200, 500, 1000] as const;

const DEFAULT_PREFS: DevicePrefs = {
  imageWifiOnly: false,
  clipboardLinkDetect: true,
  listSwipeActions: false,
  silentChallengeVerify: true,
  imageCacheLimitMB: 0,
  showPinnedTopics: true,
  showFeedSortButton: true,
  extendedLevels: false,
  showUserSignatures: true,
  autoMinimizeTabBar: true,
  telegramClient: 'system',
};

let snapshot: DevicePrefs = DEFAULT_PREFS;
let loaded = false;
let loadPromise: Promise<DevicePrefs> | null = null;
let pendingUpdates: Partial<DevicePrefs> = {};
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!loaded) {
    loaded = true;
    void loadDevicePrefs();
  }
  return () => {
    listeners.delete(listener);
  };
}

function parseCacheLimit(raw: string | null): number {
  const value = raw ? Number(raw) : 0;
  return (IMAGE_CACHE_LIMIT_OPTIONS as readonly number[]).includes(value) ? value : 0;
}

export function loadDevicePrefs(): Promise<DevicePrefs> {
  if (loadPromise) return loadPromise;
  loadPromise = (async () => {
    const [
      wifiOnly,
      clipboard,
      swipe,
      silent,
      cacheLimit,
      showPinned,
      autoMinimize,
      telegram,
      signatures,
      extendedLevels,
      showFeedSortButton,
    ] = await Promise.all([
      getPrefItem(STORAGE_KEYS.IMAGE_WIFI_ONLY),
      getPrefItem(STORAGE_KEYS.CLIPBOARD_LINK_DETECT),
      getPrefItem(STORAGE_KEYS.LIST_SWIPE_ACTIONS),
      getPrefItem(STORAGE_KEYS.SILENT_CHALLENGE_VERIFY),
      getPrefItem(STORAGE_KEYS.IMAGE_CACHE_LIMIT_MB),
      getPrefItem(STORAGE_KEYS.SHOW_PINNED_TOPICS),
      getPrefItem(STORAGE_KEYS.AUTO_MINIMIZE_TAB_BAR),
      getPrefItem(STORAGE_KEYS.TELEGRAM_CLIENT),
      getPrefItem(STORAGE_KEYS.SHOW_USER_SIGNATURES),
      getPrefItem(STORAGE_KEYS.EXTENDED_LEVELS),
      getPrefItem(STORAGE_KEYS.SHOW_FEED_SORT_BUTTON),
    ]);
    snapshot = {
      imageWifiOnly: wifiOnly === '1',
      clipboardLinkDetect: clipboard !== '0',
      listSwipeActions: swipe === '1',
      silentChallengeVerify: silent !== '0',
      imageCacheLimitMB: parseCacheLimit(cacheLimit),
      showPinnedTopics: showPinned !== '0',
      showFeedSortButton: showFeedSortButton !== '0',
      extendedLevels: extendedLevels === '1',
      showUserSignatures: signatures !== '0',
      autoMinimizeTabBar: autoMinimize !== '0',
      telegramClient: resolveTelegramClient(telegram),
      ...pendingUpdates,
    };
    pendingUpdates = {};
    loaded = true;
    emit();
    return snapshot;
  })();
  return loadPromise;
}

export function getDevicePrefs(): DevicePrefs {
  return snapshot;
}

function update(patch: Partial<DevicePrefs>, key: string, value: string) {
  if (!loaded || loadPromise) pendingUpdates = { ...pendingUpdates, ...patch };
  snapshot = { ...snapshot, ...patch };
  emit();
  void setPrefItem(key, value);
}

export function setTelegramClient(client: TelegramClient): void {
  update({ telegramClient: client }, STORAGE_KEYS.TELEGRAM_CLIENT, client);
}

export function setImageWifiOnly(enabled: boolean): void {
  update({ imageWifiOnly: enabled }, STORAGE_KEYS.IMAGE_WIFI_ONLY, enabled ? '1' : '0');
}

export function setClipboardLinkDetect(enabled: boolean): void {
  update({ clipboardLinkDetect: enabled }, STORAGE_KEYS.CLIPBOARD_LINK_DETECT, enabled ? '1' : '0');
}

export function setListSwipeActions(enabled: boolean): void {
  update({ listSwipeActions: enabled }, STORAGE_KEYS.LIST_SWIPE_ACTIONS, enabled ? '1' : '0');
}

export function setSilentChallengeVerify(enabled: boolean): void {
  update(
    { silentChallengeVerify: enabled },
    STORAGE_KEYS.SILENT_CHALLENGE_VERIFY,
    enabled ? '1' : '0',
  );
}

export function setImageCacheLimitMB(limit: number): void {
  const value = parseCacheLimit(String(limit));
  update({ imageCacheLimitMB: value }, STORAGE_KEYS.IMAGE_CACHE_LIMIT_MB, String(value));
}

export function setExtendedLevels(enabled: boolean): void {
  update({ extendedLevels: enabled }, STORAGE_KEYS.EXTENDED_LEVELS, enabled ? '1' : '0');
}

export function setShowPinnedTopics(enabled: boolean): void {
  update({ showPinnedTopics: enabled }, STORAGE_KEYS.SHOW_PINNED_TOPICS, enabled ? '1' : '0');
}

export function setShowFeedSortButton(enabled: boolean): void {
  update({ showFeedSortButton: enabled }, STORAGE_KEYS.SHOW_FEED_SORT_BUTTON, enabled ? '1' : '0');
}

export function setShowUserSignatures(enabled: boolean): void {
  update({ showUserSignatures: enabled }, STORAGE_KEYS.SHOW_USER_SIGNATURES, enabled ? '1' : '0');
}

export function setAutoMinimizeTabBar(enabled: boolean): void {
  update({ autoMinimizeTabBar: enabled }, STORAGE_KEYS.AUTO_MINIMIZE_TAB_BAR, enabled ? '1' : '0');
}

export function useDevicePrefs(): DevicePrefs {
  return useSyncExternalStore(subscribe, getDevicePrefs, getDevicePrefs);
}
