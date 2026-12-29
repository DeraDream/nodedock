export interface ReplyEditorLayoutInput {
  screenHeight: number;
  viewportHeight: number;
  viewportTop: number;
  topInset: number;
  bottomGap: number;
  safeBottom: number;
  keyboardHeight: number;
  progress: number;
}

export function shouldCollapseReplyEditor(distance: number, velocity: number, travel: number) {
  'worklet';
  return distance > Math.max(60, travel * 0.35) || (distance > 20 && velocity > 800);
}

/** Geometry in the editor parent's coordinate space; safe to call from a Reanimated worklet. */
export function calculateReplyEditorLayout(input: ReplyEditorLayoutInput) {
  'worklet';
  const keyboardOverlap = Math.max(0, input.keyboardHeight - input.bottomGap);
  const bottom =
    input.keyboardHeight > 0 ? keyboardOverlap : Math.max(0, input.safeBottom - input.bottomGap);
  const topReserve = Math.max(0, input.topInset - input.viewportTop);
  const available = Math.max(0, input.viewportHeight - bottom - topReserve - 16);
  const expandedHeight = Math.min(input.screenHeight * 0.8, available);
  const compactHeight = Math.min(128, available);
  const progress = Math.min(1, Math.max(0, input.progress));
  return {
    bottom: bottom + (keyboardOverlap > 0 ? 0 : 8),
    height: compactHeight + (expandedHeight - compactHeight) * progress,
    left: 12 - 8 * progress,
    right: 12 - 8 * progress,
    borderRadius: 22 + 4 * progress,
  };
}
