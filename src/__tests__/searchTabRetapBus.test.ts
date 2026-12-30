import {
  emitSearchTabRetap,
  restoreNativeSearch,
  shouldRestoreSearchOnReturn,
  subscribeSearchTabRetap,
} from '@/utils/searchTabRetapBus';
import { activateCurrentSearch } from '../../modules/tab-bar-scroll-sync';

jest.mock('../../modules/tab-bar-scroll-sync', () => ({ activateCurrentSearch: jest.fn() }));

describe('native search restoration', () => {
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
