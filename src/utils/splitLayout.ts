/** 双栏左栏宽度规则：窗口宽度 × ratio，限制在 [min, max] 之间。 */
export interface SplitPaneWidthRule {
  min: number;
  max: number;
  ratio: number;
}

/** 首页双栏（帖子列表较宽）。 */
export const HOME_SPLIT_PANE_WIDTH: SplitPaneWidthRule = { min: 300, max: 420, ratio: 0.42 };
/** 搜索、通知、历史等列表页双栏：和首页一致。 */
export const LIST_SPLIT_PANE_WIDTH: SplitPaneWidthRule = HOME_SPLIT_PANE_WIDTH;
/** 节点页双栏（节点列表较窄）。 */
export const NODES_SPLIT_PANE_WIDTH: SplitPaneWidthRule = { min: 270, max: 360, ratio: 0.36 };

export function getSplitLeftPaneWidth(windowWidth: number, rule: SplitPaneWidthRule): number {
  return Math.min(rule.max, Math.max(rule.min, Math.round(windowWidth * rule.ratio)));
}
