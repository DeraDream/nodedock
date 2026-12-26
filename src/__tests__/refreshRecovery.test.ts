import { shouldRecoverRefreshOverscroll, waitForRefresh } from '@/utils/refreshRecovery';

describe('refresh recovery', () => {
  it('only repairs an idle, focused iOS list stranded above the top', () => {
    const base = { platform: 'ios', isFocused: true, isDragging: false, offset: -90 };
    expect(shouldRecoverRefreshOverscroll(base)).toBe(true);
    expect(shouldRecoverRefreshOverscroll({ ...base, offset: 0 })).toBe(false);
    expect(shouldRecoverRefreshOverscroll({ ...base, offset: -5 })).toBe(false);
    expect(shouldRecoverRefreshOverscroll({ ...base, offset: 250 })).toBe(false);
    expect(shouldRecoverRefreshOverscroll({ ...base, isDragging: true })).toBe(false);
    expect(shouldRecoverRefreshOverscroll({ ...base, isFocused: false })).toBe(false);
    expect(shouldRecoverRefreshOverscroll({ ...base, platform: 'android' })).toBe(false);
  });

  it('releases the UI on timeout without cancelling the original work', async () => {
    jest.useFakeTimers();
    let finish!: (value: string) => void;
    const work = new Promise<string>((resolve) => {
      finish = resolve;
    });
    const waiting = waitForRefresh(work, 1000);
    jest.advanceTimersByTime(1000);
    await expect(waiting).resolves.toEqual({ timedOut: true });
    finish('done');
    await expect(work).resolves.toBe('done');
    jest.useRealTimers();
  });

  it('returns successful results and clears its timeout', async () => {
    jest.useFakeTimers();
    await expect(waitForRefresh(Promise.resolve('ok'), 1000)).resolves.toEqual({
      timedOut: false,
      value: 'ok',
    });
    expect(jest.getTimerCount()).toBe(0);
    jest.useRealTimers();
  });
});
