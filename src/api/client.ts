import { NativeModules, Platform, TurboModuleRegistry } from 'react-native';

import { DEFAULT_API_HOST, NODESEEK_RSS_URL, type ApiHost } from '@/api/config';
import type { RateLimitInfo, WebSession } from '@/api/types';
import {
  clearBridgedCookies,
  getNativeCookieHeader,
  syncWebViewCookies,
} from '@/utils/cookieBridge';

interface NativeNetworkingModule {
  clearCookies?: (callback: (cleared: boolean) => void) => void;
}

function getNativeNetworkingModule(): NativeNetworkingModule | null {
  try {
    const turbo = TurboModuleRegistry.get('Networking') as NativeNetworkingModule | null;
    if (turbo && typeof turbo.clearCookies === 'function') {
      return turbo;
    }
  } catch {
    // fall back to NativeModules
  }
  const legacy = (NativeModules as { Networking?: NativeNetworkingModule } | undefined)?.Networking;
  if (legacy && typeof legacy.clearCookies === 'function') {
    return legacy;
  }
  return null;
}

export async function clearNativeCookies(): Promise<void> {
  if (Platform.OS === 'web') return;

  await clearBridgedCookies('nodeseek.com');

  const networking = getNativeNetworkingModule();
  if (typeof networking?.clearCookies === 'function') {
    await new Promise<void>((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve();
      };
      const timer = setTimeout(done, 1200);
      try {
        networking.clearCookies?.(() => done());
      } catch {
        done();
      }
    });
  }
}

export type ApiErrorCode =
  | 'UNAUTHORIZED'
  | 'RATE_LIMITED'
  | 'API_ERROR'
  | 'NETWORK_ERROR'
  | 'CHALLENGE_REQUIRED';

export class V2exApiError extends Error {
  status: number;
  code: ApiErrorCode;

  constructor(message: string, status: number, code: ApiErrorCode) {
    super(message);
    this.name = 'V2exApiError';
    this.status = status;
    this.code = code;
  }
}

export interface ObservedNodeSeekAccount {
  uid: number;
  username: string;
  avatar?: string;
  rank?: number;
  coin?: number;
  stardust?: number;
  csrfToken?: string;
  unreadCount?: number;
}

interface ClientRuntimeConfig {
  token: string | null;
  webSession: WebSession | null;
  host: ApiHost;
  csrfToken: string | null;
  onRateLimit?: (info: RateLimitInfo) => void;
  onUnauthorized?: () => void;
  onAccountObserved?: (account: ObservedNodeSeekAccount) => void;
}

const runtimeConfig: ClientRuntimeConfig = {
  token: null,
  webSession: null,
  host: DEFAULT_API_HOST,
  csrfToken: null,
};

export function configureApiClient(next: Partial<ClientRuntimeConfig>) {
  Object.assign(runtimeConfig, next);
  if (next.webSession?.csrfToken) {
    runtimeConfig.csrfToken = next.webSession.csrfToken;
  } else if (next.webSession?.once) {
    runtimeConfig.csrfToken = next.webSession.once;
  }
}

export function setCsrfToken(token: string | null | undefined) {
  if (token && token.trim()) {
    runtimeConfig.csrfToken = token.trim();
    if (runtimeConfig.webSession) {
      runtimeConfig.webSession = {
        ...runtimeConfig.webSession,
        csrfToken: token.trim(),
        once: token.trim(),
      };
    }
  }
}

export function getCsrfToken(): string | null {
  return (
    runtimeConfig.csrfToken ??
    runtimeConfig.webSession?.csrfToken ??
    runtimeConfig.webSession?.once ??
    null
  );
}

export function notifyAccountObserved(account: ObservedNodeSeekAccount) {
  if (account.csrfToken) {
    setCsrfToken(account.csrfToken);
  }
  if (runtimeConfig.webSession && runtimeConfig.webSession.username) {
    runtimeConfig.webSession = {
      ...runtimeConfig.webSession,
      uid: account.uid || runtimeConfig.webSession.uid,
      username: account.username || runtimeConfig.webSession.username,
      avatar: account.avatar ?? runtimeConfig.webSession.avatar,
      rank: account.rank ?? runtimeConfig.webSession.rank,
      coin: account.coin ?? runtimeConfig.webSession.coin,
      stardust: account.stardust ?? runtimeConfig.webSession.stardust,
    };
  }
  runtimeConfig.onAccountObserved?.(account);
}

export function getApiToken(): string | null {
  return runtimeConfig.token;
}

export function getWebSession(): WebSession | null {
  return runtimeConfig.webSession;
}

export function hasApiToken(): boolean {
  return Boolean(runtimeConfig.token);
}

export function hasWebSession(): boolean {
  return Boolean(runtimeConfig.webSession?.username);
}

export function getApiHost(): ApiHost {
  return runtimeConfig.host;
}

const DEFAULT_TIMEOUT_MS = 12_000;

/**
 * 与 WebView 完全保持一致的移动端 Safari User-Agent（参考 nodeseek-main WebRequestFingerprint.swift），
 * 确保 Cloudflare `cf_clearance` 与会话 Cookie 指纹一致。
 */
export const WEB_USER_AGENT =
  Platform.OS === 'android'
    ? 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36'
    : 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = DEFAULT_TIMEOUT_MS,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new V2exApiError(
        `请求超时（${Math.round(timeoutMs / 1000)}s），请检查网络连接后重试`,
        0,
        'NETWORK_ERROR',
      );
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export function containsUsableNodeSeekHtml(html: string): boolean {
  return (
    html.includes('id="nsk-body"') ||
    html.includes("id='nsk-body'") ||
    html.includes('class="post-list"') ||
    html.includes('class="nsk-post"') ||
    html.includes('class="post-content"') ||
    html.includes('class="comments"') ||
    html.includes('id="temp-script"')
  );
}

export function isCloudflareChallengeHtml(html: string, cfMitigatedHeader?: string | null): boolean {
  if (containsUsableNodeSeekHtml(html)) {
    return false;
  }
  if (cfMitigatedHeader && cfMitigatedHeader.toLowerCase() === 'challenge') {
    return true;
  }
  return (
    html.includes('cf-browser-verification') ||
    html.includes('challenge-platform') ||
    html.includes('_cf_chl_opt') ||
    /<title>\s*(?:Just a moment|请稍候|Attention Required)/i.test(html)
  );
}

export function extractCsrfTokenFromHtml(html: string): string | null {
  const metaMatch =
    html.match(/<meta[^>]+name=["']csrf-token["'][^>]+content=["']([^"']+)["']/i) ??
    html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+name=["']csrf-token["']/i);
  if (metaMatch?.[1]?.trim()) {
    return metaMatch[1].trim();
  }
  const scriptMatch = html.match(/["']csrfToken["']\s*:\s*["']([^"']+)["']/i);
  if (scriptMatch?.[1]?.trim()) {
    return scriptMatch[1].trim();
  }
  return null;
}

interface NativeXhrResponse<T> {
  status: number;
  url: string;
  contentType: string;
  cfMitigated: string | null;
  data: T;
}

function nativeXhrRequest<T extends string | Blob>(options: {
  url: string;
  method: 'GET' | 'POST' | 'DELETE';
  headers: Record<string, string>;
  body?: string;
  responseType: 'text' | 'blob';
  timeoutMs?: number;
}): Promise<NativeXhrResponse<T>> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  return new Promise<NativeXhrResponse<T>>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(options.method, options.url, true);
    xhr.withCredentials = true;
    xhr.timeout = timeoutMs;
    if (options.responseType === 'blob') {
      xhr.responseType = 'blob';
    }

    for (const [key, value] of Object.entries(options.headers)) {
      if (value !== undefined) {
        xhr.setRequestHeader(key, value);
      }
    }

    xhr.onload = () => {
      const contentType = xhr.getResponseHeader('content-type') ?? '';
      const cfMitigated = xhr.getResponseHeader('cf-mitigated');
      const finalUrl = xhr.responseURL || options.url;
      const data = (options.responseType === 'blob' ? xhr.response : (xhr.responseText ?? '')) as T;
      resolve({
        status: xhr.status,
        url: finalUrl,
        contentType,
        cfMitigated,
        data,
      });
    };

    xhr.ontimeout = () => {
      reject(
        new V2exApiError(
          `请求超时（${Math.round(timeoutMs / 1000)}s），请检查网络连接后重试`,
          0,
          'NETWORK_ERROR',
        ),
      );
    };

    xhr.onerror = () => {
      reject(new V2exApiError('网络请求失败，请检查网络连接', 0, 'NETWORK_ERROR'));
    };

    xhr.send(options.body ?? null);
  });
}

export function isTrustedNodeSeekUrl(rawUrl: string): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const hostname = parsed.hostname.toLowerCase();
    return hostname === 'nodeseek.com' || hostname.endsWith('.nodeseek.com');
  } catch {
    return false;
  }
}

function resolveTrustedOrigin(candidate?: string): string {
  if (!candidate) return runtimeConfig.host;
  if (isTrustedNodeSeekUrl(candidate)) {
    try {
      return new URL(candidate).origin;
    } catch {
      // ignore
    }
  }
  return runtimeConfig.host;
}

async function resolveCookieHeader(skipStoredCookie?: boolean): Promise<string | undefined> {
  if (skipStoredCookie || Platform.OS === 'web') return undefined;
  await syncWebViewCookies('nodeseek.com');
  const bridged = await getNativeCookieHeader('nodeseek.com');
  if (bridged) {
    return bridged;
  }
  const stored = runtimeConfig.webSession?.cookie;
  return stored && stored.trim() ? stored.trim() : undefined;
}

export interface WebRequestOptions {
  method?: 'GET' | 'POST';
  formBody?: Record<string, string>;
  jsonBody?: unknown;
  refererPath?: string;
  isAjax?: boolean;
  includeOrigin?: boolean;
  skipStoredCookie?: boolean;
  timeoutMs?: number;
  hostOverride?: string;
}

export interface WebRequestResult {
  html: string;
  finalOrigin: string;
}

export async function requestWebWithMeta(
  path: string,
  options: WebRequestOptions = {},
): Promise<WebRequestResult> {
  const origin = resolveTrustedOrigin(options.hostOverride);
  const isAbsoluteUrl = /^https?:\/\//i.test(path);
  if (isAbsoluteUrl && !isTrustedNodeSeekUrl(path)) {
    throw new V2exApiError('不允许请求非受信任域名', 400, 'API_ERROR');
  }
  const url = isAbsoluteUrl ? path : `${origin}${path.startsWith('/') ? '' : '/'}${path}`;
  const isTrustedTarget = isTrustedNodeSeekUrl(url);
  const method = options.method ?? 'GET';
  const headers: Record<string, string> = {
    Accept: options.isAjax
      ? 'application/json, text/plain, */*'
      : 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'zh-CN,zh-Hans;q=0.9,en-US;q=0.8,en;q=0.7',
    'User-Agent': WEB_USER_AGENT,
    Referer: `${origin}${options.refererPath ?? (path.startsWith('/') ? path : '/')}`,
  };

  if (options.includeOrigin || method === 'POST') {
    headers.Origin = origin;
  }

  const csrfToken = getCsrfToken();
  if (isTrustedTarget && csrfToken && (method === 'POST' || options.isAjax)) {
    headers['csrf-token'] = csrfToken;
  }

  if (isTrustedTarget) {
    const cookieHeader = await resolveCookieHeader(options.skipStoredCookie);
    if (cookieHeader) {
      headers.Cookie = cookieHeader;
    }
  }

  let body: string | undefined;
  if (options.jsonBody !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(options.jsonBody);
  } else if (options.formBody) {
    headers['Content-Type'] = 'application/x-www-form-urlencoded';
    body = Object.entries(options.formBody)
      .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
      .join('&');
  }

  let status: number;
  let finalUrl: string;
  let responseText: string;
  let cfMitigated: string | null = null;

  try {
    if (Platform.OS !== 'web') {
      const xhrRes = await nativeXhrRequest<string>({
        url,
        method,
        headers,
        body,
        responseType: 'text',
        timeoutMs: options.timeoutMs,
      });
      status = xhrRes.status;
      finalUrl = xhrRes.url;
      responseText = xhrRes.data;
      cfMitigated = xhrRes.cfMitigated;
    } else {
      const res = await fetchWithTimeout(
        url,
        {
          method,
          headers,
          body,
          credentials: 'include',
        },
        options.timeoutMs,
      );
      status = res.status;
      finalUrl = res.url || url;
      cfMitigated = res.headers.get('cf-mitigated');
      responseText = await res.text();
    }
  } catch (err) {
    if (__DEV__) {
      console.warn(`[NodeSeek Web] ${method} ${url} failed:`, err);
    }
    if (err instanceof V2exApiError) throw err;
    throw new V2exApiError(
      err instanceof Error ? `网络请求失败：${err.message}` : '网络请求失败，请检查网络连接',
      0,
      'NETWORK_ERROR',
    );
  }

  const extractedCsrf = extractCsrfTokenFromHtml(responseText);
  if (extractedCsrf) {
    setCsrfToken(extractedCsrf);
  }

  if (status === 429) {
    throw new V2exApiError('请求过于频繁，请稍后再试', 429, 'RATE_LIMITED');
  }

  if (isCloudflareChallengeHtml(responseText, cfMitigated)) {
    throw new V2exApiError(
      '站点触发了安全验证，请打开网页登录/验证页面完成后重试',
      status || 403,
      'CHALLENGE_REQUIRED',
    );
  }

  if (status < 200 || status >= 300) {
    if (status === 401) {
      throw new V2exApiError('登录已失效，请重新登录 NodeSeek', 401, 'UNAUTHORIZED');
    }
    throw new V2exApiError(`请求失败 (${status})`, status, 'API_ERROR');
  }

  return {
    html: responseText,
    finalOrigin: resolveTrustedOrigin(finalUrl || origin),
  };
}

export async function requestWeb(path: string, options: WebRequestOptions = {}): Promise<string> {
  const { html } = await requestWebWithMeta(path, options);
  return html;
}

export interface NodeSeekJsonOptions {
  method?: 'GET' | 'POST' | 'DELETE';
  body?: unknown;
  refererPath?: string;
  csrfTokenOverride?: string;
  timeoutMs?: number;
}

export async function requestNodeSeekJson<T>(
  path: string,
  options: NodeSeekJsonOptions = {},
): Promise<T> {
  const origin = runtimeConfig.host;
  const isAbsoluteUrl = /^https?:\/\//i.test(path);
  if (isAbsoluteUrl && !isTrustedNodeSeekUrl(path)) {
    throw new V2exApiError('不允许请求非受信任域名', 400, 'API_ERROR');
  }
  const url = isAbsoluteUrl ? path : `${origin}${path.startsWith('/') ? '' : '/'}${path}`;
  const isTrustedTarget = isTrustedNodeSeekUrl(url);
  const method = options.method ?? 'GET';
  const headers: Record<string, string> = {
    Accept: 'application/json, text/plain, */*',
    'Accept-Language': 'zh-CN,zh-Hans;q=0.9,en-US;q=0.8,en;q=0.7',
    'User-Agent': WEB_USER_AGENT,
    Referer: `${origin}${options.refererPath ?? '/'}`,
  };

  if (method !== 'GET') {
    headers.Origin = origin;
  }

  const csrf = options.csrfTokenOverride ?? getCsrfToken();
  if (isTrustedTarget && csrf) {
    headers['csrf-token'] = csrf;
  }

  if (isTrustedTarget) {
    const cookieHeader = await resolveCookieHeader(false);
    if (cookieHeader) {
      headers.Cookie = cookieHeader;
    }
  }

  let bodyString: string | undefined;
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    bodyString = JSON.stringify(options.body);
  } else if (method === 'POST') {
    headers['Content-Type'] = 'application/json';
    bodyString = '{}';
  }

  let status: number;
  let responseText: string;
  let cfMitigated: string | null = null;

  try {
    if (Platform.OS !== 'web') {
      const xhrRes = await nativeXhrRequest<string>({
        url,
        method,
        headers,
        body: bodyString,
        responseType: 'text',
        timeoutMs: options.timeoutMs,
      });
      status = xhrRes.status;
      responseText = xhrRes.data;
      cfMitigated = xhrRes.cfMitigated;
    } else {
      const res = await fetchWithTimeout(
        url,
        {
          method,
          headers,
          body: bodyString,
          credentials: 'include',
        },
        options.timeoutMs,
      );
      status = res.status;
      cfMitigated = res.headers.get('cf-mitigated');
      responseText = await res.text();
    }
  } catch (err) {
    if (err instanceof V2exApiError) throw err;
    throw new V2exApiError(
      err instanceof Error ? `网络请求失败：${err.message}` : '网络请求失败，请检查网络连接',
      0,
      'NETWORK_ERROR',
    );
  }

  if (status === 429) {
    throw new V2exApiError('触发频率限制，请稍后再试', 429, 'RATE_LIMITED');
  }

  if (isCloudflareChallengeHtml(responseText, cfMitigated)) {
    throw new V2exApiError(
      '请求触发了 Cloudflare 安全验证，请在网页登录页完成验证后重试',
      status || 403,
      'CHALLENGE_REQUIRED',
    );
  }

  if (status === 401) {
    throw new V2exApiError('请先登录 NodeSeek', 401, 'UNAUTHORIZED');
  }

  let parsed: unknown = null;
  if (responseText.trim()) {
    try {
      parsed = JSON.parse(responseText);
    } catch {
      if (status < 200 || status >= 300) {
        if (status === 403) {
          throw new V2exApiError(
            '请求被拒绝 (403)，可能会话或验证已过期，请前往网页登录页刷新状态',
            403,
            'CHALLENGE_REQUIRED',
          );
        }
        throw new V2exApiError(`接口请求失败 (${status})`, status, 'API_ERROR');
      }
      throw new V2exApiError('接口返回格式异常，可能需要重新完成网页登录验证', status, 'API_ERROR');
    }
  }

  if (status < 200 || status >= 300) {
    const errMsg =
      parsed && typeof parsed === 'object'
        ? ((parsed as { message?: string; msg?: string; error?: string }).message ??
            (parsed as { msg?: string }).msg ??
            (parsed as { error?: string }).error)
        : undefined;
    throw new V2exApiError(errMsg || `接口请求失败 (${status})`, status, 'API_ERROR');
  }

  return parsed as T;
}

export async function requestNodeSeekRss(timeoutMs = 8_000): Promise<string> {
  let res: Response;
  try {
    res = await fetchWithTimeout(
      NODESEEK_RSS_URL,
      {
        method: 'GET',
        headers: {
          Accept: 'application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8',
          'User-Agent': WEB_USER_AGENT,
        },
      },
      timeoutMs,
    );
  } catch (err) {
    if (err instanceof V2exApiError) throw err;
    throw new V2exApiError(
      err instanceof Error ? `RSS 请求失败：${err.message}` : 'RSS 请求失败',
      0,
      'NETWORK_ERROR',
    );
  }

  if (!res.ok) {
    throw new V2exApiError(`RSS 请求失败 (${res.status})`, res.status, 'API_ERROR');
  }

  return res.text();
}

export interface V2RequestOptions {
  method?: 'GET' | 'POST' | 'DELETE';
  body?: Record<string, unknown>;
  tokenOverride?: string;
  skipAuthCallback?: boolean;
}

export async function requestV2<T>(path: string, options: V2RequestOptions = {}): Promise<T> {
  return requestNodeSeekJson<T>(path, {
    method: options.method,
    body: options.body,
  });
}

export async function requestV1<T>(path: string, options?: { timeoutMs?: number }): Promise<T> {
  return requestNodeSeekJson<T>(path, {
    method: 'GET',
    timeoutMs: options?.timeoutMs,
  });
}

export async function requestWebImageDataUri(
  pathOrUrl: string,
  options: { refererPath?: string; hostOverride?: string } = {},
): Promise<string> {
  const origin = resolveTrustedOrigin(options.hostOverride);
  const isAbsoluteUrl = /^https?:\/\//i.test(pathOrUrl);
  if (isAbsoluteUrl && !isTrustedNodeSeekUrl(pathOrUrl)) {
    throw new V2exApiError('不允许请求非受信任域名的图片', 400, 'API_ERROR');
  }
  const url = isAbsoluteUrl
    ? pathOrUrl
    : `${origin}${pathOrUrl.startsWith('/') ? '' : '/'}${pathOrUrl}`;

  const headers: Record<string, string> = {
    Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
    'User-Agent': WEB_USER_AGENT,
    Referer: `${origin}${options.refererPath ?? '/signIn.html'}`,
  };

  let status: number;
  let blob: Blob;

  if (Platform.OS !== 'web') {
    const xhrRes = await nativeXhrRequest<Blob>({
      url,
      method: 'GET',
      headers,
      responseType: 'blob',
    });
    status = xhrRes.status;
    blob = xhrRes.data;
  } else {
    const res = await fetchWithTimeout(url, {
      method: 'GET',
      headers,
      credentials: 'include',
    });
    status = res.status;
    blob = await res.blob();
  }

  if (status < 200 || status >= 300) {
    throw new V2exApiError(`图片加载失败 (${status})`, status, 'API_ERROR');
  }

  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string' && reader.result.startsWith('data:')) {
        resolve(reader.result);
      } else {
        reject(new V2exApiError('图片解析失败', 0, 'API_ERROR'));
      }
    };
    reader.onerror = () => {
      reject(new V2exApiError('图片读取失败', 0, 'API_ERROR'));
    };
    reader.readAsDataURL(blob);
  });
}

export const requestHtml = requestWeb;
