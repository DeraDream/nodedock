import * as WebBrowser from 'expo-web-browser';
import { Linking } from 'react-native';
import { openTelegramUniversalLink } from '../../modules/cookie-bridge';
import { setTelegramClient } from '@/store/devicePrefs';
import {
  openExternalUrl,
  setRuntimeExternalLinkMode,
  testTelegramClient,
} from '@/utils/externalLink';
import { resolveTelegramClient, telegramDestination } from '@/utils/telegramLinks';

jest.mock('expo-secure-store', () => ({}));
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('expo-web-browser', () => ({
  openBrowserAsync: jest.fn(),
  WebBrowserPresentationStyle: {},
}));
jest.mock('react-native', () => ({ Platform: { OS: 'ios' }, Linking: { openURL: jest.fn() } }));
jest.mock('../../modules/cookie-bridge', () => ({ openTelegramUniversalLink: jest.fn() }));

beforeEach(() => {
  jest.clearAllMocks();
  setRuntimeExternalLinkMode('in_app');
  setTelegramClient('swiftgram');
});

it.each([
  ['telegram.me/telegram', 'resolve?domain=telegram'],
  ['t.me/s/news/12?comment=4', 'resolve?domain=news&post=12&comment=4'],
  ['t.me/c/123/5/6', 'privatepost?channel=123&post=6&thread=5'],
  ['t.me/+abc-def', 'join?invite=abc-def'],
  ['t.me/joinchat/abc_def', 'join?invite=abc_def'],
  [
    't.me/exampleBot?start=hi%26post%3D2&domain=evil',
    'resolve?domain=exampleBot&start=hi%26post%3D2',
  ],
])('converts %s into a controlled client link', async (path, expected) => {
  await openExternalUrl('https://' + path);
  expect(Linking.openURL).toHaveBeenCalledWith('sg://' + expected);
  expect(WebBrowser.openBrowserAsync).not.toHaveBeenCalled();
});

it.each([
  'https://t.me.example.com/foo',
  'https://t.me@evil.com/foo',
  'https://x@t.me/foo',
  'https://t.me:8443/foo',
  'sg://resolve?domain=foo',
])('does not convert %s', (raw) => {
  expect(telegramDestination(new URL(raw), 'nicegram')).toBeNull();
});

it('does not accept arbitrary schemes from posts or preferences', async () => {
  expect(resolveTelegramClient('constructor')).toBe('system');
  await openExternalUrl('ng://resolve?domain=foo');
  expect(Linking.openURL).not.toHaveBeenCalled();
  expect(WebBrowser.openBrowserAsync).not.toHaveBeenCalled();
});

it('uses the official universal link and falls back in-app without opening another client', async () => {
  setTelegramClient('telegram');
  setRuntimeExternalLinkMode('external');
  jest.mocked(openTelegramUniversalLink).mockResolvedValueOnce(false);
  await openExternalUrl('https://telegram.me/news/22');
  expect(openTelegramUniversalLink).toHaveBeenCalledWith('https://t.me/news/22');
  expect(Linking.openURL).not.toHaveBeenCalled();
  expect(WebBrowser.openBrowserAsync).toHaveBeenCalledWith(
    'https://t.me/news/22',
    expect.anything(),
  );
});

it('falls back on launch failure, but reports failure instead for the test button', async () => {
  setTelegramClient('nicegram');
  jest
    .mocked(Linking.openURL)
    .mockRejectedValueOnce(new Error())
    .mockRejectedValueOnce(new Error());
  await openExternalUrl('https://t.me/news');
  expect(Linking.openURL).toHaveBeenCalledWith('ng://resolve?domain=news');
  expect(await testTelegramClient('ime')).toBe(false);
  expect(Linking.openURL).toHaveBeenCalledWith('tgapp://resolve?domain=telegram');
  expect(WebBrowser.openBrowserAsync).toHaveBeenCalledTimes(1);
});

it('keeps special paths and browser-only mode in the browser', async () => {
  await openExternalUrl('https://t.me/proxy?server=example.org');
  setTelegramClient('browser');
  await openExternalUrl('https://t.me/news');
  expect(WebBrowser.openBrowserAsync).toHaveBeenCalledTimes(2);
  expect(Linking.openURL).not.toHaveBeenCalled();
});

it('uses tg for system selection and preserves normal external browsing', async () => {
  setTelegramClient('system');
  setRuntimeExternalLinkMode('external');
  await openExternalUrl('https://t.me/news');
  await openExternalUrl('https://example.org/news');
  expect(Linking.openURL).toHaveBeenCalledWith('tg://resolve?domain=news');
  expect(Linking.openURL).toHaveBeenCalledWith('https://example.org/news');
});
