import React, { useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { WebView, type WebViewMessageEvent, type WebViewNavigation } from 'react-native-webview';
import type { ShouldStartLoadRequest } from 'react-native-webview/lib/WebViewTypes';

import { WEB_USER_AGENT } from '@/api/client';
import { DEFAULT_API_HOST } from '@/api/config';
import {
  registerNodeSeekWebActionDriver,
  type WebActionBridgeResult,
  type WebActionTask,
} from '@/services/nodeseekWebActionBridge';
import { useAuth } from '@/store/AuthProvider';
import {
  ensureCookieHeaderInWebView,
  getCachedNodeSeekCookieHeader,
  syncWebViewCookies,
} from '@/utils/cookieBridge';

const WEBVIEW_ORIGIN_WHITELIST = ['https://*', 'about:*', 'blob:*', 'data:*'];

interface WebViewHandle {
  injectJavaScript: (script: string) => void;
  reload: () => void;
}

function stripHash(rawUrl: string): string {
  const idx = rawUrl.indexOf('#');
  return (idx >= 0 ? rawUrl.slice(0, idx) : rawUrl).replace(/\/+$/, '');
}

function isNodeSeekUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase();
    return (
      parsed.protocol === 'https:' && (host === 'nodeseek.com' || host.endsWith('.nodeseek.com'))
    );
  } catch {
    return false;
  }
}

function isChallengeUrl(rawUrl: string): boolean {
  try {
    const host = new URL(rawUrl).hostname.toLowerCase();
    return host === 'challenges.cloudflare.com' || host.endsWith('.cloudflare.com');
  } catch {
    return rawUrl.includes('challenges.cloudflare.com');
  }
}

interface LoadWaiter {
  resolve: (
    result: { ok: true; url: string } | { ok: false; reason: string; message?: string },
  ) => void;
  timer: ReturnType<typeof setTimeout>;
}

interface PendingBridgeCall {
  resolve: (res: WebActionBridgeResult) => void;
  timer: ReturnType<typeof setTimeout>;
  captureTopFrameNavigation?: boolean;
}

export function NodeSeekWebActionHost() {
  const { hasWebSession, webSession } = useAuth();
  // Never pass 'about:blank' as source.uri on iOS: RNCWebView treats non-http(s) URIs as file URLs
  // and calls WKWebView.loadFileURL, which throws NSInvalidArgumentException.
  const [targetUri, setTargetUri] = useState<string | null>(null);
  if (!hasWebSession && targetUri !== null) {
    setTargetUri(null);
  }

  useEffect(() => {
    if (Platform.OS === 'web' || !hasWebSession) return;
    void ensureCookieHeaderInWebView('nodeseek.com', webSession?.cookie);
  }, [hasWebSession, webSession?.cookie]);

  const webViewRef = useRef<WebViewHandle | null>(null);
  const webSessionCookieRef = useRef<string | undefined>(webSession?.cookie);
  const currentTargetRef = useRef<string>('');
  const loadedUrlRef = useRef<string>('');
  const isLoadingRef = useRef<boolean>(false);
  const activeWriteCountRef = useRef<number>(0);
  const loadWaitersRef = useRef<Set<LoadWaiter>>(new Set());
  const pendingCallsRef = useRef<Map<string, PendingBridgeCall>>(new Map());

  useEffect(() => {
    webSessionCookieRef.current = webSession?.cookie;
    // When the user completes `/web-signin` re-authentication, invalidate any previously loaded guest DOM
    // in the hidden WebView so the next action reloads with the fresh authenticated cookies.
    loadedUrlRef.current = '';
  }, [webSession?.cookie, webSession?.loggedInAt]);

  const settleLoadWaiters = (
    outcome: { ok: true; url: string } | { ok: false; reason: string; message?: string },
  ) => {
    const waiters = Array.from(loadWaitersRef.current);
    loadWaitersRef.current.clear();
    for (const w of waiters) {
      clearTimeout(w.timer);
      w.resolve(outcome);
    }
  };

  useEffect(() => {
    if (Platform.OS === 'web' || !hasWebSession) {
      registerNodeSeekWebActionDriver(null);
      currentTargetRef.current = '';
      loadedUrlRef.current = '';
      isLoadingRef.current = false;
      activeWriteCountRef.current = 0;
      return;
    }

    void ensureCookieHeaderInWebView('nodeseek.com', webSessionCookieRef.current).then(() =>
      syncWebViewCookies('nodeseek.com'),
    );

    const navigateTo = (nextUrl: string, timeoutMs: number) =>
      new Promise<{ ok: true; url: string } | { ok: false; reason: string; message?: string }>(
        (resolve) => {
          if (!isNodeSeekUrl(nextUrl)) {
            resolve({ ok: false, reason: 'invalid_url', message: '无效的目标页面地址' });
            return;
          }

          const timer = setTimeout(() => {
            for (const w of loadWaitersRef.current) {
              if (w.resolve === resolve) {
                loadWaitersRef.current.delete(w);
                break;
              }
            }
            resolve({
              ok: false,
              reason: 'page_load_timeout',
              message: '页面加载超时，请稍后重试',
            });
          }, timeoutMs);

          loadWaitersRef.current.add({ resolve, timer });
          isLoadingRef.current = true;
          loadedUrlRef.current = '';

          if (
            currentTargetRef.current &&
            stripHash(currentTargetRef.current) === stripHash(nextUrl) &&
            webViewRef.current
          ) {
            webViewRef.current.injectJavaScript(
              `window.location.replace(${JSON.stringify(nextUrl)}); true;`,
            );
          } else {
            currentTargetRef.current = nextUrl;
            setTargetUri(nextUrl);
          }
        },
      );

    registerNodeSeekWebActionDriver({
      isReady: () => true,
      prewarm: (url: string) => {
        if (!isNodeSeekUrl(url)) return;
        if (
          activeWriteCountRef.current > 0 ||
          pendingCallsRef.current.size > 0 ||
          isLoadingRef.current
        ) {
          return;
        }
        if (loadedUrlRef.current && stripHash(loadedUrlRef.current) === stripHash(url)) return;
        if (currentTargetRef.current && stripHash(currentTargetRef.current) === stripHash(url)) {
          return;
        }
        isLoadingRef.current = true;
        currentTargetRef.current = url;
        setTargetUri(url);
      },
      execute: async (task: WebActionTask): Promise<WebActionBridgeResult> => {
        const isReadOnlyShared = Boolean(task.readOnlyShared);
        if (!isReadOnlyShared) {
          activeWriteCountRef.current += 1;
        }
        try {
          if (task.forceReload) {
            await ensureCookieHeaderInWebView(
              'nodeseek.com',
              getCachedNodeSeekCookieHeader() || webSessionCookieRef.current,
            );
          }

          const desiredClean = stripHash(task.targetUrl);
          const loadedClean = loadedUrlRef.current ? stripHash(loadedUrlRef.current) : '';

          const canReuseCurrent =
            !task.forceReload &&
            Boolean(webViewRef.current) &&
            !isLoadingRef.current &&
            Boolean(loadedClean) &&
            (loadedClean === desiredClean ||
              (Boolean(task.reuseAnyNodeSeekPage) && isNodeSeekUrl(loadedUrlRef.current)));

          if (!canReuseCurrent) {
            let loadOutcome:
              { ok: true; url: string } | { ok: false; reason: string; message?: string };

            const canWaitOnInFlight =
              !task.forceReload &&
              isLoadingRef.current &&
              Boolean(currentTargetRef.current) &&
              (stripHash(currentTargetRef.current) === desiredClean ||
                (Boolean(task.reuseAnyNodeSeekPage) && isNodeSeekUrl(currentTargetRef.current)));

            if (canWaitOnInFlight) {
              loadOutcome = await new Promise((resolve) => {
                const timer = setTimeout(
                  () => {
                    for (const w of loadWaitersRef.current) {
                      if (w.resolve === resolve) {
                        loadWaitersRef.current.delete(w);
                        break;
                      }
                    }
                    resolve({
                      ok: false,
                      reason: 'page_load_timeout',
                      message: '页面加载超时，请稍后重试',
                    });
                  },
                  Math.min(14_000, task.timeoutMs),
                );
                loadWaitersRef.current.add({ resolve, timer });
              });
            } else if (isReadOnlyShared && activeWriteCountRef.current > 0) {
              // Never let a background read-only fetch hijack top-level WebView URL while a write action is running!
              return {
                ok: false,
                reason: 'busy_writing',
                message: '正在执行交互操作',
              };
            } else {
              loadOutcome = await navigateTo(task.targetUrl, Math.min(14_000, task.timeoutMs));
            }

            if (!loadOutcome.ok) {
              return {
                ok: false,
                reason: loadOutcome.reason,
                message: loadOutcome.message,
              };
            }

            // Give ES module scripts (Vue / CodeMirror) a brief tick to mount after loadEnd
            await new Promise((r) => setTimeout(r, 220));
          }

          const handle = webViewRef.current;
          if (!handle) {
            return { ok: false, reason: 'webview_unavailable', message: '页面环境未就绪' };
          }

          const result = await new Promise<WebActionBridgeResult>((resolve) => {
            const timer = setTimeout(() => {
              pendingCallsRef.current.delete(task.requestId);
              resolve({
                ok: false,
                reason: 'submit_timeout',
                message: '请求响应超时，请稍后重试',
              });
            }, task.timeoutMs + 1500);

            pendingCallsRef.current.set(task.requestId, {
              resolve,
              timer,
              captureTopFrameNavigation: task.captureTopFrameNavigation,
            });
            handle.injectJavaScript(task.buildScript(task.requestId, task.timeoutMs));
          });

          if (task.refreshAfterSuccess && result.ok && isNodeSeekUrl(task.targetUrl)) {
            currentTargetRef.current = task.targetUrl;
            loadedUrlRef.current = '';
            isLoadingRef.current = true;
            handle.injectJavaScript(
              `window.location.replace(${JSON.stringify(task.targetUrl)}); true;`,
            );
          }

          return result;
        } finally {
          if (!isReadOnlyShared) {
            activeWriteCountRef.current = Math.max(0, activeWriteCountRef.current - 1);
          }
        }
      },
    });

    const pendingCalls = pendingCallsRef.current;
    return () => {
      registerNodeSeekWebActionDriver(null);
      settleLoadWaiters({ ok: false, reason: 'unmounted' });
      for (const call of pendingCalls.values()) {
        clearTimeout(call.timer);
        call.resolve({ ok: false, reason: 'unmounted' });
      }
      pendingCalls.clear();
    };
  }, [hasWebSession]);

  if (Platform.OS === 'web' || !hasWebSession || !targetUri || !isNodeSeekUrl(targetUri)) {
    return null;
  }

  const handleShouldStartLoad = (request: ShouldStartLoadRequest): boolean => {
    const url = (request.url || '').trim();
    if (!url) return false;
    const lower = url.toLowerCase();
    if (lower.startsWith('about:') || lower.startsWith('blob:') || lower.startsWith('data:')) {
      return true;
    }

    if (isChallengeUrl(url)) {
      isLoadingRef.current = false;
      settleLoadWaiters({
        ok: false,
        reason: 'challenge_required',
        message: '需要完成安全验证，请在登录页面完成验证后重试',
      });
      return false;
    }

    if (request.isTopFrame === false) {
      return isNodeSeekUrl(url);
    }

    // If an active bridge script clicked "编辑" and the page wants to open a dedicated edit route
    // (e.g. /new-discussion?...), capture that URL so Stage 2 can drive the edit page.
    // Ordinary navigations (reloads, hash/query changes after saving) are NOT treated as edit pages.
    const looksLikeEditRoute = (rawUrl: string): boolean => {
      try {
        const parsed = new URL(rawUrl);
        if (/^\/post-\d+/i.test(parsed.pathname)) return false;
        return /\/new-discussion|\/edit/i.test(parsed.pathname) || /[?&]edit/i.test(parsed.search);
      } catch {
        return false;
      }
    };

    if (isNodeSeekUrl(url) && pendingCallsRef.current.size > 0 && looksLikeEditRoute(url)) {
      const currentClean = stripHash(loadedUrlRef.current || currentTargetRef.current);
      const nextClean = stripHash(url);
      if (currentClean && nextClean && currentClean !== nextClean) {
        for (const [reqId, pending] of pendingCallsRef.current.entries()) {
          if (pending.captureTopFrameNavigation) {
            clearTimeout(pending.timer);
            pendingCallsRef.current.delete(reqId);
            pending.resolve({
              ok: true,
              reason: 'follow_edit_url',
              data: { editUrl: url },
            });
            return false;
          }
        }
      }
    }

    return isNodeSeekUrl(url);
  };

  const handleNavigationStateChange = (navState: WebViewNavigation) => {
    if (!navState.loading && navState.url && isNodeSeekUrl(navState.url)) {
      loadedUrlRef.current = navState.url;
    }
  };

  const handleLoadEnd = (event: { nativeEvent: { url?: string } }) => {
    const finalUrl = event.nativeEvent.url || currentTargetRef.current;
    isLoadingRef.current = false;
    if (finalUrl && isNodeSeekUrl(finalUrl)) {
      loadedUrlRef.current = finalUrl;
    }
    if (finalUrl && isChallengeUrl(finalUrl)) {
      settleLoadWaiters({
        ok: false,
        reason: 'challenge_required',
        message: '需要完成安全验证，请在登录页面完成验证后重试',
      });
      return;
    }
    settleLoadWaiters({ ok: true, url: finalUrl || DEFAULT_API_HOST });
  };

  const handleError = () => {
    isLoadingRef.current = false;
    settleLoadWaiters({
      ok: false,
      reason: 'network_error',
      message: '页面加载失败，请检查网络连接',
    });
  };

  const handleMessage = (event: WebViewMessageEvent) => {
    const raw = event.nativeEvent.data;
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw) as {
        __nsBridge?: boolean;
        requestId?: string;
        payload?: WebActionBridgeResult;
      };
      if (!parsed?.__nsBridge || !parsed.requestId) return;
      const pending = pendingCallsRef.current.get(parsed.requestId);
      if (!pending) return;
      clearTimeout(pending.timer);
      pendingCallsRef.current.delete(parsed.requestId);
      pending.resolve(parsed.payload ?? { ok: false, reason: 'empty_payload' });
    } catch {
      // ignore unrelated messages
    }
  };

  return (
    <View pointerEvents="none" accessible={false} style={styles.offscreenHost}>
      <WebView
        ref={(instance) => {
          webViewRef.current = instance as unknown as WebViewHandle | null;
        }}
        source={{ uri: targetUri }}
        userAgent={WEB_USER_AGENT}
        originWhitelist={WEBVIEW_ORIGIN_WHITELIST}
        sharedCookiesEnabled
        thirdPartyCookiesEnabled={false}
        javaScriptEnabled
        domStorageEnabled
        setSupportMultipleWindows={false}
        onShouldStartLoadWithRequest={handleShouldStartLoad}
        onNavigationStateChange={handleNavigationStateChange}
        onLoadEnd={handleLoadEnd}
        onError={handleError}
        onMessage={handleMessage}
        style={styles.webview}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  offscreenHost: {
    position: 'absolute',
    left: -9999,
    top: -9999,
    width: 390,
    height: 844,
    opacity: 0.01,
    overflow: 'hidden',
  },
  webview: {
    width: 390,
    height: 844,
  },
});
