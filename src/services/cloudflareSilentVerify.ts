import { AppState } from 'react-native';

import { getDevicePrefs } from '@/store/devicePrefs';
import { logger } from '@/utils/logger';

/**
 * 后台静默通过 Cloudflare 验证：
 * - 只在 App 处于前台、设置开启时尝试；
 * - 同一时间只跑一次，其他请求等同一个结果；
 * - 限频：两次尝试至少间隔 3 分钟，每小时最多 3 次；连续失败后自动冷却；
 * - 失败就交回原有流程（提示用户去网页验证），不会反复重试。
 */

export interface AttemptLimiterOptions {
  minIntervalMs: number;
  maxPerWindow: number;
  windowMs: number;
}

export interface AttemptLimiter {
  canAttempt: (now: number) => boolean;
  record: (now: number) => void;
  reset: () => void;
}

export function createAttemptLimiter(options: AttemptLimiterOptions): AttemptLimiter {
  let attempts: number[] = [];
  return {
    canAttempt(now) {
      attempts = attempts.filter((at) => now - at < options.windowMs);
      const last = attempts[attempts.length - 1];
      if (last !== undefined && now - last < options.minIntervalMs) return false;
      return attempts.length < options.maxPerWindow;
    },
    record(now) {
      attempts.push(now);
    },
    reset() {
      attempts = [];
    },
  };
}

export type SilentVerifyOutcome = 'passed' | 'failed' | 'timeout' | 'unavailable';
export type SilentVerifyRunner = () => Promise<SilentVerifyOutcome>;

const limiter = createAttemptLimiter({
  minIntervalMs: 3 * 60 * 1000,
  maxPerWindow: 3,
  windowMs: 60 * 60 * 1000,
});

let runner: SilentVerifyRunner | null = null;
let inFlight: Promise<boolean> | null = null;
let suppressDepth = 0;

/** 在 run 执行期间禁止静默验证（关键词提醒的检查不能去触发隐藏 WebView 验证）。 */
export async function withoutSilentVerify<T>(run: () => Promise<T>): Promise<T> {
  suppressDepth += 1;
  try {
    return await run();
  } finally {
    suppressDepth -= 1;
  }
}

/** 由 CloudflareSilentVerifier 组件注册（挂载隐藏 WebView 的那一方）。 */
export function registerSilentVerifier(next: SilentVerifyRunner | null): void {
  runner = next;
}

/**
 * 尝试静默通过验证。返回 true 表示可以重试原请求。
 * 不满足条件（设置关闭、后台、限频、没挂载）直接返回 false。
 */
export function trySilentCloudflareVerify(reason = ''): Promise<boolean> {
  if (suppressDepth > 0) return Promise.resolve(false);
  if (inFlight) return inFlight;
  if (!getDevicePrefs().silentChallengeVerify) return Promise.resolve(false);
  if (!runner) return Promise.resolve(false);
  if (AppState.currentState !== 'active') return Promise.resolve(false);
  const now = Date.now();
  if (!limiter.canAttempt(now)) return Promise.resolve(false);
  limiter.record(now);

  const activeRunner = runner;
  inFlight = (async () => {
    try {
      const outcome = await activeRunner();
      logger.info(`[SilentVerify] ${outcome}${reason ? ` (${reason})` : ''}`);
      return outcome === 'passed';
    } catch (err) {
      logger.warn('[SilentVerify] runner threw:', err);
      return false;
    } finally {
      inFlight = null;
    }
  })();
  return inFlight;
}
