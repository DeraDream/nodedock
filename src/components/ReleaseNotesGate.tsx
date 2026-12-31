import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { router, usePathname, useRootNavigationState } from 'expo-router';
import { useEffect, useRef } from 'react';

import { useModeration } from '@/store/ModerationProvider';
import { STORAGE_KEYS } from '@/store/storage';
import { useAppTheme } from '@/theme/ThemeProvider';

export function ReleaseNotesGate() {
  const { isThemeReady } = useAppTheme();
  const { eulaAccepted, isLoaded } = useModeration();
  const navigation = useRootNavigationState();
  const pathname = usePathname();
  const presenting = useRef(false);
  const version = Constants.expoConfig?.version ?? '';

  useEffect(() => {
    if (
      !navigation?.key ||
      !isThemeReady ||
      !isLoaded ||
      !eulaAccepted ||
      !version ||
      presenting.current ||
      pathname === '/agreement' ||
      pathname === '/legal' ||
      pathname === '/release-notes'
    )
      return;
    let active = true;
    void AsyncStorage.getItem(`${STORAGE_KEYS.RELEASE_NOTES_SEEN_VERSION}:${version}`)
      .then((seen) => {
        if (active && seen !== '1' && !presenting.current) {
          presenting.current = true;
          router.push('/release-notes');
        }
      })
      .catch(() => {
        // Storage failures should not block access to the app.
      });
    return () => {
      active = false;
    };
  }, [navigation?.key, isThemeReady, isLoaded, eulaAccepted, version, pathname]);

  return null;
}
