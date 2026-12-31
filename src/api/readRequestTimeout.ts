import { NodeSeekApiError } from '@/api/client';

/** Bound the entire read operation, including WebView fallbacks and internal retries. */
export function withReadRequestTimeout<T>(
  run: (signal: AbortSignal) => Promise<T>,
  parentSignal?: AbortSignal,
  timeoutMs = 12_000,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const controller = new AbortController();
    let settled = false;
    const finish = (callback: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      parentSignal?.removeEventListener('abort', onAbort);
      callback();
    };
    const onAbort = () => {
      controller.abort();
      finish(() => {
        const error = new Error('The operation was aborted.');
        error.name = 'AbortError';
        reject(error);
      });
    };
    const timer = setTimeout(() => {
      controller.abort();
      finish(() => reject(new NodeSeekApiError('请求超时，请检查网络后重试', 0, 'NETWORK_ERROR')));
    }, timeoutMs);
    if (parentSignal?.aborted) {
      onAbort();
      return;
    }
    parentSignal?.addEventListener('abort', onAbort, { once: true });
    Promise.resolve()
      .then(() => run(controller.signal))
      .then(
        (value) => finish(() => resolve(value)),
        (error) => finish(() => reject(error)),
      );
  });
}
