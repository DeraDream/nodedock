import Ionicons from '@react-native-vector-icons/ionicons';
import { useQueryClient } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Platform,
  Pressable,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView, type WebViewNavigation } from 'react-native-webview';
import type { ShouldStartLoadRequest } from 'react-native-webview/lib/WebViewTypes';

import { clearWebGetMicroCache, WEB_USER_AGENT } from '@/api';
import { useAuth } from '@/store/AuthProvider';
import { useAppTheme } from '@/theme/ThemeProvider';
import { spacing, typography } from '@/theme/tokens';
import { ensureCookieHeaderInWebView, syncWebViewCookies } from '@/utils/cookieBridge';
import { normalizeSafeExternalUrl } from '@/utils/externalLink';

const WEBVIEW_ORIGIN_WHITELIST = ['https://*', 'http://*', 'about:*', 'blob:*', 'data:*'];

function isAllowedInAppBrowserHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return (
    lower === 'nodeseek.com' ||
    lower.endsWith('.nodeseek.com') ||
    lower === 'nodeimage.com' ||
    lower.endsWith('.nodeimage.com')
  );
}

interface BrowserWebViewHandle {
  goBack: () => void;
  goForward: () => void;
  reload: () => void;
}

export default function InAppBrowserScreen() {
  const { url: rawParamUrl, verify: rawVerify } = useLocalSearchParams<{
    url?: string | string[];
    verify?: string | string[];
  }>();
  const { colors } = useAppTheme();
  const { webSession } = useAuth();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const isVerifyMode = (Array.isArray(rawVerify) ? rawVerify[0] : rawVerify) === '1';

  const initialUrl = useMemo(() => {
    const raw = Array.isArray(rawParamUrl) ? rawParamUrl[0] : rawParamUrl;
    return normalizeSafeExternalUrl(raw ?? '') ?? 'https://www.nodeseek.com/';
  }, [rawParamUrl]);

  const webViewRef = useRef<BrowserWebViewHandle | null>(null);
  const [cookiesReady, setCookiesReady] = useState(false);
  const [currentUrl, setCurrentUrl] = useState(initialUrl);
  const [pageTitle, setPageTitle] = useState('');
  const [loading, setLoading] = useState(true);
  const [canGoBack, setCanGoBack] = useState(false);
  const [canGoForward, setCanGoForward] = useState(false);

  const syncCookiesAndRetryFailedQueries = useCallback(async () => {
    await syncWebViewCookies('nodeseek.com');
    clearWebGetMicroCache();
    void queryClient.refetchQueries({
      predicate: (query) => query.state.status === 'error',
    });
  }, [queryClient]);

  useEffect(() => {
    let active = true;
    (async () => {
      await ensureCookieHeaderInWebView('nodeseek.com', webSession?.cookie);
      await ensureCookieHeaderInWebView('nodeimage.com', null);
      if (active) {
        setCookiesReady(true);
      }
    })();
    return () => {
      active = false;
      void syncCookiesAndRetryFailedQueries();
    };
  }, [syncCookiesAndRetryFailedQueries, webSession?.cookie]);

  const hostLabel = useMemo(() => {
    try {
      return new URL(currentUrl).hostname;
    } catch {
      return 'nodeseek.com';
    }
  }, [currentUrl]);

  const handleShouldStartLoadWithRequest = (request: ShouldStartLoadRequest): boolean => {
    // 仅对主框架导航生效，不拦截子框架（如内嵌验证码、媒体 iframe）
    if (request.isTopFrame === false) {
      return true;
    }

    const url = request.url;
    if (!url || url === 'about:blank' || url.startsWith('data:') || url.startsWith('blob:')) {
      return true;
    }

    try {
      const parsed = new URL(url);
      if (parsed.protocol === 'https:') {
        if (isAllowedInAppBrowserHost(parsed.hostname)) {
          return true;
        }
        void Linking.openURL(url).catch(() => {});
        return false;
      }
      if (parsed.protocol === 'http:' && !isAllowedInAppBrowserHost(parsed.hostname)) {
        void Linking.openURL(url).catch(() => {});
        return false;
      }
    } catch {
      return true;
    }

    return true;
  };

  const handleNavChange = (navState: WebViewNavigation) => {
    if (navState.url) {
      setCurrentUrl(navState.url);
    }
    if (navState.title) {
      setPageTitle(navState.title);
    }
    setCanGoBack(Boolean(navState.canGoBack));
    setCanGoForward(Boolean(navState.canGoForward));
  };

  const handleOpenExternal = async () => {
    try {
      await Linking.openURL(currentUrl);
    } catch {
      // ignore
    }
  };

  const handleShare = async () => {
    try {
      await Share.share({
        message: Platform.OS === 'android' ? currentUrl : undefined,
        url: currentUrl,
        title: pageTitle || hostLabel,
      });
    } catch {
      // ignore
    }
  };

  return (
    <View style={[styles.root, { backgroundColor: colors.card }]}>
      <Stack.Screen options={{ headerShown: false }} />

      {/* Top Header */}
      <View
        style={[
          styles.header,
          {
            borderBottomColor: colors.divider,
            paddingTop: insets.top + 6,
          },
        ]}
      >
        <Pressable
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="关闭浏览器"
          onPress={() => {
            void syncCookiesAndRetryFailedQueries().finally(() => {
              if (router.canGoBack()) {
                router.back();
              } else {
                router.replace('/');
              }
            });
          }}
          style={({ pressed }) => [styles.headerSideBtn, pressed && { opacity: 0.6 }]}
        >
          <Text style={[typography.body, { color: colors.brand, fontWeight: '600' }]}>完成</Text>
        </Pressable>

        <View style={styles.titleCenter}>
          <Text
            numberOfLines={1}
            style={[
              typography.body,
              { color: colors.textPrimary, fontWeight: '600', fontSize: 15 },
            ]}
          >
            {pageTitle || hostLabel}
          </Text>
          <View style={styles.hostRow}>
            <Ionicons name="lock-closed" size={10} color={colors.textTertiary} />
            <Text
              numberOfLines={1}
              style={[typography.metadata, { color: colors.textTertiary, fontSize: 11 }]}
            >
              {hostLabel}
            </Text>
          </View>
        </View>

        <Pressable
          hitSlop={10}
          onPress={() => void handleOpenExternal()}
          accessibilityLabel="在系统浏览器中打开"
          style={({ pressed }) => [
            styles.headerSideBtn,
            styles.headerRightBtn,
            pressed && { opacity: 0.6 },
          ]}
        >
          <Ionicons name="compass-outline" size={21} color={colors.brand} />
        </Pressable>
      </View>

      {isVerifyMode ? (
        <View
          style={[
            styles.verifyHintBar,
            {
              backgroundColor: `${colors.brand}14`,
              borderBottomColor: colors.divider,
            },
          ]}
        >
          <Ionicons name="shield-checkmark-outline" size={15} color={colors.brand} />
          <Text style={[styles.verifyHintText, { color: colors.textPrimary }]}>
            完成页面验证并显示正常网页后，点左上角「完成」将自动返回并刷新
          </Text>
        </View>
      ) : null}

      {/* Main Authenticated WKWebView */}
      <View style={styles.webWrap}>
        {cookiesReady ? (
          <WebView
            ref={(instance) => {
              webViewRef.current = instance as unknown as BrowserWebViewHandle | null;
            }}
            source={{ uri: initialUrl }}
            userAgent={WEB_USER_AGENT}
            originWhitelist={WEBVIEW_ORIGIN_WHITELIST}
            sharedCookiesEnabled
            thirdPartyCookiesEnabled
            javaScriptEnabled
            domStorageEnabled
            allowsBackForwardNavigationGestures
            onLoadStart={() => setLoading(true)}
            onLoadEnd={() => {
              setLoading(false);
              void syncWebViewCookies('nodeseek.com');
            }}
            onNavigationStateChange={handleNavChange}
            onShouldStartLoadWithRequest={handleShouldStartLoadWithRequest}
            style={styles.webView}
          />
        ) : null}

        {loading || !cookiesReady ? (
          <View pointerEvents="none" style={styles.loadingBadge}>
            <ActivityIndicator size="small" color={colors.brand} />
          </View>
        ) : null}
      </View>

      {/* Bottom Browser Toolbar */}
      <View
        style={[
          styles.toolbar,
          {
            backgroundColor: colors.card,
            borderTopColor: colors.divider,
            paddingBottom: Math.max(insets.bottom, 10),
          },
        ]}
      >
        <Pressable
          hitSlop={10}
          disabled={!canGoBack}
          accessibilityRole="button"
          accessibilityLabel="后退"
          onPress={() => {
            webViewRef.current?.goBack();
          }}
          style={({ pressed }) => [
            styles.toolBtn,
            (!canGoBack || pressed) && { opacity: !canGoBack ? 0.3 : 0.6 },
          ]}
        >
          <Ionicons name="chevron-back" size={22} color={colors.brand} />
        </Pressable>

        <Pressable
          hitSlop={10}
          disabled={!canGoForward}
          accessibilityRole="button"
          accessibilityLabel="前进"
          onPress={() => {
            webViewRef.current?.goForward();
          }}
          style={({ pressed }) => [
            styles.toolBtn,
            (!canGoForward || pressed) && { opacity: !canGoForward ? 0.3 : 0.6 },
          ]}
        >
          <Ionicons name="chevron-forward" size={22} color={colors.brand} />
        </Pressable>

        <Pressable
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="刷新页面"
          onPress={() => {
            webViewRef.current?.reload();
          }}
          style={({ pressed }) => [styles.toolBtn, pressed && { opacity: 0.6 }]}
        >
          <Ionicons name="reload" size={19} color={colors.brand} />
        </Pressable>

        <Pressable
          hitSlop={10}
          onPress={() => void handleShare()}
          style={({ pressed }) => [styles.toolBtn, pressed && { opacity: 0.6 }]}
        >
          <Ionicons name="share-outline" size={20} color={colors.brand} />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: spacing.sm,
  },
  headerSideBtn: {
    minWidth: 44,
    justifyContent: 'center',
  },
  headerRightBtn: {
    alignItems: 'flex-end',
  },
  titleCenter: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 1,
  },
  hostRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  verifyHintBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: spacing.lg,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  verifyHintText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 16,
  },
  webWrap: {
    flex: 1,
  },
  webView: {
    flex: 1,
  },
  loadingBadge: {
    position: 'absolute',
    top: 10,
    right: 14,
  },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  toolBtn: {
    width: 44,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
