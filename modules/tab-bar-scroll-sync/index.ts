import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';

interface TabBarScrollSyncNativeModule {
  syncActiveScrollView(): void;
  searchDiameter?(): Promise<number>;
  forceSyncActiveScrollView?(): void;
  activateCurrentSearch?(focus: boolean): void;
  searchRestorationStatus?(): Promise<string>;
  searchRestorationDetails?(): Promise<string>;
}

const nativeModule =
  Platform.OS === 'ios'
    ? requireOptionalNativeModule<TabBarScrollSyncNativeModule>('TabBarScrollSync')
    : null;

export async function readSearchDiameter(): Promise<number> {
  try {
    return (await nativeModule?.searchDiameter?.()) ?? 0;
  } catch {
    return 0;
  }
}

export function activateCurrentSearch(options?: { focus?: boolean }): void {
  try {
    nativeModule?.activateCurrentSearch?.(options?.focus ?? false);
  } catch {
    // The module can be unavailable in an older installed binary.
  }
}

export async function readSearchRestorationStatus(): Promise<string> {
  try {
    return (await nativeModule?.searchRestorationStatus?.()) ?? 'native-module-unavailable';
  } catch {
    return 'diagnostic-failed';
  }
}

export async function readSearchRestorationDetails(): Promise<string> {
  try {
    return (await nativeModule?.searchRestorationDetails?.()) ?? 'native-module-unavailable';
  } catch {
    return 'diagnostic-failed';
  }
}

export function syncTabBarScrollView(options?: { force?: boolean }): void {
  if (!nativeModule) return;
  try {
    if (options?.force && typeof nativeModule.forceSyncActiveScrollView === 'function') {
      nativeModule.forceSyncActiveScrollView();
      return;
    }
    nativeModule.syncActiveScrollView();
  } catch {
    // Graceful no-op when native module isn't linked in the current binary
  }
}
