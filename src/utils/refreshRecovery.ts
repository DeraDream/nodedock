export const REFRESH_OVERSCROLL_TOLERANCE = 12;

/** Only correct a stranded iOS top bounce; never move a list the user is interacting with. */
export function shouldRecoverRefreshOverscroll(options: {
  platform: string;
  isFocused: boolean;
  isDragging: boolean;
  offset: number;
}): boolean {
  return (
    options.platform === 'ios' &&
    options.isFocused &&
    !options.isDragging &&
    Number.isFinite(options.offset) &&
    options.offset < -REFRESH_OVERSCROLL_TOLERANCE
  );
}

/** Stop waiting for the UI without cancelling a potentially shared query. */
export async function waitForRefresh<T>(
  work: Promise<T>,
  timeoutMs: number,
): Promise<{ timedOut: false; value: T } | { timedOut: true }> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      work.then((value) => ({ timedOut: false as const, value })),
      new Promise<{ timedOut: true }>((resolve) => {
        timer = setTimeout(() => resolve({ timedOut: true }), timeoutMs);
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}
