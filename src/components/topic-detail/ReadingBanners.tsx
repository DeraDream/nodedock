import React from 'react';

import type { PendingJump } from '@/components/topic-detail/types';
import { NewRepliesBanner } from '@/components/topic-detail/NewRepliesBanner';
import { RestorePositionBanner } from '@/components/topic-detail/RestorePositionBanner';
import type { AppColors } from '@/theme/tokens';
import { MAX_JUMP_PAGE_FETCHES } from '@/utils/floorJump';

/**
 * 帖子底部上方的阅读提示条（同一时间只显示一条）。
 * 优先级：加载进度 > 「上次读到 #N 楼，点此继续」 > 「有 N 条新回复」。
 */
export function ReadingBanners({
  colors,
  bottomOffset,
  hidden,
  restoreFloor,
  activeJump,
  loadedPages,
  newReplies,
  onRestore,
  onDismissRestore,
  onCancelJump,
}: {
  colors: AppColors;
  bottomOffset: number;
  /** 帖内查找、回复输入框打开时隐藏。 */
  hidden: boolean;
  restoreFloor: number | null;
  activeJump: PendingJump | null;
  /** 已经加载的回复页数，用来显示「正在加载第几页」。 */
  loadedPages: number;
  newReplies: { count: number; onPress: () => void; onDismiss: () => void } | null;
  onRestore: () => void;
  onDismissRestore: () => void;
  onCancelJump: () => void;
}) {
  if (hidden) return null;
  if (restoreFloor === null && !activeJump) {
    if (!newReplies) return null;
    return (
      <NewRepliesBanner
        colors={colors}
        count={newReplies.count}
        bottomOffset={bottomOffset}
        onPress={newReplies.onPress}
        onDismiss={newReplies.onDismiss}
      />
    );
  }
  return (
    <RestorePositionBanner
      colors={colors}
      floor={activeJump?.floor ?? restoreFloor ?? 0}
      bottomOffset={bottomOffset}
      progress={
        activeJump
          ? { page: loadedPages + 1, fetches: activeJump.fetches, max: MAX_JUMP_PAGE_FETCHES }
          : null
      }
      onPress={onRestore}
      onDismiss={onDismissRestore}
      onCancel={onCancelJump}
    />
  );
}
