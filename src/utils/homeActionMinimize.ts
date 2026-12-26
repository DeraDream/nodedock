export const HOME_ACTION_DIAMETER = 62;
export const HOME_ACTION_COMPACT_DIAMETER = 48;

export function homeActionDiameter(measured: number, fallbackCompact: boolean): number {
  if (measured >= 44 && measured <= 52) return HOME_ACTION_COMPACT_DIAMETER;
  if (measured >= 58 && measured <= 66) return HOME_ACTION_DIAMETER;
  return fallbackCompact ? HOME_ACTION_COMPACT_DIAMETER : HOME_ACTION_DIAMETER;
}
const DIRECTION_THRESHOLD = 12;

export interface HomeActionMinimizeState {
  anchor: number;
  minimized: boolean;
}

/** Approximate NativeTabs' scroll-down minimization with directional hysteresis. */
export function updateHomeActionMinimize(
  state: HomeActionMinimizeState,
  scrollY: number,
): HomeActionMinimizeState {
  'worklet';
  const y = Math.max(0, scrollY);
  if (y <= DIRECTION_THRESHOLD) return { anchor: y, minimized: false };
  if (state.minimized) {
    if (state.anchor - y >= DIRECTION_THRESHOLD) return { anchor: y, minimized: false };
    return { anchor: Math.max(state.anchor, y), minimized: true };
  }
  if (y - state.anchor >= DIRECTION_THRESHOLD) return { anchor: y, minimized: true };
  return { anchor: Math.min(state.anchor, y), minimized: false };
}
