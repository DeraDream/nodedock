import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { Linking, Platform } from 'react-native';

import { getDevicePrefs } from '@/store/devicePrefs';
import { telegramDestination, type TelegramClient } from '@/utils/telegramLinks';

import { openTelegramUniversalLink } from '../../modules/cookie-bridge';

export type ExternalLinkMode = 'in_app' | 'external';

let runtimeExternalLinkMode: ExternalLinkMode = 'in_app';

export function setRuntimeExternalLinkMode(mode: ExternalLinkMode): void {
  runtimeExternalLinkMode = mode;
}

export function getRuntimeExternalLinkMode(): ExternalLinkMode {
  return runtimeExternalLinkMode;
}

const ALLOWED_EXTERNAL_PROTOCOLS = new Set(['http:', 'https:']);

export function normalizeSafeExternalUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  const candidate = trimmed.startsWith('//') ? `https:${trimmed}` : trimmed;
  try {
    const parsed = new URL(candidate);
    if (!ALLOWED_EXTERNAL_PROTOCOLS.has(parsed.protocol.toLowerCase())) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

function shouldUseAuthenticatedWebView(safeUrl: string): boolean {
  if (Platform.OS === 'web') return false;
  try {
    const parsed = new URL(safeUrl);
    const host = parsed.hostname.toLowerCase();
    // Only real NodeSeek / NodeImage web pages need the shared login session.
    // Image files and CDN hosts (cdn.nodeimage.com, /static/...) keep using the system browser,
    // which also works when opened from inside an RN <Modal> such as the image gallery.
    const isPageHost =
      host === 'nodeseek.com' ||
      host === 'www.nodeseek.com' ||
      host === 'nodeimage.com' ||
      host === 'www.nodeimage.com';
    if (!isPageHost) return false;
    if (/\.(png|jpe?g|gif|webp|avif|svg|bmp|ico)$/i.test(parsed.pathname)) return false;
    if (/^\/(static|avatar)\//i.test(parsed.pathname)) return false;
    return true;
  } catch {
    return false;
  }
}

export async function testTelegramClient(client: TelegramClient): Promise<boolean> {
  const target = telegramDestination(new URL('https://t.me/telegram'), client);
  if (!target) return false;
  if (target.app) return tryTelegramClient(target.app, client);
  await openBrowser(target.web);
  return true;
}

async function tryTelegramClient(app: string, client: TelegramClient): Promise<boolean> {
  try {
    if (client === 'telegram') return await openTelegramUniversalLink(app);
    await Linking.openURL(app);
    return true;
  } catch {
    return false;
  }
}

export async function openExternalUrl(url: string): Promise<void> {
  const safeUrl = normalizeSafeExternalUrl(url);
  if (!safeUrl) return;

  if (Platform.OS === 'ios') {
    const { telegramClient } = getDevicePrefs();
    const target = telegramDestination(new URL(safeUrl), telegramClient);
    if (target) {
      if (target.app && (await tryTelegramClient(target.app, telegramClient))) return;
      // 不再用 Linking 打开 HTTPS，否则系统可能跳到未选择的客户端。
      return openBrowser(target.web);
    }
  }

  if (runtimeExternalLinkMode === 'external') {
    try {
      await Linking.openURL(safeUrl);
      return;
    } catch {
      // Fallback to in-app browser if the system cannot handle the URL
    }
  }

  // SFSafariViewController (expo-web-browser) is isolated from the app's WKWebsiteDataStore,
  // so opening nodeseek.com or nodeimage.com in it loses the user's app login session.
  // Route NodeSeek & NodeImage pages through our shared-cookie WKWebView screen instead.
  if (shouldUseAuthenticatedWebView(safeUrl)) {
    router.push({
      pathname: '/in-app-browser',
      params: { url: safeUrl },
    });
    return;
  }

  return openBrowser(safeUrl);
}

async function openBrowser(safeUrl: string): Promise<void> {
  try {
    await WebBrowser.openBrowserAsync(
      safeUrl,
      Platform.OS === 'ios'
        ? {
            presentationStyle: WebBrowser.WebBrowserPresentationStyle.PAGE_SHEET,
            dismissButtonStyle: 'done',
          }
        : undefined,
    );
  } catch {
    // Ignore browser launch failures for malformed or cancelled requests
  }
}
