import { useSyncExternalStore } from 'react';

import { getPrefItem, setPrefItem, STORAGE_KEYS } from '@/store/storage';

/**
 * 跟设备和网络环境相关、不随账号切换的偏好：
 * - imageWifiOnly：仅在 Wi-Fi 下自动加载正文图片
 * - clipboardLinkDetect：回到 App 时识别剪贴板里的帖子链接
 */
export interface DevicePrefs {
  imageWifiOnly: boolean;
  clipboardLinkDetect: boolean;
}

const DEFAULT_PREFS: DevicePrefs = {
  imageWifiOnly: false,
  clipboardLinkDetect: true,
};

let snapshot: DevicePrefs = DEFAULT_PREFS;
let loaded = false;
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

export async function loadDevicePrefs(): Promise<DevicePrefs> {
  const [wifiOnly, clipboard] = await Promise.all([
    getPrefItem(STORAGE_KEYS.IMAGE_WIFI_ONLY),
    getPrefItem(STORAGE_KEYS.CLIPBOARD_LINK_DETECT),
  ]);
  snapshot = {
    imageWifiOnly: wifiOnly === '1',
    clipboardLinkDetect: clipboard !== '0',
  };
  emit();
  return snapshot;
}

export function getDevicePrefs(): DevicePrefs {
  return snapshot;
}

export function setImageWifiOnly(enabled: boolean): void {
  snapshot = { ...snapshot, imageWifiOnly: enabled };
  emit();
  void setPrefItem(STORAGE_KEYS.IMAGE_WIFI_ONLY, enabled ? '1' : '0');
}

export function setClipboardLinkDetect(enabled: boolean): void {
  snapshot = { ...snapshot, clipboardLinkDetect: enabled };
  emit();
  void setPrefItem(STORAGE_KEYS.CLIPBOARD_LINK_DETECT, enabled ? '1' : '0');
}

export function useDevicePrefs(): DevicePrefs {
  return useSyncExternalStore(subscribe, getDevicePrefs, getDevicePrefs);
}
