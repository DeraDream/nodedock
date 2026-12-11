/**
 * 开发环境日志工具：仅在 `__DEV__` 下输出，生产环境静默。
 */
export const logger = {
  debug(...args: unknown[]): void {
    if (__DEV__) {
      console.debug(...args);
    }
  },
  info(...args: unknown[]): void {
    if (__DEV__) {
      console.info(...args);
    }
  },
  warn(...args: unknown[]): void {
    if (__DEV__) {
      console.warn(...args);
    }
  },
  error(...args: unknown[]): void {
    if (__DEV__) {
      console.error(...args);
    }
  },
} as const;
