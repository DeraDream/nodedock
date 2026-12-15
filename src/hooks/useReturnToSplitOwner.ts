import { router, useIsFocused } from 'expo-router';
import { useEffect, useRef } from 'react';

import { useDuoSplitLayout } from '@/hooks/useDuo';
import { isSplitOwnerMounted, setSplitSelection } from '@/store/splitSelection';
import { shouldReturnToSplitOwner } from '@/utils/splitSelection';

/**
 * 帖子页（单栏下从列表页推入）在窗口展开成双栏时：
 * 把帖子交还给原来的列表页（右栏继续显示），然后退回列表页。
 * 没有 owner（深链接、帖子里的链接、「全屏阅读」）或列表页已不在时，保持全屏不动。
 */
export function useReturnToSplitOwner(input: {
  topicId: number;
  floor: number | null;
  owner: string | null;
}): void {
  const { isSplitMode } = useDuoSplitLayout();
  const isFocused = useIsFocused();
  const handledRef = useRef(false);
  const { topicId, floor, owner } = input;

  useEffect(() => {
    if (!isSplitMode) {
      handledRef.current = false;
      return;
    }
    if (handledRef.current || !owner) return;
    const ok = shouldReturnToSplitOwner({
      isSplit: isSplitMode,
      isFocused,
      owner,
      ownerMounted: isSplitOwnerMounted(owner),
      canGoBack: router.canGoBack(),
      topicId,
    });
    if (!ok) return;
    handledRef.current = true;
    setSplitSelection(owner, { topicId, floor });
    router.back();
  }, [isSplitMode, isFocused, owner, topicId, floor]);
}
