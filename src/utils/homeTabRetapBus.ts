type HomeTabRetapListener = () => void;

const listeners = new Set<HomeTabRetapListener>();

export function subscribeHomeTabRetap(listener: HomeTabRetapListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function emitHomeTabRetap(): void {
  for (const listener of listeners) {
    listener();
  }
}
