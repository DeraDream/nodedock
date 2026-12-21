import * as BackgroundTask from 'expo-background-task';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { router, useNavigationContainerRef } from 'expo-router';
import * as TaskManager from 'expo-task-manager';
import { useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';

import { configureApiClient } from '@/api/client';
import type { WebSession } from '@/api/types';
import { web } from '@/api/web';
import { resetKeywordAlertBaseline, runKeywordAlertCheck } from '@/services/keywordAlertCheck';
import { dispatchNotificationNavigation } from '@/services/notificationNavigation';
import {
  DEFAULT_QUIET_END_MINUTES,
  DEFAULT_QUIET_HOURS_SETTINGS,
  DEFAULT_QUIET_START_MINUTES,
  isInQuietHours,
  normalizeMinutesOfDay,
  parseQuietMinutes,
  type QuietHoursSettings,
} from '@/services/quietHours';
import { readKeywordAlertSettings, saveKeywordAlertEnabled } from '@/store/keywordAlerts';
import {
  deletePrefItem,
  getPrefItem,
  getSecureItem,
  setPrefItem,
  STORAGE_KEYS,
} from '@/store/storage';
import { logger } from '@/utils/logger';

// 保留历史字符串值不改，避免已安装用户的后台任务注册或 Android 通知渠道失效
export const NOTIFICATION_BG_TASK = 'V2EX_BACKGROUND_NOTIFICATIONS_TASK';
const ANDROID_CHANNEL_ID = 'v2ex-messages';

if (Platform.OS !== 'web') {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: true,
    }),
  });
}

async function ensureAndroidChannel(): Promise<void> {
  if (Platform.OS !== 'android') return;
  try {
    await Notifications.setNotificationChannelAsync(ANDROID_CHANNEL_ID, {
      name: '消息提醒',
      importance: AndroidImportance.DEFAULT,
      vibrationPattern: [0, 200, 150, 200],
    });
  } catch {
    // Ignore channel setup failures
  }
}

export async function syncAppBadgeCount(count: number): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    await Notifications.setBadgeCountAsync(Math.max(0, Math.floor(count)));
  } catch {
    // Ignore badge API errors on unsupported devices
  }
}

export async function getBackgroundNotificationsEnabled(): Promise<boolean> {
  const saved = await getPrefItem(STORAGE_KEYS.BG_NOTIFICATIONS_ENABLED);
  return saved === '1';
}

type QuietHoursListener = (settings: QuietHoursSettings) => void;
const quietHoursListeners = new Set<QuietHoursListener>();
let cachedQuietHours: QuietHoursSettings | null = null;

function notifyQuietHoursListeners(settings: QuietHoursSettings): void {
  cachedQuietHours = settings;
  for (const listener of quietHoursListeners) {
    listener(settings);
  }
}

export async function getQuietHoursSettings(): Promise<QuietHoursSettings> {
  const [quietRaw, startRaw, endRaw] = await Promise.all([
    getPrefItem(STORAGE_KEYS.NOTIFY_QUIET_HOURS_ENABLED),
    getPrefItem(STORAGE_KEYS.NOTIFY_QUIET_HOURS_START_MINUTES),
    getPrefItem(STORAGE_KEYS.NOTIFY_QUIET_HOURS_END_MINUTES),
  ]);

  const settings: QuietHoursSettings = {
    enabled:
      quietRaw === null ? DEFAULT_QUIET_HOURS_SETTINGS.enabled : quietRaw === '1',
    startMinutes: parseQuietMinutes(startRaw, DEFAULT_QUIET_START_MINUTES),
    endMinutes: parseQuietMinutes(endRaw, DEFAULT_QUIET_END_MINUTES),
  };

  cachedQuietHours = settings;
  return settings;
}

export async function setQuietHoursSettings(
  partial: Partial<QuietHoursSettings>,
): Promise<QuietHoursSettings> {
  const prev = cachedQuietHours ?? (await getQuietHoursSettings());
  const next: QuietHoursSettings = {
    enabled: partial.enabled ?? prev.enabled,
    startMinutes:
      partial.startMinutes !== undefined
        ? normalizeMinutesOfDay(partial.startMinutes, prev.startMinutes)
        : prev.startMinutes,
    endMinutes:
      partial.endMinutes !== undefined
        ? normalizeMinutesOfDay(partial.endMinutes, prev.endMinutes)
        : prev.endMinutes,
  };

  notifyQuietHoursListeners(next);

  await Promise.all([
    setPrefItem(STORAGE_KEYS.NOTIFY_QUIET_HOURS_ENABLED, next.enabled ? '1' : '0'),
    setPrefItem(STORAGE_KEYS.NOTIFY_QUIET_HOURS_START_MINUTES, String(next.startMinutes)),
    setPrefItem(STORAGE_KEYS.NOTIFY_QUIET_HOURS_END_MINUTES, String(next.endMinutes)),
  ]);

  return next;
}

export function useQuietHoursSettings(): {
  settings: QuietHoursSettings;
  isLoaded: boolean;
} {
  const [settings, setSettings] = useState<QuietHoursSettings>(
    () => cachedQuietHours ?? DEFAULT_QUIET_HOURS_SETTINGS,
  );
  const [isLoaded, setIsLoaded] = useState<boolean>(() => cachedQuietHours !== null);

  useEffect(() => {
    let active = true;
    const listener: QuietHoursListener = (next) => {
      setSettings(next);
      setIsLoaded(true);
    };
    quietHoursListeners.add(listener);

    void getQuietHoursSettings().then((loaded) => {
      if (!active) return;
      setSettings(loaded);
      setIsLoaded(true);
    });

    return () => {
      active = false;
      quietHoursListeners.delete(listener);
    };
  }, []);

  return { settings, isLoaded };
}

async function isCurrentlyInQuietHours(now = new Date()): Promise<boolean> {
  const settings = await getQuietHoursSettings();
  return isInQuietHours(now, settings);
}

async function hydrateCredentialsForBackground(): Promise<WebSession | null> {
  const savedWebJson = await getSecureItem(STORAGE_KEYS.WEB_SESSION);

  let webSession: WebSession | null = null;
  if (savedWebJson) {
    try {
      const parsed = JSON.parse(savedWebJson) as Partial<WebSession>;
      if (parsed.username) {
        webSession = {
          username: parsed.username,
          avatar: parsed.avatar,
          once: parsed.once,
          loggedInAt: parsed.loggedInAt ?? Date.now(),
        };
      }
    } catch {
      webSession = null;
    }
  }

  configureApiClient({
    webSession,
  });

  return webSession;
}

/**
 * 检查 NodeSeek 新消息并发送本地通知（后台任务与前台复用）
 */
export async function checkAndNotifyNewMessages(): Promise<boolean> {
  if (Platform.OS === 'web') return false;

  const enabled = await getBackgroundNotificationsEnabled();
  if (!enabled) return false;

  const webSession = await hydrateCredentialsForBackground();
  if (!webSession) return false;

  await ensureAndroidChannel();

  const balance = await web.members.balance();
  const unread = balance?.unreadNotifications ?? 0;
  await syncAppBadgeCount(unread);

  if (await isCurrentlyInQuietHours()) {
    return false;
  }

  const prevRaw = await getPrefItem(STORAGE_KEYS.LAST_NOTIFIED_UNREAD_COUNT);
  const prevUnread = prevRaw ? Number(prevRaw) : 0;
  await setPrefItem(STORAGE_KEYS.LAST_NOTIFIED_UNREAD_COUNT, String(unread));

  if (unread > prevUnread) {
    await Notifications.scheduleNotificationAsync({
      content: {
        title: 'NodeSeek 新消息',
        body: `你有 ${unread} 条未读提醒`,
        sound: true,
        badge: unread,
        data: { route: '/notifications' },
      },
      trigger: null,
    });
    return true;
  }

  return false;
}

if (Platform.OS !== 'web' && !TaskManager.isTaskDefined(NOTIFICATION_BG_TASK)) {
  TaskManager.defineTask(NOTIFICATION_BG_TASK, async () => {
    let result = BackgroundTask.BackgroundTaskResult.Success;
    try {
      await checkAndNotifyNewMessages();
    } catch (err) {
      logger.warn('[BackgroundNotifications] task failed:', err);
      result = BackgroundTask.BackgroundTaskResult.Failed;
    }
    // 关键词检查放在私信/提醒检查之后；两者互不影响，各自只在自己的开关打开时执行
    try {
      await checkKeywordAlerts('background');
    } catch (err) {
      logger.warn('[BackgroundNotifications] keyword check failed:', err);
    }
    return result;
  });
}

/**
 * 关键词检查：后台任务和回到前台共用（前台由 useKeywordAlertForegroundCheck 调用）。
 * 开关没开、间隔不足 5 分钟、请求失败都会静默返回 false。
 */
export function checkKeywordAlerts(
  source: 'foreground' | 'background',
  accountKey?: string,
): Promise<boolean> {
  return runKeywordAlertCheck({
    source,
    accountKey,
    // 前台沿用当前的 API 配置；后台任务从安全存储读取登录信息
    hydrate: source === 'background' ? hydrateCredentialsForBackground : undefined,
    ensureChannel: ensureAndroidChannel,
    isQuietHours: () => isCurrentlyInQuietHours(),
  });
}

async function isKeywordAlertsEnabled(): Promise<boolean> {
  return (await readKeywordAlertSettings()).enabled;
}

/**
 * 同一个后台任务服务「后台通知」和「关键词提醒」：任意一个打开就注册，两个都关才注销。
 * 返回系统当前是否允许后台任务。
 */
async function syncBackgroundTaskRegistration(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  try {
    const wanted = (await getBackgroundNotificationsEnabled()) || (await isKeywordAlertsEnabled());
    const isRegistered = await TaskManager.isTaskRegisteredAsync(NOTIFICATION_BG_TASK);
    if (!wanted) {
      if (isRegistered) await BackgroundTask.unregisterTaskAsync(NOTIFICATION_BG_TASK);
      return false;
    }
    const bgStatus = await BackgroundTask.getStatusAsync();
    const available = bgStatus === BackgroundTask.BackgroundTaskStatus.Available;
    if (available && !isRegistered) {
      await BackgroundTask.registerTaskAsync(NOTIFICATION_BG_TASK, {
        minimumInterval: 15,
      });
    }
    return available;
  } catch (err) {
    logger.warn('[BackgroundNotifications] sync registration failed:', err);
    return false;
  }
}

async function ensureNotificationPermission(): Promise<boolean> {
  const currentPerm = await Notifications.getPermissionsAsync();
  let status = currentPerm.status;
  if (status !== 'granted') {
    const requested = await Notifications.requestPermissionsAsync();
    status = requested.status;
  }
  return status === 'granted';
}

/**
 * 打开「关键词提醒」：先确保通知权限（被拒绝则保持关闭），再记录基线并注册后台任务。
 */
export async function enableKeywordAlerts(): Promise<{
  granted: boolean;
  backgroundAvailable: boolean;
}> {
  if (Platform.OS === 'web') {
    return { granted: false, backgroundAvailable: false };
  }
  if (!(await ensureNotificationPermission())) {
    await saveKeywordAlertEnabled(false);
    return { granted: false, backgroundAvailable: false };
  }

  await ensureAndroidChannel();
  // 重新打开时从头记录基线，避免把关着期间的帖子一次全推出来
  await resetKeywordAlertBaseline();
  await saveKeywordAlertEnabled(true);
  try {
    await checkKeywordAlerts('foreground');
  } catch {
    // Best-effort baseline seeding
  }
  const backgroundAvailable = await syncBackgroundTaskRegistration();
  return { granted: true, backgroundAvailable };
}

export async function disableKeywordAlerts(): Promise<void> {
  await saveKeywordAlertEnabled(false);
  await syncBackgroundTaskRegistration();
}

export async function enableBackgroundNotifications(): Promise<{
  granted: boolean;
  backgroundAvailable: boolean;
}> {
  if (Platform.OS === 'web') {
    return { granted: false, backgroundAvailable: false };
  }

  if (!(await ensureNotificationPermission())) {
    await setPrefItem(STORAGE_KEYS.BG_NOTIFICATIONS_ENABLED, '0');
    return { granted: false, backgroundAvailable: false };
  }

  await ensureAndroidChannel();
  await setPrefItem(STORAGE_KEYS.BG_NOTIFICATIONS_ENABLED, '1');

  // 初始化基线，避免首次开启把历史消息全部弹出来
  try {
    const webSession = await hydrateCredentialsForBackground();
    if (webSession) {
      const balance = await web.members.balance();
      const unread = balance?.unreadNotifications ?? 0;
      await setPrefItem(STORAGE_KEYS.LAST_NOTIFIED_UNREAD_COUNT, String(unread));
      await syncAppBadgeCount(unread);
    }
  } catch {
    // Best-effort baseline seeding
  }

  const backgroundAvailable = await syncBackgroundTaskRegistration();

  return { granted: true, backgroundAvailable };
}

export async function disableBackgroundNotifications(): Promise<void> {
  await setPrefItem(STORAGE_KEYS.BG_NOTIFICATIONS_ENABLED, '0');
  if (Platform.OS === 'web') return;

  // 关键词提醒还开着时任务要保留，两个都关才注销
  await syncBackgroundTaskRegistration();

  await syncAppBadgeCount(0);
}

export async function clearNotificationTrackingState(): Promise<void> {
  await Promise.all([
    deletePrefItem(STORAGE_KEYS.LAST_NOTIFIED_ID),
    deletePrefItem(STORAGE_KEYS.LAST_NOTIFIED_UNREAD_COUNT),
  ]);
  await syncAppBadgeCount(0);
}

export async function sendTestLocalNotification(): Promise<void> {
  if (Platform.OS === 'web') return;
  await ensureAndroidChannel();
  await Notifications.scheduleNotificationAsync({
    content: {
      title: 'NodeDock 消息通知已开启',
      body: '当后台检测到 NodeSeek 新消息时，将会通过系统通知提醒你。',
      sound: true,
      data: { route: '/notifications' },
    },
    trigger: null,
  });
}

/**
 * 监听系统通知点击事件，跳转到对应主题或消息页
 */
export function useNotificationResponseHandler(): void {
  const handledIdsRef = useRef(new Set<string>());
  const pendingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const navigationRef = useNavigationContainerRef();

  useEffect(() => {
    if (Platform.OS === 'web') return;

    const clearPendingTimer = () => {
      if (pendingTimerRef.current !== null) {
        clearTimeout(pendingTimerRef.current);
        pendingTimerRef.current = null;
      }
    };

    const handleResponse = (response: Notifications.NotificationResponse | null) => {
      if (!response) return;
      const identifier = response.notification.request.identifier;
      if (identifier) {
        if (handledIdsRef.current.has(identifier)) return;
        handledIdsRef.current.add(identifier);
      }

      const data = response.notification.request.content.data as
        | { route?: string; homeTab?: string }
        | undefined;
      if (typeof data?.route === 'string' && data.route.startsWith('/')) {
        clearPendingTimer();
      }

      let rootState;
      try {
        rootState = navigationRef.isReady() ? navigationRef.getRootState() : undefined;
      } catch {
        rootState = undefined;
      }

      dispatchNotificationNavigation(data, {
        rootState,
        dismissDelayMs: Platform.OS === 'ios' ? 400 : 140,
        navigator: {
          dismissAll: () => router.dismissAll(),
          navigate: (route) => router.navigate(route),
          push: (route) => router.push(route as `/topic/${string}`),
        },
        schedule: (fn, delayMs) => {
          clearPendingTimer();
          pendingTimerRef.current = setTimeout(() => {
            pendingTimerRef.current = null;
            fn();
          }, delayMs);
        },
      });
    };

    const subscription = Notifications.addNotificationResponseReceivedListener(handleResponse);

    const lastResponse = Notifications.getLastNotificationResponse();
    if (lastResponse) {
      handleResponse(lastResponse);
      Notifications.clearLastNotificationResponse();
    }

    return () => {
      clearPendingTimer();
      subscription.remove();
    };
  }, [navigationRef]);
}
