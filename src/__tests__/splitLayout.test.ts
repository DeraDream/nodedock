import {
  getSplitLeftPaneWidth,
  HOME_SPLIT_PANE_WIDTH,
  NODES_SPLIT_PANE_WIDTH,
} from '@/utils/splitLayout';

describe('getSplitLeftPaneWidth', () => {
  it('首页：宽度 × 0.42，限制在 300–420', () => {
    expect(getSplitLeftPaneWidth(560, HOME_SPLIT_PANE_WIDTH)).toBe(300);
    expect(getSplitLeftPaneWidth(800, HOME_SPLIT_PANE_WIDTH)).toBe(336);
    expect(getSplitLeftPaneWidth(1200, HOME_SPLIT_PANE_WIDTH)).toBe(420);
  });

  it('节点页：宽度 × 0.36，限制在 270–360', () => {
    expect(getSplitLeftPaneWidth(560, NODES_SPLIT_PANE_WIDTH)).toBe(270);
    expect(getSplitLeftPaneWidth(800, NODES_SPLIT_PANE_WIDTH)).toBe(288);
    expect(getSplitLeftPaneWidth(1200, NODES_SPLIT_PANE_WIDTH)).toBe(360);
  });
});
