import { useInfiniteQuery, useQuery } from '@tanstack/react-query';

import {
  fetchConnections,
  fetchCreditPage,
  fetchMemberProfileDetail,
  fetchStardustPage,
  findMembers,
  type ConnectionKind,
} from '@/api/account';
import { NodeSeekApiError } from '@/api/client';
import { queryKeys } from '@/api/queryKeys';
import { useAuth } from '@/store/AuthProvider';
import { normalizeMemberQuery } from '@/utils/accountParsers';

export const accountKeys = {
  root: (accountKey: string | null | undefined) =>
    [...queryKeys.all, 'account', accountKey ?? 'anon'] as const,
  credit: (accountKey: string | null | undefined) =>
    [...accountKeys.root(accountKey), 'credit'] as const,
  stardust: (accountKey: string | null | undefined, uid: number) =>
    [...accountKeys.root(accountKey), 'stardust', uid] as const,
  connections: (accountKey: string | null | undefined, kind: ConnectionKind) =>
    [...accountKeys.root(accountKey), 'connections', kind] as const,
  profile: (accountKey: string | null | undefined, uid: number) =>
    [...accountKeys.root(accountKey), 'profile', uid] as const,
  find: (query: string) => [...queryKeys.all, 'member-find', query] as const,
};

/** 频率限制（429）和验证错误不自动重试，避免越试越被限 */
function shouldRetry(failureCount: number, error: unknown): boolean {
  if (error instanceof NodeSeekApiError) {
    if (['RATE_LIMITED', 'CHALLENGE_REQUIRED', 'UNAUTHORIZED'].includes(error.code)) return false;
  }
  return failureCount < 1;
}

export function useCreditPages() {
  const { accountKey, hasWebSession } = useAuth();
  return useInfiniteQuery({
    queryKey: accountKeys.credit(accountKey),
    queryFn: ({ pageParam, signal }) => fetchCreditPage(pageParam, signal),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.hasMore ? last.page + 1 : undefined),
    enabled: hasWebSession,
    staleTime: 5 * 60 * 1000,
    retry: shouldRetry,
  });
}

export function useStardustPages(uid: number | undefined) {
  const { accountKey, hasWebSession } = useAuth();
  return useInfiniteQuery({
    queryKey: accountKeys.stardust(accountKey, uid ?? 0),
    queryFn: ({ pageParam, signal }) => fetchStardustPage(uid ?? 0, pageParam, signal),
    initialPageParam: undefined as string | number | undefined,
    getNextPageParam: (last) => (last.hasMore ? last.cursor : undefined),
    enabled: hasWebSession && Boolean(uid),
    staleTime: 5 * 60 * 1000,
    retry: shouldRetry,
  });
}

export function useConnections(kind: ConnectionKind) {
  const { accountKey, hasWebSession } = useAuth();
  return useQuery({
    queryKey: accountKeys.connections(accountKey, kind),
    queryFn: ({ signal }) => fetchConnections(kind, signal),
    enabled: hasWebSession,
    staleTime: 60 * 1000,
    retry: shouldRetry,
  });
}

export function useMemberFind(query: string, enabled: boolean) {
  const keyword = normalizeMemberQuery(query);
  return useQuery({
    queryKey: accountKeys.find(keyword),
    queryFn: ({ signal }) => findMembers(keyword, signal),
    enabled: enabled && keyword.length > 0,
    staleTime: 5 * 60 * 1000,
    retry: false,
  });
}

export function useMyProfileDetail(uid: number | undefined) {
  const { accountKey, hasWebSession } = useAuth();
  return useQuery({
    queryKey: accountKeys.profile(accountKey, uid ?? 0),
    queryFn: () => fetchMemberProfileDetail(uid ?? 0),
    enabled: hasWebSession && Boolean(uid),
    staleTime: 0,
    retry: shouldRetry,
  });
}
