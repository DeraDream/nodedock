import { memberLevelColors } from '@/theme/memberLevel';

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((index) => {
    const value = parseInt(hex.slice(index, index + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

it.each([false, true])('provides six distinct legible level badges (dark=%s)', (dark) => {
  const badges = [1, 2, 3, 4, 5, 6].map((rank) => memberLevelColors(rank, dark)!);
  expect(new Set(badges.map((badge) => badge.color)).size).toBe(6);
  expect(new Set(badges.map((badge) => badge.backgroundColor)).size).toBe(6);
  for (const badge of badges) {
    const stops = badge.badge.experimental_backgroundImage.match(/#[0-9A-F]{6}/g) ?? [];
    expect(stops).toHaveLength(2);
    for (const stop of stops) {
      expect(1.05 / (luminance(stop) + 0.05)).toBeGreaterThanOrEqual(4.5);
    }
    const text = luminance(badge.color);
    const fill = luminance(badge.backgroundColor);
    expect((Math.max(text, fill) + 0.05) / (Math.min(text, fill) + 0.05)).toBeGreaterThanOrEqual(
      4.5,
    );
  }
});

it('keeps missing and unsupported levels neutral', () => {
  for (const rank of [undefined, 0, -1, 1.5, 7, NaN]) {
    expect(memberLevelColors(rank, false)).toBeNull();
  }
});
