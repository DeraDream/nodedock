import {
  checkTarget,
  formatSelfCheckResult,
  runNetworkSelfCheck,
  SELF_CHECK_TARGETS,
} from '@/services/networkSelfCheck';
import { getRecentDiagnosticLogs } from '@/utils/logger';
import { siteLatencyRetryDelay } from '@/hooks/useSiteLatency';

import { loadFixture } from './helpers/loadFixture';

jest.mock('expo-network', () => ({
  NetworkStateType: {
    WIFI: 'WIFI',
    CELLULAR: 'CELLULAR',
    ETHERNET: 'ETHERNET',
    VPN: 'VPN',
    NONE: 'NONE',
  },
  getNetworkStateAsync: jest.fn(async () => ({ type: 'WIFI', isConnected: true })),
}));

const site = SELF_CHECK_TARGETS[0];
const rss = SELF_CHECK_TARGETS[1];

function makeResponse(status: number, body = '', headers: Record<string, string> = {}): Response {
  return {
    status,
    ok: status >= 200 && status < 300,
    headers: { get: (name: string) => headers[name.toLowerCase()] ?? null },
    text: async () => body,
  } as unknown as Response;
}

function clock(...values: number[]) {
  let i = 0;
  return () => values[Math.min(i++, values.length - 1)];
}

describe('网络自检', () => {
  it('主站正常返回时记录状态码与耗时', async () => {
    const result = await checkTarget(site, {
      fetchImpl: async () => makeResponse(200, loadFixture('post-list.html')),
      now: clock(1000, 1180),
    });
    expect(result).toMatchObject({ verdict: 'ok', status: 200, latencyMs: 180 });
  });

  it('识别 Cloudflare 质询页', async () => {
    const result = await checkTarget(site, {
      fetchImpl: async () => makeResponse(403, loadFixture('cloudflare-challenge.html')),
    });
    expect(result.verdict).toBe('challenge');
    expect(result.status).toBe(403);
  });

  it('RSS 返回 5xx 判定为服务器错误', async () => {
    const result = await checkTarget(rss, { fetchImpl: async () => makeResponse(502) });
    expect(result.verdict).toBe('http_error');
  });

  it('网络异常', async () => {
    const result = await checkTarget(rss, {
      fetchImpl: async () => {
        throw new TypeError('Network request failed');
      },
    });
    expect(result).toMatchObject({ verdict: 'network_error', error: 'Network request failed' });
  });

  it('超时', async () => {
    const result = await checkTarget(rss, {
      timeoutMs: 20,
      fetchImpl: (_url, init) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => {
            const err = new Error('Aborted');
            err.name = 'AbortError';
            reject(err);
          });
        }),
    });
    expect(result.verdict).toBe('timeout');
  });

  it('支持在后台或离线时取消检测', async () => {
    const controller = new AbortController();
    const pending = checkTarget(site, {
      signal: controller.signal,
      fetchImpl: (_url, init) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => reject(new Error('aborted')));
        }),
    });
    controller.abort();
    expect(await pending).toMatchObject({ verdict: 'network_error' });
  });

  it('自动检测正常每 10 秒，异常退避', () => {
    expect(siteLatencyRetryDelay({ ...site, verdict: 'ok' })).toBe(10_000);
    expect(siteLatencyRetryDelay({ ...site, verdict: 'timeout' })).toBe(20_000);
    expect(siteLatencyRetryDelay({ ...site, verdict: 'challenge' })).toBe(60_000);
    expect(siteLatencyRetryDelay({ ...site, verdict: 'http_error', status: 429 })).toBe(120_000);
  });

  it('格式化结果', () => {
    expect(formatSelfCheckResult({ ...site, verdict: 'ok', status: 200, latencyMs: 88 })).toBe(
      'NodeSeek 主站：正常 · HTTP 200 · 88ms',
    );
  });

  it('完整自检写入诊断日志', async () => {
    const report = await runNetworkSelfCheck({
      fetchImpl: async (url) =>
        url.includes('rss')
          ? makeResponse(200, '<rss></rss>')
          : makeResponse(200, '<div id="nsk-body"></div>'),
    });
    expect(report.networkType).toBe('Wi-Fi');
    expect(report.results.map((r) => r.verdict)).toEqual(['ok', 'ok']);
    expect(getRecentDiagnosticLogs(5).some((line) => line.includes('[SelfCheck]'))).toBe(true);
  });
});
