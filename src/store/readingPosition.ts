import { getScopedPrefItem, setScopedPrefItem, STORAGE_KEYS } from '@/store/storage';

/** 每个账号最多记住多少个主题的阅读位置，超出后丢弃最久未读的。 */
export const MAX_READING_POSITIONS = 300;
const SAVE_DEBOUNCE_MS = 800;

export interface ReadingPositionEntry {
  /** 上次读到的楼层（回复楼层，从 1 开始）；0 表示从头读（只记录了 maxFloor）。 */
  floor: number;
  updatedAt: number;
  /**
   * 上次看到的最大楼层号，用来标出再次打开时的新回复。
   * 旧版本保存的数据没有这个字段（undefined），读取时视为「不知道」。
   */
  maxFloor?: number;
}

export type ReadingPositionMap = Record<string, ReadingPositionEntry>;

export function sanitizeReadingPositions(raw: unknown): ReadingPositionMap {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: ReadingPositionMap = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!/^\d+$/.test(key) || !value || typeof value !== 'object') continue;
    const entry = value as Partial<ReadingPositionEntry>;
    const floor = typeof entry.floor === 'number' ? Math.floor(entry.floor) : 0;
    const maxFloor = typeof entry.maxFloor === 'number' ? Math.floor(entry.maxFloor) : 0;
    const validFloor = Number.isFinite(floor) && floor > 0;
    const validMax = Number.isFinite(maxFloor) && maxFloor > 0;
    if (!validFloor && !validMax) continue;
    out[key] = {
      floor: validFloor ? floor : 0,
      updatedAt:
        typeof entry.updatedAt === 'number' && Number.isFinite(entry.updatedAt)
          ? entry.updatedAt
          : 0,
      ...(validMax ? { maxFloor } : {}),
    };
  }
  return out;
}

/**
 * 写入或删除一个主题的位置，并按最近更新时间裁剪到上限。返回新对象，不修改入参。
 * 已记录的 maxFloor 会保留；floor <= 0 时如果没有 maxFloor 就删除记录，有的话只把 floor 置 0。
 */
export function upsertReadingPosition(
  map: ReadingPositionMap,
  topicId: number,
  floor: number,
  now: number,
  max = MAX_READING_POSITIONS,
): ReadingPositionMap {
  const next: ReadingPositionMap = { ...map };
  const key = String(topicId);
  const maxFloor = map[key]?.maxFloor;
  if (floor > 0) {
    next[key] = { floor: Math.floor(floor), updatedAt: now, ...(maxFloor ? { maxFloor } : {}) };
  } else if (maxFloor) {
    next[key] = { floor: 0, updatedAt: now, maxFloor };
  } else {
    delete next[key];
  }
  return trimPositions(next, max);
}

/** 记录「看到的最大楼层」，只增不减；保留已有的 floor。 */
export function upsertMaxSeenFloor(
  map: ReadingPositionMap,
  topicId: number,
  maxFloor: number,
  now: number,
  max = MAX_READING_POSITIONS,
): ReadingPositionMap {
  const key = String(topicId);
  const seen = Math.floor(maxFloor);
  const existing = map[key];
  if (!Number.isFinite(seen) || seen <= 0 || (existing?.maxFloor ?? 0) >= seen) return map;
  const next: ReadingPositionMap = {
    ...map,
    [key]: { floor: existing?.floor ?? 0, updatedAt: now, maxFloor: seen },
  };
  return trimPositions(next, max);
}

function trimPositions(next: ReadingPositionMap, max: number): ReadingPositionMap {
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
  const floor = map[String(topicId)]?.floor ?? 0;
  return floor > 0 ? floor : null;
}

/** 上次看到的最大楼层；没有记录或旧格式数据（没有该字段）返回 null。 */
export async function getMaxSeenFloor(accountKey: string, topicId: number): Promise<number | null> {
  const map = await loadMap(accountKey);
  return map[String(topicId)]?.maxFloor ?? null;
}

/** 记录阅读位置；floor <= 0 表示回到顶部，删除记录（有 maxFloor 时保留）。写盘带防抖。 */
export function saveReadingPosition(accountKey: string, topicId: number, floor: number): void {
  if (!topicId || topicId <= 0) return;
  persist(
    accountKey,
    loadMap(accountKey).then((map) => upsertReadingPosition(map, topicId, floor, Date.now())),
  );
}

/** 记录看到的最大楼层（只增不减）。写盘带防抖。 */
export function saveMaxSeenFloor(accountKey: string, topicId: number, maxFloor: number): void {
  if (!topicId || topicId <= 0) return;
  persist(
    accountKey,
    loadMap(accountKey).then((map) => upsertMaxSeenFloor(map, topicId, maxFloor, Date.now())),
  );
}

function persist(accountKey: string, updated: Promise<ReadingPositionMap>): void {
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
