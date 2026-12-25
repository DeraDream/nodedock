import type { NotificationItem } from '@/api/types';
import { formatRelativeTime } from '@/utils/format';

export function getNotificationRowContent(item: NotificationItem) {
  if (item.tab === 'message') {
    const preview = item.payload?.trim() || item.rawText.trim() || '[暂无预览]';
    return { activity: '', preview: item.isSentByMe ? `我：${preview}` : preview };
  }

  const mention = item.tab === 'atMe' || (!item.tab && item.kind === 'mention');
  const reply = item.tab === 'reply' || (!item.tab && item.kind === 'reply');
  if (!mention && !reply) return { activity: '', preview: item.summary };

  return {
    activity: mention ? '提到了你' : '回复了主题',
    preview:
      item.topicTitle?.trim() ||
      item.payload?.trim() ||
      (item.topicId ? `主题 #${item.topicId}` : '暂无标题'),
  };
}

export function formatNotificationTime(item: NotificationItem, now = new Date()): string {
  if (!item.created) return item.timeText ?? '';
  const date = new Date(item.created * 1000);
  // 比较本地日历日期，不让夏令时或跨午夜的短间隔影响「昨天」的判断。
  const day = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  const days = (day(now) - day(date)) / 86_400_000;
  if (days === 1) return '昨天';
  if (days > 1 && days < 7) return `周${'日一二三四五六'[date.getDay()]}`;
  return formatRelativeTime(item.created);
}
