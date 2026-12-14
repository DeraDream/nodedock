import { useEffect, useRef } from 'react';
import { AppState, Platform } from 'react-native';

import { getPrefItem, setPrefItem, STORAGE_KEYS } from '@/store/storage';
import { requestNativeStoreReview } from '@/utils/cookieBridge';

const ONE_DAY_MS = 24 * 60 * 60 * 1000;
const PROMPT_DELAY_MS = 3_500;

/**
 * 首次打开记录安装启动时间，使用满 24 小时后在前台静置时刻调用一次苹果原生五星评分框（终身仅触发一次）。
 */
export function useOneTimeStoreReviewPrompt(): void {
  const checkingRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (Platform.OS !== 'ios') return;
    let active = true;

    const clearTimer = () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };

    const evaluateAndMaybePrompt = async () => {
      if (checkingRef.current || !active || AppState.currentState !== 'active') return;
      checkingRef.current = true;
      try {
        const [promptedRaw, firstLaunchRaw] = await Promise.all([
          getPrefItem(STORAGE_KEYS.STORE_REVIEW_PROMPTED),
          getPrefItem(STORAGE_KEYS.FIRST_LAUNCH_AT),
        ]);
        if (!active || promptedRaw === '1') return;

        const now = Date.now();
        const parsedFirstLaunch = firstLaunchRaw ? Number(firstLaunchRaw) : NaN;
        if (!Number.isFinite(parsedFirstLaunch) || parsedFirstLaunch <= 0) {
          await setPrefItem(STORAGE_KEYS.FIRST_LAUNCH_AT, String(now));
          return;
        }

        if (now - parsedFirstLaunch < ONE_DAY_MS) {
          return;
        }

        clearTimer();
        timerRef.current = setTimeout(() => {
          timerRef.current = null;
          if (!active || AppState.currentState !== 'active') return;
          void (async () => {
            const latestPrompted = await getPrefItem(STORAGE_KEYS.STORE_REVIEW_PROMPTED);
            if (latestPrompted === '1') return;
            const shown = await requestNativeStoreReview();
            if (shown) {
              await setPrefItem(STORAGE_KEYS.STORE_REVIEW_PROMPTED, '1');
            }
          })();
        }, PROMPT_DELAY_MS);
      } finally {
        checkingRef.current = false;
      }
    };

    void evaluateAndMaybePrompt();

    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        void evaluateAndMaybePrompt();
      } else {
        clearTimer();
      }
    });

    return () => {
      active = false;
      clearTimer();
      sub.remove();
    };
  }, []);
}
