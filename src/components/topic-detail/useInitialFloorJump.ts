import { useEffect, useRef } from 'react';

import type { JumpReason } from '@/components/topic-detail/types';

interface InitialFloorJumpOptions {
  topicId: number;
  /** 路由带来的目标楼层；没有时不做事。 */
  initialFloor: number | null;
  /** A new entry must retry the target even if the same topic was opened before. */
  entryRevision?: number;
  /** 主题和第一批回复已加载，可以开始跳转。 */
  ready: boolean;
  requestJumpToFloor: (floor: number, reason: JumpReason) => void;
}

/**
 * 从搜索框的带楼层链接打开帖子时，等回复加载后跳到该楼层。
 * 走 useFloorJump 的跳转逻辑，因此同样受单次页数上限和请求间隔限制。每个主题只跳一次。
 */
export function useInitialFloorJump({
  topicId,
  initialFloor,
  entryRevision = 0,
  ready,
  requestJumpToFloor,
}: InitialFloorJumpOptions): void {
  const jumpedKeyRef = useRef<string | null>(null);
  useEffect(() => {
    if (!ready || initialFloor === null || initialFloor < 0) return;
    const targetKey = `${entryRevision}:${topicId}:${initialFloor}`;
    if (jumpedKeyRef.current === targetKey) return;
    jumpedKeyRef.current = targetKey;
    requestJumpToFloor(initialFloor, 'entry');
  }, [entryRevision, initialFloor, ready, requestJumpToFloor, topicId]);
}
