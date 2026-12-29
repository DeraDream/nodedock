export interface ReplyEditorLayoutInput {
  screenHeight: number;
  viewportHeight: number;
  bottomGap: number;
  safeBottom: number;
  keyboardHeight: number;
  progress: number;
}

/** Geometry in the editor parent's coordinate space; safe to call from a Reanimated worklet. */
export function calculateReplyEditorLayout(input: ReplyEditorLayoutInput) {
  'worklet';
  const keyboardOverlap = Math.max(0, input.keyboardHeight - input.bottomGap);
  const bottom =
    input.keyboardHeight > 0 ? keyboardOverlap : Math.max(0, input.safeBottom - input.bottomGap);
  const available = Math.max(0, input.viewportHeight - bottom - 16);
  const expandedHeight = Math.min(input.screenHeight * 0.8, available);
  const compactHeight = Math.min(128, available);
  const progress = Math.min(1, Math.max(0, input.progress));
  return {
    bottom: bottom + 8,
    height: compactHeight + (expandedHeight - compactHeight) * progress,
    left: 12 - 8 * progress,
    right: 12 - 8 * progress,
    borderRadius: 22 - 6 * progress,
  };
}
