import type { LegendListRef } from '@legendapp/list/react-native';
import * as Haptics from 'expo-haptics';
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';

import type {
  DisplayRow,
  JumpReason,
  JumpSettled,
  PendingJump,
} from '@/components/topic-detail/types';
import { getLoadErrorKind, planJumpStep } from '@/utils/floorJump';
import { toastError, toastInfo, toastSuccess } from '@/utils/toast';

interface FloorJumpOptions {
  topicId: number;
  enabled?: boolean;
  listRef: RefObject<LegendListRef | null>;
  displayRows: readonly DisplayRow[];
  hasNextPage: boolean;
  hasPreviousPage?: boolean;
  isFetchingNextPage: boolean;
  isFetchingPreviousPage?: boolean;
  isLoadingReplies?: boolean;
  firstLoadedPage?: number;
  lastLoadedPage?: number;
  totalPages?: number;
  commentsPerPage?: number;
  repliesError: unknown;
  fetchNextPage: (options?: { cancelRefetch?: boolean }) => Promise<unknown>;
  fetchPreviousPage?: (options?: { cancelRefetch?: boolean }) => Promise<unknown>;
  onJumpToPage?: (page: number) => void;
  opOnly: boolean;
  topOffset?: number;
  flashHighlightReply: (replyId: number) => void;
  promptFloor: (options: { onSubmit: (floor: number) => void }) => void;
  onPrepareJump?: (floor: number) => void;
}

/**
 * 跳到楼层（包括从「上次读到」提示跳转）。
 * 目标楼层可能在还没加载的页里：记下待跳转目标，每次列表数据变化后再尝试一次；
 * 找不到就加载下一页，但有两道限制（见 utils/floorJump）：
 * 一次跳转最多连续加载 MAX_JUMP_PAGE_FETCHES 页，且相邻两次请求至少间隔 JUMP_FETCH_SPACING_MS。
 * 到上限后停下并提示，用户再次跳转会继续加载。
 * 遇到频率限制 / Cloudflare 验证等错误立即停止，不再重试。
 * activeJump 是正在加载中的跳转（给界面显示进度），cancelJump 可以随时取消。
 */
export function useFloorJump({
  topicId,
  enabled = true,
  listRef,
  displayRows,
  hasNextPage,
  hasPreviousPage = false,
  isFetchingNextPage,
  isFetchingPreviousPage = false,
  isLoadingReplies = false,
  firstLoadedPage,
  lastLoadedPage,
  totalPages,
  commentsPerPage,
  repliesError,
  fetchNextPage,
  fetchPreviousPage,
  onJumpToPage,
  opOnly,
  topOffset = 12,
  flashHighlightReply,
  promptFloor,
  onPrepareJump,
}: FloorJumpOptions) {
  const pendingJumpRef = useRef<PendingJump | null>(null);
  const displayRowsRef = useRef(displayRows);
  useEffect(() => {
    displayRowsRef.current = displayRows;
  }, [displayRows]);
  const lastFetchAtRef = useRef(0);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const requestFrameRef = useRef<number | null>(null);
  const snapTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const settledSeqRef = useRef(0);
  const [settled, setSettled] = useState<JumpSettled | null>(null);
  const [retryTick, setRetryTick] = useState(0);
  const [activeJump, setActiveJump] = useState<PendingJump | null>(null);
  const [prevTopicId, setPrevTopicId] = useState(topicId);
  const [prevEnabled, setPrevEnabled] = useState(enabled);
  if (prevEnabled !== enabled) {
    setPrevEnabled(enabled);
    if (!enabled) {
      setActiveJump(null);
      setSettled(null);
    }
  }
  if (prevTopicId !== topicId) {
    setPrevTopicId(topicId);
    setActiveJump(null);
    setSettled(null);
  }

  const clearSnapTimers = useCallback(() => {
    if (snapTimersRef.current.length === 0) return;
    for (const timer of snapTimersRef.current) {
      clearTimeout(timer);
    }
    snapTimersRef.current = [];
  }, []);

  useEffect(() => {
    pendingJumpRef.current = null;
    lastFetchAtRef.current = 0;
    return () => {
      if (requestFrameRef.current !== null) {
        cancelAnimationFrame(requestFrameRef.current);
        requestFrameRef.current = null;
      }
      if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
      clearSnapTimers();
    };
  }, [clearSnapTimers, topicId]);

  useEffect(() => {
    if (enabled) return;
    pendingJumpRef.current = null;
    if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
    retryTimerRef.current = null;
    if (requestFrameRef.current !== null) cancelAnimationFrame(requestFrameRef.current);
    requestFrameRef.current = null;
    clearSnapTimers();
  }, [clearSnapTimers, enabled]);

  const resolvePendingJump = useCallback(() => {
    if (!enabled) return;
    const pending = pendingJumpRef.current;
    if (!pending) return;
    const settle = (outcome: JumpSettled['outcome']) => {
      pendingJumpRef.current = null;
      setActiveJump(null);
      settledSeqRef.current += 1;
      setSettled({
        seq: settledSeqRef.current,
        floor: pending.floor,
        reason: pending.reason,
        outcome,
      });
    };

    const step = planJumpStep({
      floors: displayRows.map((row) => row.floor),
      pinnedMask: displayRows.map((row) => Boolean(row.reply.isPinnedCopy)),
      targetFloor: pending.floor,
      hasNextPage: Boolean(hasNextPage),
      hasPreviousPage: Boolean(hasPreviousPage),
      firstLoadedPage,
      lastLoadedPage,
      totalPages,
      commentsPerPage,
      allowPageJump: !opOnly && Boolean(onJumpToPage),
      exactOnly: pending.reason === 'entry',
      isFetching: isFetchingNextPage || isFetchingPreviousPage || isLoadingReplies,
      hasError: Boolean(repliesError),
      fetches: pending.fetches,
      now: Date.now(),
      lastFetchAt: lastFetchAtRef.current,
    });

    switch (step.type) {
      case 'idle':
        return;
      case 'wait':
        if (!retryTimerRef.current) {
          retryTimerRef.current = setTimeout(() => {
            retryTimerRef.current = null;
            setRetryTick((tick) => tick + 1);
          }, step.ms);
        }
        return;
      case 'jump-page':
        pending.fetches += 1;
        setActiveJump({ ...pending });
        lastFetchAtRef.current = Date.now();
        onJumpToPage?.(step.page);
        return;
      case 'fetch-prev':
        pending.fetches += 1;
        setActiveJump({ ...pending });
        lastFetchAtRef.current = Date.now();
        void fetchPreviousPage?.({ cancelRefetch: false });
        return;
      case 'fetch':
        pending.fetches += 1;
        setActiveJump({ ...pending });
        lastFetchAtRef.current = Date.now();
        void fetchNextPage({ cancelRefetch: false });
        return;
      case 'scroll-top':
        settle('found');
        listRef.current?.scrollToOffset({
          offset: 0,
          animated: pending.reason === 'user' || pending.reason === 'entry',
        });
        return;
      case 'scroll': {
        const targetIndex = step.index;
        const target = displayRows[targetIndex];
        const shouldAnimate =
          pending.reason === 'user' ||
          pending.reason === 'entry' ||
          pending.reason === 'restore' ||
          pending.reason === 'reply';
        settle('found');
        clearSnapTimers();
        listRef.current?.scrollToIndex({
          index: targetIndex,
          animated: shouldAnimate,
          viewPosition: 0,
          viewOffset: topOffset,
        });
        // LegendList 未渲染的楼层先按 estimatedItemSize 估算位置；目标附近挂载测出真实高度后再静默校准一次落点
        const snapDelays = shouldAnimate ? [360] : [90, 220];
        snapTimersRef.current = snapDelays.map((delayMs) =>
          setTimeout(() => {
            if (pendingJumpRef.current) return;
            const currentIndex = displayRowsRef.current.findIndex(
              (row) => row.rowKey === target.rowKey,
            );
            if (currentIndex < 0) return;
            listRef.current?.scrollToIndex({
              index: currentIndex,
              animated: false,
              viewPosition: 0,
              viewOffset: topOffset,
            });
          }, delayMs),
        );
        flashHighlightReply(target.reply.id);
        if (pending.reason === 'restore' || pending.reason === 'auto-restore') {
          toastSuccess(`已回到上次读到的 #${target.floor}`, { iosIcon: 'bookmark.fill' });
        } else if (pending.reason !== 'reply' && target.floor !== pending.floor) {
          toastSuccess(
            opOnly
              ? `已跳到楼主的 #${target.floor}`
              : `#${pending.floor} 不可见，已跳到 #${target.floor}`,
          );
        }
        return;
      }
      case 'give-up': {
        settle(step.reason === 'cap' ? 'capped' : step.reason === 'error' ? 'error' : 'end');
        const last = displayRows[displayRows.length - 1];
        if (step.reason === 'error') {
          // 频率限制 / 验证 / 超时 / 其他错误：已经停止，不再自动重试
          const kind = getLoadErrorKind(repliesError);
          if (kind === 'rate-limited') {
            toastError('触发频率限制，已停止加载', '请稍等一会儿再试');
          } else if (kind === 'challenge') {
            toastError('需要完成安全验证', '请在页面内打开网页完成验证后重试');
          } else if (kind === 'timeout') {
            toastError('评论页连接超时', '当前网络较慢，可轻点重试');
          } else {
            const detailMsg =
              repliesError instanceof Error && repliesError.message
                ? repliesError.message
                : '请检查网络后重试';
            toastError('加载评论页失败', detailMsg);
          }
          return;
        }
        if (step.reason === 'cap') {
          if (last) {
            listRef.current?.scrollToIndex({
              index: displayRows.length - 1,
              animated: true,
              viewPosition: 0.08,
            });
          }
          toastInfo(
            '楼层较远，请继续向下浏览',
            `已加载到 #${last?.floor ?? 0}，还没到 #${pending.floor}`,
          );
          return;
        }
        if (pending.reason === 'reply') {
          if (last) {
            const lastIndex = displayRows.length - 1;
            clearSnapTimers();
            listRef.current?.scrollToIndex({
              index: lastIndex,
              animated: true,
              viewPosition: 0,
              viewOffset: topOffset,
            });
            snapTimersRef.current = [360].map((delayMs) =>
              setTimeout(() => {
                if (pendingJumpRef.current) return;
                listRef.current?.scrollToIndex({
                  index: lastIndex,
                  animated: false,
                  viewPosition: 0,
                  viewOffset: topOffset,
                });
              }, delayMs),
            );
            flashHighlightReply(last.reply.id);
          }
          return;
        }
        if (pending.reason === 'entry') {
          toastError(`没有找到 #${pending.floor}`, '该楼层可能已删除或不可见');
          return;
        }
        if (pending.reason === 'user') {
          if (last) {
            listRef.current?.scrollToIndex({
              index: displayRows.length - 1,
              animated: true,
              viewPosition: 0.08,
            });
          }
          toastError(
            `没有找到 #${pending.floor}`,
            opOnly ? '楼主没有更后面的回复' : '已跳到最后一楼',
          );
        } else {
          toastInfo(`#${pending.floor} 超出了已有的回复`);
        }
        return;
      }
    }
  }, [
    clearSnapTimers,
    commentsPerPage,
    displayRows,
    enabled,
    fetchNextPage,
    fetchPreviousPage,
    firstLoadedPage,
    flashHighlightReply,
    hasNextPage,
    hasPreviousPage,
    isFetchingNextPage,
    isFetchingPreviousPage,
    isLoadingReplies,
    lastLoadedPage,
    listRef,
    onJumpToPage,
    opOnly,
    repliesError,
    topOffset,
    totalPages,
  ]);

  useEffect(() => {
    if (!pendingJumpRef.current) return;
    if (requestFrameRef.current !== null) {
      cancelAnimationFrame(requestFrameRef.current);
    }
    const frame = requestAnimationFrame(() => {
      requestFrameRef.current = null;
      resolvePendingJump();
    });
    requestFrameRef.current = frame;
    return () => {
      cancelAnimationFrame(frame);
      if (requestFrameRef.current === frame) {
        requestFrameRef.current = null;
      }
    };
  }, [activeJump, resolvePendingJump, retryTick]);

  const requestJumpToFloor = useCallback(
    (floor: number, reason: JumpReason) => {
      onPrepareJump?.(floor);
      clearSnapTimers();
      if (requestFrameRef.current !== null) {
        cancelAnimationFrame(requestFrameRef.current);
      }
      pendingJumpRef.current = { floor, reason, fetches: 0 };
      setActiveJump({ floor, reason, fetches: 0 });
    },
    [clearSnapTimers, onPrepareJump],
  );

  /** 取消正在进行的跳转（已发出的那一页请求会照常完成）。 */
  const cancelJump = useCallback(() => {
    clearSnapTimers();
    if (!pendingJumpRef.current) return;
    pendingJumpRef.current = null;
    if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
    retryTimerRef.current = null;
    setActiveJump(null);
    toastInfo('已取消加载');
  }, [clearSnapTimers]);

  const handlePromptJumpToFloor = useCallback(() => {
    void Haptics.selectionAsync();
    promptFloor({
      onSubmit: (floor) => requestJumpToFloor(floor, 'user'),
    });
  }, [promptFloor, requestJumpToFloor]);

  return {
    requestJumpToFloor,
    handlePromptJumpToFloor,
    pendingJumpRef,
    settled,
    activeJump,
    cancelJump,
    clearSnapTimers,
  };
}
