export const HOME_ACTION_MINIMIZED_SCALE = 0.78;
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
