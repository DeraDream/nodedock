import { calculateReplyEditorLayout, shouldCollapseReplyEditor } from '@/utils/replyEditorLayout';

const base = {
  screenHeight: 844,
  viewportHeight: 844,
  viewportTop: 0,
  topInset: 0,
  bottomGap: 0,
  safeBottom: 34,
  keyboardHeight: 0,
  progress: 0,
};

describe('reply editor layout', () => {
  it('keeps the compact editor above the bottom safe area', () => {
    expect(calculateReplyEditorLayout(base)).toMatchObject({ height: 128, bottom: 42, left: 12 });
  });

  it('keeps the expanded editor within the available space above the keyboard', () => {
    const result = calculateReplyEditorLayout({ ...base, keyboardHeight: 300, progress: 1 });
    expect(result).toMatchObject({ height: 528, bottom: 300, left: 4, right: 4 });
    expect(result.height + result.bottom).toBeLessThanOrEqual(base.viewportHeight);
  });

  it('only offsets by the keyboard overlap when the parent ends above the screen bottom', () => {
    const result = calculateReplyEditorLayout({
      ...base,
      viewportHeight: 700,
      bottomGap: 70,
      keyboardHeight: 300,
      progress: 1,
    });
    expect(result).toMatchObject({ height: 454, bottom: 230 });
    expect(result.height + result.bottom).toBeLessThanOrEqual(700);
  });

  it('keeps the expanded editor below the native navigation bar', () => {
    const result = calculateReplyEditorLayout({
      ...base,
      topInset: 100,
      keyboardHeight: 300,
      progress: 1,
    });
    expect(result.height).toBe(428);
    expect(base.viewportHeight - result.height - result.bottom).toBeGreaterThanOrEqual(100);
  });

  it('does not double-count a navigation inset already outside the viewport', () => {
    const result = calculateReplyEditorLayout({
      ...base,
      viewportHeight: 744,
      viewportTop: 100,
      topInset: 100,
      keyboardHeight: 300,
      progress: 1,
    });
    expect(result.height).toBe(428);
  });

  it('collapses only after a sufficient downward drag or a fast downward flick', () => {
    expect(shouldCollapseReplyEditor(30, 100, 400)).toBe(false);
    expect(shouldCollapseReplyEditor(150, 100, 400)).toBe(true);
    expect(shouldCollapseReplyEditor(25, 900, 400)).toBe(true);
    expect(shouldCollapseReplyEditor(5, 900, 400)).toBe(false);
    expect(shouldCollapseReplyEditor(-50, -900, 400)).toBe(false);
  });

  it('does not double-count an existing bottom safe area', () => {
    expect(calculateReplyEditorLayout({ ...base, viewportHeight: 810, bottomGap: 34 }).bottom).toBe(
      8,
    );
  });
});
