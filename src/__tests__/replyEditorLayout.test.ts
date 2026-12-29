import { calculateReplyEditorLayout } from '@/utils/replyEditorLayout';

const base = {
  screenHeight: 844,
  viewportHeight: 844,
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
    expect(result).toMatchObject({ height: 528, bottom: 308, left: 4, right: 4 });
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
    expect(result).toMatchObject({ height: 454, bottom: 238 });
    expect(result.height + result.bottom).toBeLessThanOrEqual(700);
  });

  it('does not double-count an existing bottom safe area', () => {
    expect(calculateReplyEditorLayout({ ...base, viewportHeight: 810, bottomGap: 34 }).bottom).toBe(
      8,
    );
  });
});
