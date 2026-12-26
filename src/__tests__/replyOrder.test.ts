import type { Reply } from '@/api';
import { orderReplyRows } from '@/utils/replyOrder';

const row = (floor: number, isPinnedCopy = false) => ({
  floor,
  reply: { id: floor, isPinnedCopy } as Reply,
});

test('reverse order shows newest real floors first and excludes pinned duplicates', () => {
  const rows = [row(7, true), row(1), row(2), row(7)];
  expect(orderReplyRows(rows, true).map((item) => item.floor)).toEqual([7, 2, 1]);
  expect(orderReplyRows(rows, false)).toEqual(rows);
  expect(rows.map((item) => item.floor)).toEqual([7, 1, 2, 7]);
});

test('descending order uses floor numbers even when hot replies were returned first', () => {
  const rows = [row(7), row(22), row(1), row(2), row(4)];
  expect(orderReplyRows(rows, true).map((item) => item.floor)).toEqual([22, 7, 4, 2, 1]);
});
