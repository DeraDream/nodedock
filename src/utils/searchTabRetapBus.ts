import { activateCurrentSearch } from '../../modules/tab-bar-scroll-sync';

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

export function emitSearchTabRetap(): void {
  for (const listener of listeners) listener();
}
