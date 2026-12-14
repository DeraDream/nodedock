import * as BackgroundTask from 'expo-background-task';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { router } from 'expo-router';
import * as TaskManager from 'expo-task-manager';
import { useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';

import { configureApiClient, web, type WebSession } from '@/api';
import {
  DEFAULT_QUIET_END_MINUTES,
  DEFAULT_QUIET_HOURS_SETTINGS,
  DEFAULT_QUIET_START_MINUTES,
  isInQuietHours,
  normalizeMinutesOfDay,
  parseQuietMinutes,
  type QuietHoursSettings,
} from '@/services/quietHours';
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
    try {
      await checkAndNotifyNewMessages();
      return BackgroundTask.BackgroundTaskResult.Success;
    } catch (err) {
      logger.warn('[BackgroundNotifications] task failed:', err);
      return BackgroundTask.BackgroundTaskResult.Failed;
    }
  });
}

export async function enableBackgroundNotifications(): Promise<{
  granted: boolean;
  backgroundAvailable: boolean;
}> {
  if (Platform.OS === 'web') {
    return { granted: false, backgroundAvailable: false };
  }

  const currentPerm = await Notifications.getPermissionsAsync();
  let status = currentPerm.status;
  if (status !== 'granted') {
    const requested = await Notifications.requestPermissionsAsync();
    status = requested.status;
  }

  if (status !== 'granted') {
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

  let backgroundAvailable = false;
  try {
    const bgStatus = await BackgroundTask.getStatusAsync();
    backgroundAvailable = bgStatus === BackgroundTask.BackgroundTaskStatus.Available;
    if (backgroundAvailable) {
      const isRegistered = await TaskManager.isTaskRegisteredAsync(NOTIFICATION_BG_TASK);
      if (!isRegistered) {
        await BackgroundTask.registerTaskAsync(NOTIFICATION_BG_TASK, {
          minimumInterval: 15,
        });
      }
    }
  } catch (err) {
    logger.warn('[BackgroundNotifications] register failed:', err);
  }

  return { granted: true, backgroundAvailable };
}

export async function disableBackgroundNotifications(): Promise<void> {
  await setPrefItem(STORAGE_KEYS.BG_NOTIFICATIONS_ENABLED, '0');
  if (Platform.OS === 'web') return;

  try {
    const isRegistered = await TaskManager.isTaskRegisteredAsync(NOTIFICATION_BG_TASK);
    if (isRegistered) {
      await BackgroundTask.unregisterTaskAsync(NOTIFICATION_BG_TASK);
    }
  } catch {
    // Ignore unregister errors
  }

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

  useEffect(() => {
    if (Platform.OS === 'web') return;

    const handleResponse = (response: Notifications.NotificationResponse | null) => {
      if (!response) return;
      const identifier = response.notification.request.identifier;
      if (identifier) {
        if (handledIdsRef.current.has(identifier)) return;
        handledIdsRef.current.add(identifier);
      }

      const data = response.notification.request.content.data as { route?: string } | undefined;
      const route = data?.route;
      if (typeof route === 'string' && route.startsWith('/')) {
        if (route === '/notifications' || route === '/') {
          router.navigate(route);
        } else {
          router.push(route as `/topic/${string}`);
        }
      }
    };

    const subscription = Notifications.addNotificationResponseReceivedListener(handleResponse);

    const lastResponse = Notifications.getLastNotificationResponse();
    if (lastResponse) {
      handleResponse(lastResponse);
      Notifications.clearLastNotificationResponse();
    }

    return () => {
      subscription.remove();
    };
  }, []);
}
