import {
  emitSearchTabRetap,
  logSearchRestorationStatus,
  restoreNativeSearch,
  shouldRestoreSearchOnReturn,
  subscribeSearchTabRetap,
} from '@/utils/searchTabRetapBus';
import { activateCurrentSearch } from '../../modules/tab-bar-scroll-sync';
import { logger } from '@/utils/logger';

jest.mock('../../modules/tab-bar-scroll-sync', () => ({
  activateCurrentSearch: jest.fn(),
  readSearchRestorationStatus: jest.fn(async () => 'active=true position=top'),
  readSearchRestorationDetails: jest.fn(async () => 'auto=true scrollY=0'),
}));
jest.mock('@/utils/logger', () => ({ logger: { info: jest.fn() } }));

describe('native search restoration', () => {
  it('records native state without including a query', async () => {
    await logSearchRestorationStatus('retap-after');
    expect(logger.info).toHaveBeenCalledWith(
      'Search restoration:',
      'retap-after',
      'active=true position=top',
    );
    expect(logger.info).toHaveBeenCalledWith(
      'Search details:',
      'retap-after',
      'auto=true scrollY=0',
    );
  });

  it('only restores an existing submitted search after leaving and returning', () => {
    expect(shouldRestoreSearchOnReturn(false, true, 'solid 15')).toBe(false);
    expect(shouldRestoreSearchOnReturn(true, false, 'solid 15')).toBe(false);
    expect(shouldRestoreSearchOnReturn(true, true, '  ')).toBe(false);
    expect(shouldRestoreSearchOnReturn(true, true, 'solid 15')).toBe(true);
  });

  it('distinguishes silent return from a user re-tapping the search button', () => {
    const callback = jest.fn(() => restoreNativeSearch(true));
    const unsubscribe = subscribeSearchTabRetap(callback);
    restoreNativeSearch();
    emitSearchTabRetap();
    expect(activateCurrentSearch).toHaveBeenNthCalledWith(1, { focus: false });
    expect(activateCurrentSearch).toHaveBeenNthCalledWith(2, { focus: true });
    unsubscribe();
    emitSearchTabRetap();
    expect(callback).toHaveBeenCalledTimes(1);
  });
});
