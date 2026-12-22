export interface ResolveIosHeaderInsetParams {
  /** UIKit `UINavigationBar` 实测底部坐标（`HeaderHeightContext`：`frame.origin.y + frame.size.height`） */
  measuredHeaderHeight?: number | null;
  /** 顶部安全区高度 `insets.top`（iPhone 12 Pro Max 刘海屏 47pt / 放大模式 44pt；iPhone 15 Pro 灵动岛 59pt） */
  safeTopInset: number;
  /** 当前环境是否启用 iOS 26 Liquid Glass 悬浮胶囊导航栏 */
  hasLiquidGlass: boolean;
}

const CLASSIC_IOS_NAV_BAR_HEIGHT = 44;
/**
 * iOS 26 Liquid Glass 下，带刘海（`insets.top = 44~50pt`）与灵动岛（`insets.top = 59~62pt`）机型的
 * 悬浮返回胶囊 + 右侧 `Stack.Toolbar` 胶囊底缘均落在约 `102~105pt`。
 * 若沿用经典 `insets.top + 44`（如 iPhone 12 Pro Max 为 `47 + 44 = 91pt`），吸顶标签栏会钻入顶栏下方约 `11~14pt`。
 */
const LIQUID_GLASS_NOTCH_MIN_TOTAL = 104;
const LIQUID_GLASS_COMPACT_BAR_HEIGHT = 54;

export function resolveIosHeaderInset({
  measuredHeaderHeight,
  safeTopInset,
  hasLiquidGlass,
}: ResolveIosHeaderInsetParams): number {
  const top = Number.isFinite(safeTopInset) ? Math.max(0, safeTopInset) : 0;
  const liquidGlassFloor =
    top >= 44
      ? Math.max(top + CLASSIC_IOS_NAV_BAR_HEIGHT, LIQUID_GLASS_NOTCH_MIN_TOTAL)
      : top + LIQUID_GLASS_COMPACT_BAR_HEIGHT;
  const fallbackTotal = hasLiquidGlass ? liquidGlassFloor : top + CLASSIC_IOS_NAV_BAR_HEIGHT;
  const measured =
    typeof measuredHeaderHeight === 'number' &&
    Number.isFinite(measuredHeaderHeight) &&
    measuredHeaderHeight > 0
      ? Math.ceil(measuredHeaderHeight)
      : 0;
  return Math.max(measured, fallbackTotal);
}
