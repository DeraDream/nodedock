import type { OnViewableItemsChangedInfo } from '@legendapp/list/react-native';
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';

import type { JumpReason, JumpSettled, PendingJump } from '@/components/topic-detail/types';
import { getReadingPosition, saveReadingPosition } from '@/store/readingPosition';
import { decideRestore } from '@/utils/floorJump';

interface ReadingPositionOptions {
  accountKey: string;
  topicId: number;
  /** 主题已加载完整（不是预览、不是被屏蔽），可以开始处理阅读位置 */
  ready: boolean;
  /** 第一批回复已经加载出来 */
  hasFirstReplies: boolean;
  /** 已加载（并显示）的楼层 */
  floors: readonly number[];
  pendingJumpRef: RefObject<PendingJump | null>;
  requestJumpToFloor: (floor: number, reason: JumpReason) => void;
  settled: JumpSettled | null;
  /** 打开时已指定要跳的楼层（例如带楼层的链接），此时不恢复上次位置、也不显示提示。 */
  skipRestore?: boolean;
}

/**
 * 记住并恢复阅读位置。
 * - 打开主题时只在**已加载**的楼层里找上次的位置：找到就直接跳；
 *   没找到不自动翻页，而是返回 restoreFloor，界面显示「上次读到 #N，点此跳转」，点了才去加载。
 * - 提示显示期间不会用「从头读」的位置覆盖已保存的记录，直到用户读过那一楼或手动关闭提示。
 */
export function useReadingPosition({
  accountKey,
  topicId,
  ready,
  hasFirstReplies,
  floors,
  pendingJumpRef,
  requestJumpToFloor,
  settled,
  skipRestore = false,
}: ReadingPositionOptions) {
  const [restoreFloor, setRestoreFloor] = useState<number | null>(null);
  const [prevTopicId, setPrevTopicId] = useState(topicId);
  const [seenSettledSeq, setSeenSettledSeq] = useState(0);
  const trackingTopicRef = useRef<number | null>(null);
  const restoreCheckedTopicRef = useRef<number | null>(null);
  const lastSavedFloorRef = useRef<number | null>(null);
  const currentTopicIdRef = useRef(topicId);
  const jumpCooldownUntilRef = useRef(0);

  if (prevTopicId !== topicId) {
    setPrevTopicId(topicId);
    setRestoreFloor(null);
  }

  // 恢复类跳转成功后收起提示，并在滚动动画期间短暂冻结写盘覆盖
  if (settled && settled.seq !== seenSettledSeq) {
    setSeenSettledSeq(settled.seq);
    jumpCooldownUntilRef.current = Date.now() + 750;
    if (settled.reason === 'restore' && settled.outcome === 'found') {
      setRestoreFloor(null);
    }
  }

  useEffect(() => {
    currentTopicIdRef.current = topicId;
    trackingTopicRef.current = null;
    restoreCheckedTopicRef.current = null;
    lastSavedFloorRef.current = null;
    jumpCooldownUntilRef.current = 0;
  }, [topicId]);

  // 首次加载出回复后，检查是否有上次的阅读位置：
  // 无论该楼层已在内存缓存里还是在后续分页，统一弹出「上次读到 #N 楼，点此继续」提示条，由用户点击平滑跳回。
  useEffect(() => {
    if (!ready || !hasFirstReplies) return;
    if (restoreCheckedTopicRef.current === topicId) return;
    restoreCheckedTopicRef.current = topicId;
    if (skipRestore) {
      // 不恢复，但照常开始记录之后的阅读位置
      trackingTopicRef.current = topicId;
      return;
    }
    const targetTopicId = topicId;
    void getReadingPosition(accountKey, targetTopicId).then((floor) => {
      if (currentTopicIdRef.current !== targetTopicId) return;
      trackingTopicRef.current = targetTopicId;
      const decision = decideRestore(floors, floor);
      if ((decision === 'jump' || decision === 'prompt') && floor) {
        setRestoreFloor(floor);
      }
    });
  }, [accountKey, floors, hasFirstReplies, ready, skipRestore, topicId]);

  /** 用户点提示：已加载楼层直接平滑滚过去，未加载楼层按节流自动往后拉取（见 useFloorJump）。 */
  const jumpToRestoreFloor = useCallback(() => {
    if (!restoreFloor) return;
    jumpCooldownUntilRef.current = Date.now() + 750;
    requestJumpToFloor(restoreFloor, 'restore');
  }, [requestJumpToFloor, restoreFloor]);

  const dismissRestore = useCallback(() => setRestoreFloor(null), []);

  // 记录当前屏幕顶部的楼层；回到前两楼视为从头读，清除记录
  const handleViewableItemsChanged = useCallback(
    ({ viewableItems }: OnViewableItemsChangedInfo<{ floor: number }>) => {
      if (trackingTopicRef.current !== topicId || pendingJumpRef.current) return;
      if (Date.now() < jumpCooldownUntilRef.current) return;
      let topFloor: number | null = null;
      for (const token of viewableItems) {
        const row = token.item;
        if (!token.isViewable || !row) continue;
        if (topFloor === null || row.floor < topFloor) {
          topFloor = row.floor;
        }
      }
      if (topFloor === null) return;
      if (restoreFloor !== null) {
        // 提示还在：没读到那一楼之前不覆盖已保存的位置
        if (topFloor < restoreFloor) return;
        setRestoreFloor(null);
      }
      const floorToSave = topFloor <= 1 ? 0 : topFloor;
      if (lastSavedFloorRef.current === floorToSave) return;
      lastSavedFloorRef.current = floorToSave;
      saveReadingPosition(accountKey, topicId, floorToSave);
    },
    [accountKey, pendingJumpRef, restoreFloor, topicId],
  );

  return { restoreFloor, jumpToRestoreFloor, dismissRestore, handleViewableItemsChanged };
}
