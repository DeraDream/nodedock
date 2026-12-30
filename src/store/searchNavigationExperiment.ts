import { useSyncExternalStore } from 'react';

/** Temporary diagnostic mode. It is deliberately not persisted across app launches. */
export type SearchNavigationExperimentMode = 'A' | 'B';
let mode: SearchNavigationExperimentMode = 'A';
const listeners = new Set<() => void>();

export function getSearchNavigationExperimentMode(): SearchNavigationExperimentMode {
  return mode;
}

export function setSearchNavigationExperimentMode(next: SearchNavigationExperimentMode): void {
  if (next === mode) return;
  mode = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useSearchNavigationExperimentMode(): SearchNavigationExperimentMode {
  return useSyncExternalStore(
    subscribe,
    getSearchNavigationExperimentMode,
    getSearchNavigationExperimentMode,
  );
}

/** Mode B changes only search -> topic detail; other tabs and routes retain normal behavior. */
export function shouldHideTabBarForExperiment(
  segments: readonly string[],
  testMode: SearchNavigationExperimentMode,
): boolean {
  if (segments[1] !== '(tabs)') return false;
  const child = segments[3];
  const isNested = Boolean(
    child && !['index', 'nodes', 'notifications', 'me', 'search'].includes(child),
  );
  const searchTopic = segments[2] === '(search)' && child === 'topic';
  return isNested && !(testMode === 'B' && searchTopic);
}
