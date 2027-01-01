import * as Network from 'expo-network';
import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { checkTarget, SELF_CHECK_TARGETS, type SelfCheckResult } from '@/services/networkSelfCheck';

export type SiteLatencyState =
  | { status: 'checking' }
  | { status: 'offline' }
  | { status: 'result'; result: SelfCheckResult; checkedAt: number };

export function siteLatencyRetryDelay(result: SelfCheckResult): number {
  if (result.status === 429) return 120_000;
  if (result.verdict === 'challenge') return 60_000;
  return result.verdict === 'ok' ? 10_000 : 20_000;
}

/** 前台静默检测主站；后台、离线时停止并丢弃进行中的结果。 */
export function useSiteLatency(drawerOpen: boolean): SiteLatencyState {
  const [state, setState] = useState<SiteLatencyState>({ status: 'checking' });
  const refreshRef = useRef<() => void>(() => {});

  useEffect(() => {
    let active = AppState.currentState === 'active';
    let online = true;
    let disposed = false;
    let generation = 0;
    let controller: AbortController | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let nextAt = 0;
    let failureCooldownUntil = 0;

    const stop = () => {
      generation++;
      if (timer) clearTimeout(timer);
      timer = undefined;
      controller?.abort();
      controller = undefined;
    };

    const schedule = (delay: number) => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(run, delay);
    };

    async function run() {
      timer = undefined;
      if (disposed || !active || !online || controller) return;
      const wait = nextAt - Date.now();
      if (wait > 0) {
        schedule(wait);
        return;
      }
      setState({ status: 'checking' });
      const current = ++generation;
      const request = new AbortController();
      controller = request;
      const result = await checkTarget(SELF_CHECK_TARGETS[0], { signal: request.signal });
      if (disposed || current !== generation) return;
      controller = undefined;
      const checkedAt = Date.now();
      nextAt = checkedAt + siteLatencyRetryDelay(result);
      failureCooldownUntil = result.verdict === 'ok' ? 0 : nextAt;
      setState({ status: 'result', result, checkedAt });
      schedule(nextAt - Date.now());
    }

    const onNetwork = (network: Network.NetworkState) => {
      if (disposed) return;
      const nextOnline = network.isConnected !== false && network.isInternetReachable !== false;
      if (online === nextOnline) return;
      online = nextOnline;
      stop();
      if (!online) setState({ status: 'offline' });
      else if (active) {
        setState({ status: 'checking' });
        nextAt = failureCooldownUntil;
        void run();
      }
    };
    let networkEvents = 0;
    const networkSubscription = Network.addNetworkStateListener((network) => {
      networkEvents++;
      onNetwork(network);
    });
    void Network.getNetworkStateAsync()
      .then((network) => {
        if (networkEvents === 0) onNetwork(network);
      })
      .catch(() => {});
    const appSubscription = AppState.addEventListener('change', (next) => {
      const wasActive = active;
      active = next === 'active';
      if (!active) {
        stop();
        if (online) setState({ status: 'checking' });
      } else if (!wasActive && online) {
        nextAt = failureCooldownUntil;
        void run();
      }
    });
    refreshRef.current = () => {
      if (active && online && !controller && Date.now() >= nextAt) void run();
    };
    if (active) void run();
    return () => {
      disposed = true;
      stop();
      networkSubscription.remove();
      appSubscription.remove();
      refreshRef.current = () => {};
    };
  }, []);

  useEffect(() => {
    if (drawerOpen) refreshRef.current();
  }, [drawerOpen]);

  return state;
}
