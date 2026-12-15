import * as Network from 'expo-network';
import { useSyncExternalStore } from 'react';

import { useDevicePrefs } from '@/store/devicePrefs';

/**
 * 全局只订阅一次系统网络状态（iOS NWPathMonitor / Android ConnectivityManager），
 * 避免每张图片各自注册监听。
 */
let networkType: Network.NetworkStateType | null = null;
let subscription: { remove: () => void } | null = null;
const listeners = new Set<() => void>();

function setNetworkType(next: Network.NetworkStateType | undefined) {
  const value = next ?? Network.NetworkStateType.UNKNOWN;
  if (value === networkType) return;
  networkType = value;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!subscription) {
    subscription = Network.addNetworkStateListener((state) => setNetworkType(state.type));
    void Network.getNetworkStateAsync()
      .then((state) => setNetworkType(state.type))
      .catch(() => setNetworkType(Network.NetworkStateType.UNKNOWN));
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && subscription) {
      subscription.remove();
      subscription = null;
    }
  };
}

const getSnapshot = () => networkType;

/** 当前是否允许自动加载正文图片：开启「仅 Wi-Fi」时，蜂窝网络或网络类型未知前都不自动加载。 */
export function useImageAutoLoadAllowed(): boolean {
  const { imageWifiOnly } = useDevicePrefs();
  const type = useSyncExternalStore(
    imageWifiOnly ? subscribe : noopSubscribe,
    getSnapshot,
    getSnapshot,
  );
  if (!imageWifiOnly) return true;
  return isUnmeteredNetwork(type);
}

function noopSubscribe() {
  return () => {};
}

export function isUnmeteredNetwork(type: Network.NetworkStateType | null): boolean {
  if (type === null) return false;
  return (
    type !== Network.NetworkStateType.CELLULAR &&
    type !== Network.NetworkStateType.UNKNOWN &&
    type !== Network.NetworkStateType.NONE
  );
}
