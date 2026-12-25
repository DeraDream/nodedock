import type { NotificationItem } from '@/api/types';
import { web } from '@/api/web';
import { formatNotificationTime, getNotificationRowContent } from '@/utils/notificationRow';
import { trimNotificationItemForSnapshot } from '@/utils/userListsSnapshotCache';

const mockJson = jest.fn();
jest.mock('@/api/client', () => ({
  ...jest.requireActual('@/api/client'),
  getWebSession: () => ({ uid: 7, username: 'alice' }),
  requestNodeSeekJson: (path: string) => mockJson(path),
}));

const reply: NotificationItem = {
  id: 10,
  tab: 'reply',
  kind: 'reply',
  actorUsername: 'bob',
  floor: 28,
  topicTitle: '东京和大阪的线路',
  summary: 'bob 在 #28 回复了主题',
  created: 0,
  rawText: '',
};

describe('消息列表', () => {
  it('回复和提及分别显示行为和标题，不重复拼接用户名和楼层', () => {
    expect(getNotificationRowContent(reply)).toEqual({
      activity: '回复了主题',
      preview: reply.topicTitle,
    });
    expect(getNotificationRowContent({ ...reply, tab: 'atMe', kind: 'mention' })).toEqual({
      activity: '提到了你',
      preview: reply.topicTitle,
    });
  });

  it('旧提醒缺少 tab 和标题时使用类型和现有预览', () => {
    const legacy = { ...reply, tab: undefined, topicTitle: undefined, payload: '旧标题' };
    expect(getNotificationRowContent({ ...legacy, kind: 'mention' })).toEqual({
      activity: '提到了你',
      preview: '旧标题',
    });
    expect(getNotificationRowContent({ ...legacy, kind: 'other' }).preview).toBe(reply.summary);
  });

  it('私信按会话方向显示对方和最后一条消息，缓存还原后仍区分自己发出的消息', async () => {
    mockJson.mockImplementation(async (path: string) => {
      if (path !== '/api/notification/message/list') return { data: [] };
      return {
        msgArray: [
          {
            max_id: 12,
            sender_id: 7,
            receiver_id: 8,
            sender_name: 'alice',
            receiver_name: 'bob',
            content: '<p>收到，谢谢！</p>',
            viewed: 0,
          },
          {
            max_id: 11,
            sender_id: 9,
            receiver_id: 7,
            sender_name: 'carol',
            receiver_name: 'alice',
            content: '地址发给你了',
            viewed: 0,
          },
        ],
      };
    });
    const { items } = await web.notifications.list();
    const sent = trimNotificationItemForSnapshot(items.find((item) => item.actorUid === 8));
    const received = trimNotificationItemForSnapshot(items.find((item) => item.actorUid === 9));
    expect(sent).toMatchObject({ actorUsername: 'bob', isUnread: false });
    expect(received).toMatchObject({ actorUsername: 'carol', isUnread: true });
    expect(sent && getNotificationRowContent(sent)).toEqual({
      activity: '',
      preview: '我：收到，谢谢！',
    });
    expect(received && getNotificationRowContent(received)).toEqual({
      activity: '',
      preview: '地址发给你了',
    });
  });

  it('按本地日历显示昨天和星期，缺少时间戳时使用原时间文本', () => {
    const now = new Date(2026, 0, 1, 0, 1);
    const yesterday = new Date(2025, 11, 31, 23, 59).getTime() / 1000;
    const monday = new Date(2025, 11, 29, 10).getTime() / 1000;
    expect(formatNotificationTime({ ...reply, created: yesterday }, now)).toBe('昨天');
    expect(formatNotificationTime({ ...reply, created: monday }, now)).toBe('周一');
    expect(formatNotificationTime({ ...reply, timeText: '刚刚' }, now)).toBe('刚刚');
  });
});
