import { useQueryClient } from '@tanstack/react-query';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import {
  auth,
  clearNativeCookies,
  configureApiClient,
  DEFAULT_API_HOST,
  isWithinUnreadMutationCooldown,
  members,
  queryKeys,
  type ApiHost,
  type AuthMode,
  type BalanceInfo,
  type Member,
  type RateLimitInfo,
  type WebSession,
} from '@/api';
import {
  clearNotificationTrackingState,
  disableBackgroundNotifications,
} from '@/services/backgroundNotifications';
import {
  clearAllStorage,
  deleteSecureItem,
  getSecureItem,
  setSecureItem,
  STORAGE_KEYS,
} from '@/store/storage';
import { refreshNodeSeekCookieCache } from '@/utils/nodeseekImage';

interface AuthContextValue {
  webSession: WebSession | null;
  accountKey: string;
  hasWebSession: boolean;
  authMode: AuthMode;
  isAuthenticated: boolean;
  isHydrated: boolean;
  host: ApiHost;
  rateLimit: RateLimitInfo | null;
  loginWithWebSession: (session: Omit<WebSession, 'loggedInAt'>) => Promise<Member>;
  logout: () => Promise<void>;
  resetAppAuth: () => Promise<void>;
  setHost: (nextHost: ApiHost) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  webSession: null,
  accountKey: 'guest',
  hasWebSession: false,
  authMode: 'guest',
  isAuthenticated: false,
  isHydrated: false,
  host: DEFAULT_API_HOST,
  rateLimit: null,
  loginWithWebSession: async () => {
    throw new Error('AuthProvider not mounted');
  },
  logout: async () => {},
  resetAppAuth: async () => {},
  setHost: async () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const [webSession, setWebSession] = useState<WebSession | null>(null);
  const loggingOutRef = useRef<Promise<void> | null>(null);
  const [host, setHostState] = useState<ApiHost>(DEFAULT_API_HOST);
  const [isHydrated, setIsHydrated] = useState(false);
  const [rateLimit, setRateLimit] = useState<RateLimitInfo | null>(null);

  const logout = useCallback(async () => {
    if (loggingOutRef.current) {
      return loggingOutRef.current;
    }

    const hadWebSession = Boolean(webSession);
    const cachedOnce = webSession?.once;

    const task = (async () => {
      try {
        await queryClient.cancelQueries();
        if (hadWebSession) {
          await auth.signout(cachedOnce);
        } else {
          await clearNativeCookies();
        }
      } catch {
        // Best-effort remote signout; always clear local credentials below
      } finally {
        await Promise.allSettled([
          deleteSecureItem(STORAGE_KEYS.WEB_SESSION),
          clearNotificationTrackingState(),
        ]);
        setWebSession(null);
        configureApiClient({ webSession: null });
        queryClient.clear();
        loggingOutRef.current = null;
      }
    })();

    loggingOutRef.current = task;
    return task;
  }, [queryClient, webSession]);

  useEffect(() => {
    let active = true;

    configureApiClient({
      onRateLimit: (info) => setRateLimit(info),
      onAccountObserved: (observed) => {
        if (observed.coin !== undefined || observed.rank !== undefined) {
          queryClient.setQueryData<BalanceInfo | null>(queryKeys.balance(), (prev) => {
            const coin = observed.coin ?? prev?.coin ?? prev?.bronze ?? 0;
            const rank = observed.rank ?? prev?.rank ?? prev?.silver ?? 0;
            const stardust = observed.stardust ?? prev?.stardust ?? prev?.gold ?? 0;
            const keepOptimisticUnread =
              isWithinUnreadMutationCooldown() &&
              prev?.unreadNotifications !== undefined &&
              (observed.unreadCount ?? 0) > prev.unreadNotifications;
            return {
              gold: stardust,
              silver: rank,
              bronze: coin,
              rank,
              coin,
              stardust,
              unreadNotifications: keepOptimisticUnread
                ? prev?.unreadNotifications
                : (observed.unreadCount ?? prev?.unreadNotifications),
            };
          });
        }
        setWebSession((prev) => {
          if (!prev) return prev;
          if (
            prev.uid === observed.uid &&
            prev.rank === observed.rank &&
            prev.coin === observed.coin &&
            prev.stardust === observed.stardust
          ) {
            return prev;
          }
          const updated: WebSession = {
            ...prev,
            uid: observed.uid || prev.uid,
            avatar: observed.avatar ?? prev.avatar,
            rank: observed.rank ?? prev.rank,
            coin: observed.coin ?? prev.coin,
            stardust: observed.stardust ?? prev.stardust,
            csrfToken: observed.csrfToken ?? prev.csrfToken,
            once: observed.csrfToken ?? prev.once,
          };
          void setSecureItem(STORAGE_KEYS.WEB_SESSION, JSON.stringify(updated));
          return updated;
        });
      },
    });

    (async () => {
      try {
        const [savedWebJson] = await Promise.all([
          getSecureItem(STORAGE_KEYS.WEB_SESSION),
          refreshNodeSeekCookieCache(),
        ]);
        if (!active) return;

        let parsedWebSession: WebSession | null = null;
        if (savedWebJson) {
          try {
            parsedWebSession = JSON.parse(savedWebJson) as WebSession;
          } catch {
            parsedWebSession = null;
          }
        }

        configureApiClient({
          webSession: parsedWebSession,
          host: DEFAULT_API_HOST,
        });

        setWebSession(parsedWebSession);
        setHostState(DEFAULT_API_HOST);
      } catch (err) {
        console.warn('[AuthProvider] Failed to hydrate auth state:', err);
      } finally {
        if (active) {
          setIsHydrated(true);
        }
      }
    })();

    return () => {
      active = false;
    };
  }, [queryClient]);

  const loginWithWebSession = useCallback(
    async (input: Omit<WebSession, 'loggedInAt'>): Promise<Member> => {
      if (loggingOutRef.current) {
        await loggingOutRef.current;
      }

      const nextSession: WebSession = {
        ...input,
        loggedInAt: Date.now(),
      };

      await setSecureItem(STORAGE_KEYS.WEB_SESSION, JSON.stringify(nextSession));
      configureApiClient({ webSession: nextSession });
      setWebSession(nextSession);

      let member: Member;
      try {
        member = await members.get(nextSession.username);
      } catch {
        member = {
          id: 0,
          username: nextSession.username,
          avatar: nextSession.avatar,
        };
      }

      queryClient.setQueryData(queryKeys.me(), member);
      void queryClient.invalidateQueries({ queryKey: queryKeys.notifications() });
      void queryClient.invalidateQueries({ queryKey: queryKeys.balance() });
      void queryClient.invalidateQueries({ queryKey: queryKeys.checkinStatus() });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.memberTopics(nextSession.username),
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.memberReplies(nextSession.username),
      });

      return member;
    },
    [queryClient],
  );

  const resetAppAuth = useCallback(async () => {
    if (loggingOutRef.current) {
      await loggingOutRef.current;
    }

    const cachedOnce = webSession?.once;
    const task = (async () => {
      try {
        await queryClient.cancelQueries();
        await auth.signout(cachedOnce);
      } catch {
        // Ignore network errors when clearing server/webview cookies
      } finally {
        await Promise.allSettled([disableBackgroundNotifications(), clearAllStorage()]);
        configureApiClient({
          webSession: null,
          host: DEFAULT_API_HOST,
        });
        setWebSession(null);
        setHostState(DEFAULT_API_HOST);
        setRateLimit(null);
        queryClient.clear();
        loggingOutRef.current = null;
      }
    })();

    loggingOutRef.current = task;
    return task;
  }, [queryClient, webSession]);

  const setHost = useCallback(
    async (_nextHost: ApiHost) => {
      setHostState(DEFAULT_API_HOST);
      configureApiClient({ host: DEFAULT_API_HOST });
      void queryClient.invalidateQueries();
    },
    [queryClient],
  );

  const hasWeb = Boolean(webSession?.username);
  const authMode: AuthMode = hasWeb ? 'web' : 'guest';
  const accountKey = webSession?.username
    ? `user:${webSession.username.toLowerCase()}`
    : 'guest';

  const value = useMemo<AuthContextValue>(
    () => ({
      webSession,
      accountKey,
      hasWebSession: hasWeb,
      authMode,
      isAuthenticated: hasWeb,
      isHydrated,
      host,
      rateLimit,
      loginWithWebSession,
      logout,
      resetAppAuth,
      setHost,
    }),
    [
      webSession,
      accountKey,
      hasWeb,
      authMode,
      isHydrated,
      host,
      rateLimit,
      loginWithWebSession,
      logout,
      resetAppAuth,
      setHost,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}
