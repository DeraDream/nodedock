import { getScopedPrefItem, setScopedPrefItem, STORAGE_KEYS } from '@/store/storage';

/** 每个账号最多记住多少个主题的阅读位置，超出后丢弃最久未读的。 */
export const MAX_READING_POSITIONS = 300;
const SAVE_DEBOUNCE_MS = 800;

export interface ReadingPositionEntry {
  /** 上次读到的楼层（回复楼层，从 1 开始）。 */
  floor: number;
  updatedAt: number;
}

export type ReadingPositionMap = Record<string, ReadingPositionEntry>;

export function sanitizeReadingPositions(raw: unknown): ReadingPositionMap {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: ReadingPositionMap = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!/^\d+$/.test(key) || !value || typeof value !== 'object') continue;
    const entry = value as Partial<ReadingPositionEntry>;
    const floor = typeof entry.floor === 'number' ? Math.floor(entry.floor) : 0;
    if (!Number.isFinite(floor) || floor <= 0) continue;
    out[key] = {
      floor,
      updatedAt:
        typeof entry.updatedAt === 'number' && Number.isFinite(entry.updatedAt)
          ? entry.updatedAt
          : 0,
    };
  }
  return out;
}

/** 写入或删除一个主题的位置，并按最近更新时间裁剪到上限。返回新对象，不修改入参。 */
export function upsertReadingPosition(
  map: ReadingPositionMap,
  topicId: number,
  floor: number,
  now: number,
  max = MAX_READING_POSITIONS,
): ReadingPositionMap {
  const next: ReadingPositionMap = { ...map };
  const key = String(topicId);
  if (floor > 0) {
    next[key] = { floor: Math.floor(floor), updatedAt: now };
  } else {
    delete next[key];
  }
  const keys = Object.keys(next);
  if (keys.length <= max) return next;
  keys
    .sort((a, b) => next[b].updatedAt - next[a].updatedAt)
    .slice(max)
    .forEach((k) => {
      delete next[k];
    });
  return next;
}

// 每个账号一份内存缓存，避免滚动时反复读写 AsyncStorage。
const cache = new Map<string, Promise<ReadingPositionMap>>();
const pendingWrites = new Map<string, ReturnType<typeof setTimeout>>();

function loadMap(accountKey: string): Promise<ReadingPositionMap> {
  let entry = cache.get(accountKey);
  if (!entry) {
    entry = getScopedPrefItem(STORAGE_KEYS.READING_POSITIONS, accountKey)
      .then((saved) => (saved ? sanitizeReadingPositions(JSON.parse(saved)) : {}))
      .catch(() => ({}));
    cache.set(accountKey, entry);
  }
  return entry;
}

export async function getReadingPosition(
  accountKey: string,
  topicId: number,
): Promise<number | null> {
  const map = await loadMap(accountKey);
  return map[String(topicId)]?.floor ?? null;
}

/** 记录阅读位置；floor <= 0 表示回到顶部，删除记录。写盘带防抖。 */
export function saveReadingPosition(accountKey: string, topicId: number, floor: number): void {
  if (!topicId || topicId <= 0) return;
  const updated = loadMap(accountKey).then((map) =>
    upsertReadingPosition(map, topicId, floor, Date.now()),
  );
  cache.set(accountKey, updated);

  const prevTimer = pendingWrites.get(accountKey);
  if (prevTimer) clearTimeout(prevTimer);
  pendingWrites.set(
    accountKey,
    setTimeout(() => {
      pendingWrites.delete(accountKey);
      void updated.then((map) =>
        setScopedPrefItem(STORAGE_KEYS.READING_POSITIONS, accountKey, JSON.stringify(map)),
      );
    }, SAVE_DEBOUNCE_MS),
  );
}
