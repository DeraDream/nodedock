import type { QueryClient } from '@tanstack/react-query';
import { Paths } from 'expo-file-system';
import { Image } from 'expo-image';

import { clearHomeSnapshot } from '@/utils/homeSnapshotCache';
import { clearUserListsSnapshot } from '@/utils/userListsSnapshotCache';
import { inspectNativeCacheDirectory } from '../../modules/cookie-bridge';

export interface StorageBreakdown {
  /** expo-image / SDWebImage / Glide 等图片磁盘缓存（字节） */
  imageCacheBytes: number;
  /** 其他临时文件与网络缓存（字节） */
  otherCacheBytes: number;
  /** React Query 内存接口缓存估算大小（字节） */
  queryCacheBytes: number;
  /** React Query 缓存条目数量 */
  queryCacheCount: number;
  /** 可清理缓存总计（图片缓存 + 其他缓存 + 接口缓存） */
  clearableBytes: number;
}

const IMAGE_CACHE_PATTERNS = [
  'sdimagecache',
  'com.hackemist',
  'image_manager_disk_cache',
  'expo-image',
  'expoimage',
  'fresco',
];

const PROTECTED_CACHE_PREFIXES = ['exponentasset-', 'exponentexperiencedata', 'com.apple.'];

const PROTECTED_CACHE_EXTENSIONS = ['.ttf', '.otf', '.woff', '.woff2'];

export function isImageCacheEntry(name: string): boolean {
  const lower = name.toLowerCase();
  return IMAGE_CACHE_PATTERNS.some((pattern) => lower.includes(pattern));
}

function isProtectedCacheEntry(name: string): boolean {
  const lower = name.toLowerCase();
  return (
    PROTECTED_CACHE_PREFIXES.some((prefix) => lower.startsWith(prefix)) ||
    PROTECTED_CACHE_EXTENSIONS.some((ext) => lower.endsWith(ext))
  );
}

const ESTIMATE_BATCH_SIZE = 500;
const ESTIMATE_MAX_VALUES = 100_000;

/** Approximate in-memory JSON size incrementally; large or cyclic values cannot block navigation. */
export async function estimateQueryCache(
  queryClient?: QueryClient,
): Promise<{ bytes: number; count: number }> {
  if (!queryClient) return { bytes: 0, count: 0 };
  const queries = queryClient.getQueryCache().getAll();
  const seen = new WeakSet<object>();
  function* visit(value: unknown): Generator<number> {
    if (typeof value === 'string') {
      yield (value.length + 2) * 2;
      return;
    }
    if (typeof value === 'number' || typeof value === 'boolean') {
      yield String(value).length * 2;
      return;
    }
    if (value === null) {
      yield 8;
      return;
    }
    if (typeof value !== 'object' || seen.has(value)) {
      yield 0;
      return;
    }
    seen.add(value);
    yield 4;
    for (const key in value) {
      if (!Object.prototype.hasOwnProperty.call(value, key)) continue;
      yield Array.isArray(value) ? 2 : (key.length + 4) * 2;
      try {
        yield* visit((value as Record<string, unknown>)[key]);
      } catch {
        /* Ignore inaccessible values. */
      }
    }
  }
  let bytes = 0;
  let visited = 0;
  for (const query of queries) {
    const iterator = visit(query.state.data);
    for (const amount of iterator) {
      bytes += amount;
      visited += 1;
      if (visited >= ESTIMATE_MAX_VALUES) return { bytes, count: queries.length };
      if (visited % ESTIMATE_BATCH_SIZE === 0)
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
    }
  }
  return { bytes, count: queries.length };
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return '0 B';
  }
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  if (unitIndex === 0) {
    return `${Math.round(value)} B`;
  }
  return `${value >= 100 ? value.toFixed(0) : value >= 10 ? value.toFixed(1) : value.toFixed(2)} ${units[unitIndex]}`;
}

export async function inspectAppStorage(
  queryClient?: QueryClient,
): Promise<StorageBreakdown | null> {
  const [disk, query] = await Promise.all([
    inspectNativeCacheDirectory(),
    estimateQueryCache(queryClient),
  ]);
  if (!disk) return null;
  const { imageCacheBytes, otherCacheBytes } = disk;
  const { bytes: queryCacheBytes, count: queryCacheCount } = query;
  const clearableBytes = imageCacheBytes + otherCacheBytes + queryCacheBytes;

  return {
    imageCacheBytes,
    otherCacheBytes,
    queryCacheBytes,
    queryCacheCount,
    clearableBytes,
  };
}

export async function clearImageCache(): Promise<void> {
  try {
    await Image.clearDiskCache();
  } catch {
    // ignore
  }
  try {
    await Image.clearMemoryCache();
  } catch {
    // ignore
  }
  try {
    const cacheDir = Paths.cache;
    if (cacheDir.exists) {
      for (const entry of cacheDir.list()) {
        if (isImageCacheEntry(entry.name)) {
          try {
            entry.delete();
          } catch {
            // ignore locked files
          }
        }
      }
    }
  } catch {
    // ignore
  }
}

export function clearOtherCache(): void {
  try {
    const cacheDir = Paths.cache;
    if (cacheDir.exists) {
      for (const entry of cacheDir.list()) {
        if (!isImageCacheEntry(entry.name) && !isProtectedCacheEntry(entry.name)) {
          try {
            entry.delete();
          } catch {
            // ignore locked system files
          }
        }
      }
    }
  } catch {
    // ignore
  }
}

export function clearQueryCache(queryClient: QueryClient): void {
  queryClient.clear();
  void clearHomeSnapshot();
  void clearUserListsSnapshot();
}

export async function clearAllCaches(queryClient: QueryClient): Promise<void> {
  clearQueryCache(queryClient);
  await Promise.all([clearHomeSnapshot(), clearUserListsSnapshot()]);
  await clearImageCache();
  clearOtherCache();
}
