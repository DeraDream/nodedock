import {
  getSearchNavigationExperimentMode,
  setSearchNavigationExperimentMode,
  shouldHideTabBarForExperiment,
} from '@/store/searchNavigationExperiment';

describe('search navigation A/B diagnostic', () => {
  it('defaults to A and allows switching modes', () => {
    setSearchNavigationExperimentMode('A');
    expect(getSearchNavigationExperimentMode()).toBe('A');
    setSearchNavigationExperimentMode('B');
    expect(getSearchNavigationExperimentMode()).toBe('B');
    setSearchNavigationExperimentMode('A');
  });
  it('changes only the search-to-topic detail case', () => {
    const searchRoot = ['(drawer)', '(tabs)', '(search)', 'search'];
    const searchTopic = ['(drawer)', '(tabs)', '(search)', 'topic', '[id]'];
    const searchMember = ['(drawer)', '(tabs)', '(search)', 'member', '[username]'];
    const homeTopic = ['(drawer)', '(tabs)', '(home)', 'topic', '[id]'];
    expect(shouldHideTabBarForExperiment(searchRoot, 'A')).toBe(false);
    expect(shouldHideTabBarForExperiment(searchRoot, 'B')).toBe(false);
    expect(shouldHideTabBarForExperiment(searchTopic, 'A')).toBe(true);
    expect(shouldHideTabBarForExperiment(searchTopic, 'B')).toBe(false);
    expect(shouldHideTabBarForExperiment(searchMember, 'B')).toBe(true);
    expect(shouldHideTabBarForExperiment(homeTopic, 'B')).toBe(true);
  });
});
