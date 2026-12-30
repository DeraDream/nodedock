import {
  activateCurrentSearch,
  readSearchRestorationStatus,
  readSearchRestorationDetails,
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

export async function logSearchRestorationStatus(
  source:
    | 'return'
    | 'return-request'
    | 'retap-request'
    | 'retap-after'
    | 'submit-after'
    | 'open-topic-request' = 'return',
): Promise<void> {
  const [status, details] = await Promise.all([
    readSearchRestorationStatus(),
    readSearchRestorationDetails(),
  ]);
  logger.info('Search restoration:', source, status);
  logger.info('Search details:', source, details);
}

export function emitSearchTabRetap(): void {
  logger.info('Search event: tab-retap');
  for (const listener of listeners) listener();
}
