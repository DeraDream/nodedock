type Listener = () => void;
const closingListeners = new Set<Listener>();

export function onDrawerClosed(listener: Listener): () => void {
  closingListeners.add(listener);
  return () => {
    closingListeners.delete(listener);
  };
}

export function notifyDrawerClosed(): void {
  for (const listener of [...closingListeners]) listener();
}
