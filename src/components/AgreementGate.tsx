import { router, usePathname, useRootNavigationState } from 'expo-router';
import { useEffect, useRef } from 'react';

import { useModeration } from '@/store/ModerationProvider';
import { useAppTheme } from '@/theme/ThemeProvider';

export function AgreementGate() {
  const { eulaAccepted, isLoaded } = useModeration();
  const { isThemeReady } = useAppTheme();
  const rootNavigationState = useRootNavigationState();
  const pathname = usePathname();
  const presentingRef = useRef(false);

  const navReady = Boolean(rootNavigationState?.key);

  useEffect(() => {
    if (!navReady || !isLoaded || !isThemeReady) {
      return;
    }
    if (eulaAccepted) {
      presentingRef.current = false;
      return;
    }
    if (pathname === '/agreement' || pathname === '/legal') {
      presentingRef.current = true;
      return;
    }
    if (presentingRef.current) {
      return;
    }
    presentingRef.current = true;
    const timer = setTimeout(() => {
      router.push('/agreement');
    }, 120);
    return () => {
      clearTimeout(timer);
      if (pathname !== '/agreement' && pathname !== '/legal') {
        presentingRef.current = false;
      }
    };
  }, [eulaAccepted, isLoaded, isThemeReady, navReady, pathname]);

  return null;
}
