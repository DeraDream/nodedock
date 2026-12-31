import { QueryClient, QueryObserver, onlineManager } from '@tanstack/react-query';

import { withReadRequestTimeout } from '@/api/readRequestTimeout';

describe('read request timeout', () => {
  afterEach(() => {
    onlineManager.setOnline(true);
    jest.useRealTimers();
  });

  it('rejects and aborts a request that never settles', async () => {
    jest.useFakeTimers();
    let signal: AbortSignal | undefined;
    const request = withReadRequestTimeout(
      (s) => {
        signal = s;
        return new Promise<never>(() => {});
      },
      undefined,
      1000,
    );
    const result = expect(request).rejects.toMatchObject({ code: 'NETWORK_ERROR' });
    await Promise.resolve();
    jest.advanceTimersByTime(1000);
    await result;
    expect(signal?.aborted).toBe(true);
  });

  it('propagates cancellation without reporting a timeout', async () => {
    const controller = new AbortController();
    const request = withReadRequestTimeout(() => new Promise<never>(() => {}), controller.signal);
    const result = expect(request).rejects.toMatchObject({ name: 'AbortError' });
    controller.abort();
    await result;
  });

  it('runs read queries while offline so they can fail instead of remaining paused', async () => {
    onlineManager.setOnline(false);
    const client = new QueryClient();
    const observer = new QueryObserver(client, {
      queryKey: ['offline-read-test'],
      queryFn: () =>
        withReadRequestTimeout(async () => {
          throw new Error('offline');
        }),
      networkMode: 'always',
      retry: false,
    });
    const result = await new Promise<ReturnType<typeof observer.getCurrentResult>>((resolve) => {
      const unsubscribe = observer.subscribe((value) => {
        if (value.isError) {
          unsubscribe();
          resolve(value);
        }
      });
    });
    expect(result.error).toEqual(new Error('offline'));
    client.clear();
  });
});
