import { shouldHideTabBarForRoute } from '@/utils/tabBarVisibility';

describe('native tab bar visibility', () => {
  it.each([undefined, 'index', 'nodes', 'notifications', 'me', 'search'])(
    'keeps the bar visible at the top-level route %s',
    (segment) => expect(shouldHideTabBarForRoute(segment)).toBe(false),
  );

  it.each(['topic', 'member', 'credit-history'])(
    'actually hides the native tab bar on nested route %s',
    (segment) => expect(shouldHideTabBarForRoute(segment)).toBe(true),
  );
});
