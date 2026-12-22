import type { LegendListRef, OnViewableItemsChangedInfo } from '@legendapp/list/react-native';
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';

import type { JumpReason, JumpSettled, PendingJump } from '@/components/topic-detail/types';
import { getReadingPosition, saveReadingPosition } from '@/store/readingPosition';
import { decideRestore } from '@/utils/floorJump';

interface ReadingPositionOptions {
  accountKey: string;
  topicId: number;
  /** 主题已加载完整（不是预览、不是被屏蔽），可以开始处理阅读位置 */
  ready: boolean;
  /** 主楼 Header 已完成首次布局测量，此时 scrollToIndex 能拿到准确的主楼高度 */
  headerReady: boolean;
  /** 主楼 Header 实时高度（px） */
  headerHeightRef: RefObject<number>;
  /** 第一批回复已经加载出来 */
  hasFirstReplies: boolean;
  /** 已加载（并显示）的楼层，下标与列表行一一对应 */
  floors: readonly number[];
  /** 与 floors 一一对应：true 表示第 1 页顶部的置顶热评副本 */
  pinnedMask?: readonly boolean[];
  hasPreviousPage?: boolean;
  hasNextPage?: boolean;
  pendingJumpRef: RefObject<PendingJump | null>;
  requestJumpToFloor: (floor: number, reason: JumpReason) => void;
  settled: JumpSettled | null;
  /** 打开时已指定要跳的楼层（例如带楼层的链接），此时不恢复上次位置、也不显示提示。 */
  skipRestore?: boolean;
  listRef: RefObject<LegendListRef | null>;
}

/** 一楼至少要在导航栏下方露出这么多像素才算「正在读」。 */
const MIN_VISIBLE_PX = 24;
const JUMP_WRITE_COOLDOWN_MS = 900;

/**
 * 根据滚动偏移与 LegendList 同步布局快照，计算当前在导航栏正下方阅读的楼层。
 * 返回 0 表示仍在阅读主楼（或第 1 楼尚未滚到顶部），返回 null 表示布局尚未就绪。
 */
export function computeActiveReadingFloor(params: {
  scrolledY: number;
  headerHeight: number;
  floors: readonly number[];
  pinnedMask?: readonly boolean[];
  startIndex: number;
  endIndex: number;
  positionAtIndex: (index: number) => number | undefined;
  sizeAtIndex: (index: number) => number | undefined;
}): number | null {
  const {
    scrolledY,
    headerHeight,
    floors,
    pinnedMask,
    startIndex,
    endIndex,
    positionAtIndex,
    sizeAtIndex,
  } = params;
  if (headerHeight <= 0 || floors.length === 0) return null;

  // 主楼还未滚出导航栏下沿时，视为从头阅读主楼
  if (scrolledY < Math.max(0, headerHeight - MIN_VISIBLE_PX)) {
    return 0;
  }

  const itemVisibleTop = Math.max(0, scrolledY - headerHeight) + MIN_VISIBLE_PX;
  const start = Math.max(0, startIndex);
  const end = Math.min(floors.length - 1, Math.max(start, endIndex));

  for (let i = start; i <= end; i += 1) {
    const pos = positionAtIndex(i);
    if (pos === undefined) continue;
    const knownSize = sizeAtIndex(i);
    const nextPos = i + 1 < floors.length ? positionAtIndex(i + 1) : undefined;
    const height =
      knownSize !== undefined && knownSize > 0
        ? knownSize
        : nextPos !== undefined && nextPos > pos
          ? nextPos - pos
          : 96;
    if (pos + height > itemVisibleTop) {
      if (pinnedMask?.[i]) return 1;
      return floors[i] ?? null;
    }
  }

  return null;
}

/**
 * 记住并恢复阅读位置：
 * - 打开主题且主楼完成测量后：
 *   - 若上次读到的楼层已在已加载列表中（第 1 页或仍在缓存中的分页），立即无动画精准定位到该楼层；
 *   - 若上次读到的楼层在尚未加载的后续分页中，底部显示「上次读到 #N 楼，点此继续」，点击后自动拉取分页并定位；
 * - 滚动过程中按导航栏下沿的实际内容坐标同步记录当前楼层，滑完立即右滑退出也不会漏记或偏一楼。
 */
export function useReadingPosition({
  accountKey,
  topicId,
  ready,
  headerReady,
  headerHeightRef,
  hasFirstReplies,
  floors,
  pinnedMask,
  hasPreviousPage = false,
  hasNextPage = false,
  pendingJumpRef,
  requestJumpToFloor,
  settled,
  skipRestore = false,
  listRef,
}: ReadingPositionOptions) {
  const [restoreFloor, setRestoreFloor] = useState<number | null>(null);
  const [prevTopicId, setPrevTopicId] = useState(topicId);
  const [seenSettledSeq, setSeenSettledSeq] = useState(0);
  const trackingTopicRef = useRef<number | null>(null);
  const restoreCheckedTopicRef = useRef<number | null>(null);
  const lastSavedFloorRef = useRef<number | null>(null);
  const currentTopicIdRef = useRef(topicId);
  const jumpCooldownUntilRef = useRef(0);
  const seenSettledEffectSeqRef = useRef(0);
  const restoreFloorRef = useRef<number | null>(null);
  const floorsRef = useRef<readonly number[]>(floors);
  const pinnedMaskRef = useRef<readonly boolean[] | undefined>(pinnedMask);
  const lastScrolledYRef = useRef(0);

  if (prevTopicId !== topicId) {
    setPrevTopicId(topicId);
    setRestoreFloor(null);
  }

  if (settled && settled.seq !== seenSettledSeq) {
    setSeenSettledSeq(settled.seq);
    if (
      (settled.reason === 'restore' || settled.reason === 'auto-restore') &&
      settled.outcome === 'found'
    ) {
      setRestoreFloor(null);
    }
  }

  useEffect(() => {
    restoreFloorRef.current = restoreFloor;
  }, [restoreFloor]);

  useEffect(() => {
    floorsRef.current = floors;
    pinnedMaskRef.current = pinnedMask;
  }, [floors, pinnedMask]);

  useEffect(() => {
    if (!settled || settled.seq === seenSettledEffectSeqRef.current) return;
    seenSettledEffectSeqRef.current = settled.seq;
    jumpCooldownUntilRef.current = Date.now() + JUMP_WRITE_COOLDOWN_MS;
    if (
      (settled.reason === 'restore' || settled.reason === 'auto-restore') &&
      settled.outcome === 'found'
    ) {
      restoreFloorRef.current = null;
    }
  }, [settled]);

  useEffect(() => {
    currentTopicIdRef.current = topicId;
    trackingTopicRef.current = null;
    restoreCheckedTopicRef.current = null;
    lastSavedFloorRef.current = null;
    jumpCooldownUntilRef.current = 0;
    restoreFloorRef.current = null;
    lastScrolledYRef.current = 0;
  }, [topicId]);

  // 主楼布局与第一批回复均就绪后，检查并恢复上次阅读位置
  useEffect(() => {
    if (!ready || !hasFirstReplies || !headerReady) return;
    if (restoreCheckedTopicRef.current === topicId) return;
    restoreCheckedTopicRef.current = topicId;
    if (skipRestore) {
      trackingTopicRef.current = topicId;
      return;
    }
    const targetTopicId = topicId;
    void getReadingPosition(accountKey, targetTopicId).then((floor) => {
      if (currentTopicIdRef.current !== targetTopicId) return;
      const decision = decideRestore(floorsRef.current, floor, {
        pinnedMask: pinnedMaskRef.current,
        hasPreviousPage,
        hasNextPage,
      });
      if (decision === 'jump' && floor) {
        lastSavedFloorRef.current = floor;
        jumpCooldownUntilRef.current = Date.now() + JUMP_WRITE_COOLDOWN_MS;
        trackingTopicRef.current = targetTopicId;
        requestJumpToFloor(floor, 'auto-restore');
        return;
      }
      if (decision === 'prompt' && floor) {
        restoreFloorRef.current = floor;
        setRestoreFloor(floor);
      }
      trackingTopicRef.current = targetTopicId;
    });
  }, [
    accountKey,
    hasFirstReplies,
    hasNextPage,
    hasPreviousPage,
    headerReady,
    ready,
    requestJumpToFloor,
    skipRestore,
    topicId,
  ]);

  /** 用户点提示：已加载楼层直接平滑滚过去，未加载楼层按节流自动往后拉取（见 useFloorJump）。 */
  const jumpToRestoreFloor = useCallback(() => {
    const target = restoreFloorRef.current ?? restoreFloor;
    if (!target) return;
    lastSavedFloorRef.current = target;
    jumpCooldownUntilRef.current = Date.now() + JUMP_WRITE_COOLDOWN_MS;
    requestJumpToFloor(target, 'restore');
  }, [requestJumpToFloor, restoreFloor]);

  const dismissRestore = useCallback(() => {
    restoreFloorRef.current = null;
    setRestoreFloor(null);
  }, []);

  const applyTopFloor = useCallback(
    (topFloor: number) => {
      const pendingRestore = restoreFloorRef.current;
      if (pendingRestore !== null) {
        // 提示还在：没读到那一楼之前不覆盖已保存的位置
        if (topFloor < pendingRestore) return;
        restoreFloorRef.current = null;
        setRestoreFloor(null);
      }
      const floorToSave = topFloor <= 1 ? 0 : topFloor;
      if (lastSavedFloorRef.current === floorToSave) return;
      lastSavedFloorRef.current = floorToSave;
      saveReadingPosition(accountKey, topicId, floorToSave);
    },
    [accountKey, topicId],
  );

  /** 同步计算并记录当前阅读楼层（无异步测量延迟，退出瞬间也不会丢）。 */
  const recordAtScrolledY = useCallback(
    (scrolledY: number) => {
      lastScrolledYRef.current = scrolledY;
      if (trackingTopicRef.current !== topicId || pendingJumpRef.current) return;
      if (Date.now() < jumpCooldownUntilRef.current) return;
      const list = listRef.current;
      if (!list) return;
      const state = list.getState();
      if (!state) return;

      const topFloor = computeActiveReadingFloor({
        scrolledY,
        headerHeight: headerHeightRef.current,
        floors: floorsRef.current,
        pinnedMask: pinnedMaskRef.current,
        startIndex: state.start ?? 0,
        endIndex: state.end ?? 0,
        positionAtIndex: state.positionAtIndex,
        sizeAtIndex: state.sizeAtIndex,
      });
      if (topFloor === null) return;
      applyTopFloor(topFloor);
    },
    [applyTopFloor, headerHeightRef, listRef, pendingJumpRef, topicId],
  );

  // 兼容列表可见项回调（例如数据分页更新但 scroll 没动时复核一次）
  const handleViewableItemsChanged = useCallback(
    (_info: OnViewableItemsChangedInfo<{ floor: number }>) => {
      recordAtScrolledY(lastScrolledYRef.current);
    },
    [recordAtScrolledY],
  );

  return {
    restoreFloor,
    jumpToRestoreFloor,
    dismissRestore,
    recordAtScrolledY,
    handleViewableItemsChanged,
  };
}
