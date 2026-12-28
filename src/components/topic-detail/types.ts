import type { Reply } from '@/api';
import type { ReplyThreadRow } from '@/utils/replyThreading';

export interface DisplayRow {
  rowKey: string;
  reply: Reply;
  floor: number;
  threadRow?: ReplyThreadRow;
  threadRootId?: number;
}

export type JumpReason = 'user' | 'entry' | 'restore' | 'auto-restore' | 'reply';

export interface PendingJump {
  floor: number;
  reason: JumpReason;
  fetches: number;
}

/** 一次跳转结束（找到、达到上限或没有更多页）。seq 递增，方便订阅方判断是不是新事件。 */
export interface JumpSettled {
  seq: number;
  floor: number;
  reason: JumpReason;
  outcome: 'found' | 'capped' | 'end' | 'error';
}
