import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';

import { DEFAULT_API_HOST, NodeSeekApiError } from '@/api';

export function isChallengeRequiredError(error: unknown): boolean {
  if (error instanceof NodeSeekApiError && error.code === 'CHALLENGE_REQUIRED') {
    return true;
  }
  if (error instanceof Error && error.message.includes('站点触发了安全验证')) {
    return true;
  }
  return false;
}

export function openChallengeVerificationPage(targetPath = '/'): void {
  void Haptics.selectionAsync();
  const normalizedPath = targetPath.startsWith('http')
    ? targetPath
    : `${DEFAULT_API_HOST}${targetPath.startsWith('/') ? '' : '/'}${targetPath}`;
  router.push({
    pathname: '/in-app-browser',
    params: {
      url: normalizedPath,
      verify: '1',
    },
  });
}
