const TOP_LEVEL_TAB_SEGMENTS = new Set(['index', 'nodes', 'notifications', 'me', 'search']);

/** Whether a child route inside a tab must hide the real native tab bar. */
export function shouldHideTabBarForRoute(subSegment: string | undefined): boolean {
  return Boolean(subSegment && !TOP_LEVEL_TAB_SEGMENTS.has(subSegment));
}
