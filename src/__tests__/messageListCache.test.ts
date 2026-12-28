import AsyncStorage from '@react-native-async-storage/async-storage';
import type { NotificationItem } from '@/api/types';
import {
  clearMessageListCache,
  combineMessageConversations,
  inspectMessageListCache,
  loadMessageListCache,
  mergeMessageListCache,
} from '@/store/messageListCache';
import { MESSAGE_LIST_CACHE_PREFIX } from '@/store/messageListCacheKeys';
import { clearAllStorage } from '@/store/storage';

jest.mock('@/store/migrations', () => ({
  ensureMigrated: jest.fn(async () => {}),
  LEGACY_SECURE_KEY_MAP: [],
  LEGACY_SECURE_KEYS_TO_DELETE: [],
}));
jest.mock('expo-secure-store', () => ({ deleteItemAsync: jest.fn(async () => {}) }));

function conversation(uid: number, messageId: number, isUnread = false): NotificationItem {
  return {
    id: 200_000_000 + messageId,
    tab: 'message',
    kind: 'other',
    actorUid: uid,
    actorUsername: `user${uid}`,
    payload: `preview ${messageId}`,
    rawText: `preview ${messageId}`,
    summary: 'message',
    created: messageId,
    isUnread,
    isSentByMe: false,
    once: `message:${messageId}`,
  };
}

beforeEach(async () => {
  await clearMessageListCache();
  await AsyncStorage.clear();
});

afterEach(async () => {
  jest.restoreAllMocks();
  await clearMessageListCache();
});

describe('persistent private-message list cache', () => {
  it('retains conversations that leave the latest 50 and keeps live unread state authoritative', async () => {
    const first = Array.from({ length: 50 }, (_, i) => conversation(i + 1, i + 1));
    const latest = Array.from({ length: 50 }, (_, i) => conversation(i + 4, i + 101, i === 0));
    await mergeMessageListCache('user:alice', first);
    await mergeMessageListCache('user:alice', latest);
    const archived = await loadMessageListCache('user:alice');
    const shown = combineMessageConversations(latest, archived);
    expect(archived).toHaveLength(53);
    expect(shown).toHaveLength(53);
    expect(shown.find((item) => item.actorUid === 4)).toMatchObject({ isUnread: true });
    expect(shown.find((item) => item.actorUid === 4)?.isCachedConversation).toBeUndefined();
    expect(shown.find((item) => item.actorUid === 1)).toMatchObject({
      isUnread: false,
      isCachedConversation: true,
    });
  });

  it('loads an archive persisted by a previous app session', async () => {
    const key = `${MESSAGE_LIST_CACHE_PREFIX}${encodeURIComponent('user:restored')}`;
    await AsyncStorage.setItem(
      key,
      JSON.stringify({
        version: 1,
        conversations: [
          {
            uid: 123,
            name: 'bob',
            messageId: 456,
            preview: 'hello',
            created: 10,
            isSentByMe: true,
          },
        ],
      }),
    );
    expect(await loadMessageListCache('user:restored')).toEqual([
      expect.objectContaining({
        actorUid: 123,
        payload: 'hello',
        isCachedConversation: true,
        isUnread: false,
      }),
    ]);
  });

  it('isolates accounts, survives reset, and only the dedicated clear removes archives', async () => {
    await mergeMessageListCache('user:alice', [conversation(1, 1)]);
    await mergeMessageListCache('user:bob', [conversation(2, 2)]);
    await AsyncStorage.setItem('some_other_setting', 'value');
    await clearAllStorage();
    expect(await AsyncStorage.getItem('some_other_setting')).toBeNull();
    expect(
      (await AsyncStorage.getAllKeys()).filter((key) => key.startsWith(MESSAGE_LIST_CACHE_PREFIX)),
    ).toHaveLength(2);
    expect((await loadMessageListCache('user:alice')).map((item) => item.actorUid)).toEqual([1]);
    expect((await loadMessageListCache('user:bob')).map((item) => item.actorUid)).toEqual([2]);
    expect(await loadMessageListCache('guest')).toEqual([]);
    expect((await inspectMessageListCache()).accounts).toBe(2);
    await clearMessageListCache();
    expect(await loadMessageListCache('user:alice')).toEqual([]);
    expect(await loadMessageListCache('user:bob')).toEqual([]);
  });

  it('does not evict older sessions when the list grows and preserves data after storage failure', async () => {
    const many = Array.from({ length: 1500 }, (_, i) => conversation(i + 1, i + 1));
    await mergeMessageListCache('user:alice', many);
    const key = `${MESSAGE_LIST_CACHE_PREFIX}${encodeURIComponent('user:alice')}`;
    const savedBefore = await AsyncStorage.getItem(key);
    jest.spyOn(AsyncStorage, 'setItem').mockRejectedValueOnce(new Error('disk full'));
    await expect(mergeMessageListCache('user:alice', [conversation(2000, 2000)])).rejects.toThrow(
      'disk full',
    );
    const items = await loadMessageListCache('user:alice');
    expect(items).toHaveLength(1500);
    expect(items.some((item) => item.actorUid === 1)).toBe(true);
    expect(await AsyncStorage.getItem(key)).toBe(savedBefore);
  });

  it('serializes a manual clear after an in-flight save', async () => {
    const save = mergeMessageListCache('user:alice', [conversation(1, 1)]);
    const clear = clearMessageListCache();
    await Promise.all([save, clear]);
    expect(await loadMessageListCache('user:alice')).toEqual([]);
  });
});
