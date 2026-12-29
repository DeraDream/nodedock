import { createMemberBadgeQueue } from '@/utils/memberBadgeQueue';

describe('member badge lookups', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it('shares simultaneous lookups and refreshes again after the cooldown', async () => {
    const fetch = jest.fn(async () => {});
    const subscribe = createMemberBadgeQueue(fetch);
    const leave = subscribe('Alice');
    subscribe('alice', 42);
    leave();
    await jest.advanceTimersByTimeAsync(200);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith('Alice', 42);
    subscribe('Alice', 42);
    await jest.advanceTimersByTimeAsync(200);
    expect(fetch).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(5 * 60_000);
    subscribe('Alice', 42);
    await jest.advanceTimersByTimeAsync(200);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('refreshes once per topic visit while still sharing simultaneous lookups', async () => {
    const fetch = jest.fn(async () => {});
    const subscribe = createMemberBadgeQueue(fetch);
    subscribe('Alice', 42);
    await jest.advanceTimersByTimeAsync(200);
    expect(fetch).toHaveBeenCalledTimes(1);

    subscribe('Alice', 42, 'visit-1');
    subscribe('alice', 42, 'visit-1');
    await jest.advanceTimersByTimeAsync(200);
    expect(fetch).toHaveBeenCalledTimes(2);
    subscribe('Alice', 42, 'visit-1');
    await jest.advanceTimersByTimeAsync(200);
    expect(fetch).toHaveBeenCalledTimes(2);
    subscribe('Alice', 42, 'visit-2');
    await jest.advanceTimersByTimeAsync(200);
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it('shares a running lookup across different topic visits', async () => {
    let finish!: () => void;
    const fetch = jest.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    const subscribe = createMemberBadgeQueue(fetch);
    subscribe('Alice', 42, 'visit-1');
    await jest.advanceTimersByTimeAsync(200);
    subscribe('Alice', 42, 'visit-2');
    finish();
    await jest.advanceTimersByTimeAsync(200);
    subscribe('Alice', 42, 'visit-2');
    await jest.advanceTimersByTimeAsync(200);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('skips offscreen queued users and blank names', async () => {
    const fetch = jest.fn(async () => {});
    const subscribe = createMemberBadgeQueue(fetch);
    subscribe('  ');
    subscribe('Alice', 1)();
    await jest.advanceTimersByTimeAsync(1000);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('limits concurrency and shares lookups already running', async () => {
    const finish: (() => void)[] = [];
    const fetch = jest.fn(() => new Promise<void>((resolve) => finish.push(resolve)));
    const subscribe = createMemberBadgeQueue(fetch);
    subscribe('A');
    subscribe('B');
    subscribe('C');
    await jest.advanceTimersByTimeAsync(1000);
    subscribe('A');
    expect(fetch).toHaveBeenCalledTimes(2);
    finish[0]();
    await jest.advanceTimersByTimeAsync(500);
    expect(fetch).toHaveBeenCalledTimes(3);
    expect(fetch).toHaveBeenLastCalledWith('C', undefined);
    finish[1]();
    finish[2]();
    await jest.advanceTimersByTimeAsync(500);
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it('allows a failed lookup to be retried without the success cooldown', async () => {
    const fetch = jest.fn(async () => {}).mockRejectedValueOnce(new Error('network'));
    const subscribe = createMemberBadgeQueue(fetch);
    subscribe('Alice', 1);
    await jest.advanceTimersByTimeAsync(200);
    subscribe('Alice', 1);
    await jest.advanceTimersByTimeAsync(200);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('pauses after rate limiting rather than hammering the profile API', async () => {
    const fetch = jest.fn(async () => {}).mockRejectedValueOnce({ code: 'RATE_LIMITED' });
    const subscribe = createMemberBadgeQueue(fetch);
    subscribe('A');
    subscribe('B');
    await jest.advanceTimersByTimeAsync(60_000);
    expect(fetch).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(500);
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});
