import type { Reply } from '@/api';
import { buildReplyThreadRows } from '@/utils/replyThreading';

const reply = (floor: number, parent?: number): Reply =>
  ({
    id: floor,
    floor,
    content: parent ? `@user${parent} #${parent} 回复` : '顶层',
    member: { username: `user${floor}` },
  }) as Reply;

describe('封顶后的回复连线', () => {
  it('连接实际父楼，跨过其他子分支，并为重叠线路分配不同通道', () => {
    const replies = [
      reply(1),
      reply(2, 1),
      reply(3, 2),
      reply(4, 3),
      reply(35, 4),
      reply(37, 35),
      reply(40, 35),
      reply(41, 37),
      reply(42, 40),
    ];
    const rows = buildReplyThreadRows(replies).rows;
    const row = (floor: number) => rows.find((item) => item.floor === floor)!;
    expect(row(40).depth).toBe(row(42).depth);
    expect(row(42).parentFloor).toBe(40);
    expect(row(42).cappedIncomingLane).toBe(row(40).cappedOutgoingLane);
    expect(row(41).cappedIncomingLane).toBe(row(37).cappedOutgoingLane);
    expect(row(37).cappedIncomingLane).toBe(row(35).cappedOutgoingLane);
    expect(row(37).cappedOutgoingLane).not.toBe(row(35).cappedOutgoingLane);
    expect(row(41).cappedThroughLanes).toContain(row(35).cappedOutgoingLane);
  });

  it('折叠父楼时不创建通向隐藏回复的线路', () => {
    const replies = [reply(1), reply(2, 1), reply(3, 2), reply(4, 3), reply(5, 4), reply(6, 5)];
    const rows = buildReplyThreadRows(replies, undefined, new Set([5])).rows;
    expect(rows.find((row) => row.floor === 5)?.cappedOutgoingLane).toBeUndefined();
    expect(rows.some((row) => row.floor === 6)).toBe(false);
  });
});
