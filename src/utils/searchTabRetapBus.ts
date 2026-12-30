import {
  activateCurrentSearch,
  readSearchRestorationStatus,
} from '../../modules/tab-bar-scroll-sync';
import { logger } from '@/utils/logger';

type Listener = () => void;
const listeners = new Set<Listener>();

export function subscribeSearchTabRetap(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function shouldRestoreSearchOnReturn(
  hasFocused: boolean,
  wasAway: boolean,
  query: string,
): boolean {
  return hasFocused && wasAway && Boolean(query.trim());
}

export function restoreNativeSearch(focus = false): void {
  activateCurrentSearch({ focus });
}

export async function logSearchRestorationStatus(): Promise<void> {
  logger.info('Search restoration:', await readSearchRestorationStatus());
}

export function emitSearchTabRetap(): void {
  for (const listener of listeners) listener();
}
