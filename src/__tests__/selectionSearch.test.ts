import { router } from 'expo-router';

import { searchSelectedText } from '@/utils/selectionSearch';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));

describe('searchSelectedText', () => {
  beforeEach(() => jest.clearAllMocks());

  it('opens a separate search screen with the selected text', () => {
    searchSelectedText('  VPS\n Ryzen  ');
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/selection-search',
      params: { q: 'VPS Ryzen' },
    });
  });

  it('ignores empty selections and limits long queries', () => {
    searchSelectedText('  \n ');
    expect(router.push).not.toHaveBeenCalled();
    searchSelectedText('字'.repeat(120));
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/selection-search',
      params: { q: '字'.repeat(100) },
    });
  });
});
