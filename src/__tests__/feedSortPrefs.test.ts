/* eslint-disable @typescript-eslint/no-require-imports -- Reload stateful stores for each test. */
jest.mock('@/store/storage', () => ({
  STORAGE_KEYS: { NODE_SORT_PREFS: 'sort', SHOW_FEED_SORT_BUTTON: 'sortButton' },
  getPrefItem: jest.fn(async (_key: string): Promise<string | null> => null),
  setPrefItem: jest.fn(async (_key: string, _value: string) => {}),
}));

let read: jest.MockedFunction<typeof import('@/store/storage').getPrefItem>;
let write: jest.MockedFunction<typeof import('@/store/storage').setPrefItem>;
let STORAGE_KEYS: typeof import('@/store/storage').STORAGE_KEYS;

beforeEach(() => {
  jest.resetModules();
  const storage = require('@/store/storage') as typeof import('@/store/storage');
  read = jest.mocked(storage.getPrefItem);
  write = jest.mocked(storage.setPrefItem);
  STORAGE_KEYS = storage.STORAGE_KEYS;
  read.mockReset();
  write.mockReset();
  read.mockResolvedValue(null);
  write.mockResolvedValue(undefined);
});

it('keeps channels independent and shares state with batch edits', async () => {
  const prefs = require('@/store/nodeSortPrefs') as typeof import('@/store/nodeSortPrefs');
  await prefs.loadNodeSortPrefs();
  prefs.setNodeSortMode('trade', 'postTime');
  expect(prefs.getNodeSortMode('trade')).toBe('postTime');
  expect(prefs.getNodeSortMode('tech')).toBe('replyTime');
  prefs.setNodeSortPrefsBatch({ trade: 'postTime', tech: 'postTime' });
  expect(prefs.getFeedSortMode('node:tech')).toBe('postTime');
  prefs.setNodeSortMode('trade', 'replyTime');
  expect(prefs.getNodeSortPrefs()).toEqual({ tech: 'postTime' });
});

it('merges changes made during loading, including switching back to replies', async () => {
  let resolveRead!: (value: string | null) => void;
  read.mockReturnValue(
    new Promise((resolve) => {
      resolveRead = resolve;
    }),
  );
  const prefs = require('@/store/nodeSortPrefs') as typeof import('@/store/nodeSortPrefs');
  const loading = prefs.loadNodeSortPrefs();
  prefs.setNodeSortMode('trade', 'postTime');
  prefs.setNodeSortMode('trade', 'replyTime');
  prefs.setNodeSortMode('tech', 'postTime');
  resolveRead(JSON.stringify({ trade: 'postTime', daily: 'postTime' }));
  await loading;
  expect(prefs.getNodeSortPrefs()).toEqual({ daily: 'postTime', tech: 'postTime' });
  await new Promise<void>((resolve) => setImmediate(resolve));
  expect(write).toHaveBeenLastCalledWith(
    STORAGE_KEYS.NODE_SORT_PREFS,
    JSON.stringify({ daily: 'postTime', tech: 'postTime' }),
  );
});

it('serializes rapid updates so an older write cannot overwrite the latest choice', async () => {
  let finishFirst!: () => void;
  write.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finishFirst = resolve;
      }),
  );
  const prefs = require('@/store/nodeSortPrefs') as typeof import('@/store/nodeSortPrefs');
  await prefs.loadNodeSortPrefs();
  prefs.setNodeSortMode('trade', 'postTime');
  await new Promise<void>((resolve) => setImmediate(resolve));
  prefs.setNodeSortMode('trade', 'replyTime');
  expect(write).toHaveBeenCalledTimes(1);
  finishFirst();
  await new Promise<void>((resolve) => setImmediate(resolve));
  expect(write).toHaveBeenLastCalledWith(STORAGE_KEYS.NODE_SORT_PREFS, '{}');
});

it('replays a batch edit made while the saved preferences load', async () => {
  let resolveRead!: (value: string | null) => void;
  read.mockReturnValue(
    new Promise((resolve) => {
      resolveRead = resolve;
    }),
  );
  const prefs = require('@/store/nodeSortPrefs') as typeof import('@/store/nodeSortPrefs');
  const loading = prefs.loadNodeSortPrefs();
  prefs.setNodeSortPrefsBatch({ tech: 'postTime' });
  prefs.setNodeSortMode('trade', 'postTime');
  resolveRead(JSON.stringify({ daily: 'postTime' }));
  await loading;
  expect(prefs.getNodeSortPrefs()).toEqual({ tech: 'postTime', trade: 'postTime' });
});

it('restores saved channel sort preferences', async () => {
  read.mockResolvedValue(JSON.stringify({ trade: 'postTime', tech: 'postTime' }));
  const prefs = require('@/store/nodeSortPrefs') as typeof import('@/store/nodeSortPrefs');
  await prefs.loadNodeSortPrefs();
  expect(prefs.getNodeSortMode('trade')).toBe('postTime');
  expect(prefs.getNodeSortMode('daily')).toBe('replyTime');
});

it('defaults the shortcut on and persists its switch', async () => {
  const prefs = require('@/store/devicePrefs') as typeof import('@/store/devicePrefs');
  expect(prefs.getDevicePrefs().showFeedSortButton).toBe(true);
  await prefs.loadDevicePrefs();
  prefs.setShowFeedSortButton(false);
  expect(prefs.getDevicePrefs().showFeedSortButton).toBe(false);
  expect(write).toHaveBeenLastCalledWith(STORAGE_KEYS.SHOW_FEED_SORT_BUTTON, '0');
  prefs.setShowFeedSortButton(true);
  expect(write).toHaveBeenLastCalledWith(STORAGE_KEYS.SHOW_FEED_SORT_BUTTON, '1');
});

it('restores a disabled shortcut', async () => {
  read.mockImplementation(async (key) => (key === 'sortButton' ? '0' : null));
  const prefs = require('@/store/devicePrefs') as typeof import('@/store/devicePrefs');
  await prefs.loadDevicePrefs();
  expect(prefs.getDevicePrefs().showFeedSortButton).toBe(false);
});
