import { notifyDrawerClosed, onDrawerClosed } from '@/utils/drawerTransition';

test('drawer closing listeners can unsubscribe, including during notification', () => {
  const first = jest.fn();
  const second = jest.fn();
  const unsubscribeFirst = onDrawerClosed(() => {
    first();
    unsubscribeFirst();
  });
  const unsubscribeSecond = onDrawerClosed(second);
  notifyDrawerClosed();
  notifyDrawerClosed();
  expect(first).toHaveBeenCalledTimes(1);
  expect(second).toHaveBeenCalledTimes(2);
  unsubscribeSecond();
});
