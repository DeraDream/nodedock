import { getPrefItem, STORAGE_KEYS } from '@/store/storage';
import { compileTitleFilters, type CompiledTitleFilter } from '@/utils/titleFilter';

export interface BlockedUserRecord {
  username: string;
  blockedAt: number;
}

export interface HiddenTopicRecord {
  id: number;
  title?: string;
  hiddenAt: number;
}

export interface ModerationState {
  blockedUsers: BlockedUserRecord[];
  hiddenTopics: HiddenTopicRecord[];
  hiddenReplyIds: number[];
}

export const EMPTY_MODERATION_STATE: ModerationState = {
  blockedUsers: [],
  hiddenTopics: [],
  hiddenReplyIds: [],
};

// Module-level snapshot so non-React consumers (e.g., widget sync, background tasks) can respect moderation filters
// without creating a require cycle through ModerationProvider -> AuthProvider -> api.
let blockedUserSnapshot = new Set<string>();
let hiddenTopicSnapshot = new Set<number>();
let titleFilterSnapshot: CompiledTitleFilter = compileTitleFilters([]);

export function syncModerationSnapshot(next: ModerationState): void {
  blockedUserSnapshot = new Set(next.blockedUsers.map((u) => u.username.toLowerCase()));
  hiddenTopicSnapshot = new Set(next.hiddenTopics.map((t) => t.id));
}

export function setTitleFilterSnapshot(next: CompiledTitleFilter): void {
  titleFilterSnapshot = next;
}

export function isTopicModeratedSnapshot(
  topicId: number,
  authorUsername?: string | null,
  title?: string | null,
): boolean {
  if (hiddenTopicSnapshot.has(topicId)) return true;
  if (title && titleFilterSnapshot.test(title)) return true;
  if (authorUsername && blockedUserSnapshot.has(authorUsername.trim().toLowerCase())) {
    return true;
  }
  return false;
}

export function sanitizeModerationState(raw: unknown): ModerationState {
  if (!raw || typeof raw !== 'object') return EMPTY_MODERATION_STATE;
  const data = raw as Partial<ModerationState>;

  const seenUsers = new Set<string>();
  const blockedUsers: BlockedUserRecord[] = [];
  if (Array.isArray(data.blockedUsers)) {
    for (const item of data.blockedUsers) {
      if (!item || typeof item !== 'object') continue;
      const username = typeof item.username === 'string' ? item.username.trim() : '';
      if (!username) continue;
      const key = username.toLowerCase();
      if (seenUsers.has(key)) continue;
      seenUsers.add(key);
      blockedUsers.push({
        username,
        blockedAt: typeof item.blockedAt === 'number' ? item.blockedAt : Date.now(),
      });
    }
  }

  const seenTopics = new Set<number>();
  const hiddenTopics: HiddenTopicRecord[] = [];
  if (Array.isArray(data.hiddenTopics)) {
    for (const item of data.hiddenTopics) {
      if (!item || typeof item !== 'object') continue;
      const id = typeof item.id === 'number' ? item.id : 0;
      if (id <= 0 || seenTopics.has(id)) continue;
      seenTopics.add(id);
      hiddenTopics.push({
        id,
        title: typeof item.title === 'string' ? item.title : undefined,
        hiddenAt: typeof item.hiddenAt === 'number' ? item.hiddenAt : Date.now(),
      });
    }
  }

  const hiddenReplyIds = Array.from(
    new Set(
      Array.isArray(data.hiddenReplyIds)
        ? data.hiddenReplyIds.filter((id): id is number => typeof id === 'number' && id > 0)
        : [],
    ),
  );

  return { blockedUsers, hiddenTopics, hiddenReplyIds };
}

/**
 * Load moderation filters directly from storage for non-React consumers (e.g., background tasks).
 */
export async function loadModerationSnapshot(): Promise<{
  blockedUsers: Set<string>;
  hiddenTopicIds: Set<number>;
}> {
  try {
    const rawMod = await getPrefItem(STORAGE_KEYS.MODERATION);
    if (!rawMod) {
      return { blockedUsers: new Set(), hiddenTopicIds: new Set() };
    }
    const parsed = sanitizeModerationState(JSON.parse(rawMod));
    syncModerationSnapshot(parsed);
    return {
      blockedUsers: new Set(parsed.blockedUsers.map((u) => u.username.toLowerCase())),
      hiddenTopicIds: new Set(parsed.hiddenTopics.map((t) => t.id)),
    };
  } catch {
    return { blockedUsers: new Set(), hiddenTopicIds: new Set() };
  }
}
