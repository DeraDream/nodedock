import { useSyncExternalStore } from 'react';

import {
  withoutSelection,
  withSelection,
  type SplitSelection,
  type SplitSelectionMap,
} from '@/utils/splitSelection';

/**
 * 各个列表页在双栏里「右侧正打开的帖子」。
 * 放在模块级而不是组件 state 里，这样帖子页（单栏推入的 /topic/[id]）在窗口展开成双栏时，
 * 可以把帖子交还给它所属的列表页，再退回去。
 */
let selections: SplitSelectionMap = {};
const listeners = new Set<() => void>();
const mountedOwners = new Map<string, number>();

function emit() {
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getSplitSelection(owner: string): SplitSelection | null {
  return selections[owner] ?? null;
}

export function setSplitSelection(owner: string, selection: SplitSelection): void {
  const next = withSelection(selections, owner, selection);
  if (next === selections) return;
  selections = next;
  emit();
}

export function clearSplitSelection(owner: string): void {
  const next = withoutSelection(selections, owner);
  if (next === selections) return;
  selections = next;
  emit();
}

/** 列表页挂载时登记；全部卸载后清掉它的选择，下次进入页面不会残留。 */
export function registerSplitOwner(owner: string): () => void {
  mountedOwners.set(owner, (mountedOwners.get(owner) ?? 0) + 1);
  return () => {
    const count = (mountedOwners.get(owner) ?? 1) - 1;
    if (count <= 0) {
      mountedOwners.delete(owner);
      clearSplitSelection(owner);
    } else {
      mountedOwners.set(owner, count);
    }
  };
}

export function isSplitOwnerMounted(owner: string): boolean {
  return (mountedOwners.get(owner) ?? 0) > 0;
}

export function useSplitSelection(owner: string): SplitSelection | null {
  return useSyncExternalStore(
    subscribe,
    () => selections[owner] ?? null,
    () => null,
  );
}
