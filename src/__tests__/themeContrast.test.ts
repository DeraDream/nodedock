import { darkColors, lightColors } from '@/theme/tokens';

function luminance(color: string): number {
  const rgb = color
    .slice(1)
    .match(/../g)!
    .map((part) => parseInt(part, 16) / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
}

test.each([lightColors, darkColors])(
  'secondary text remains legible on theme surfaces',
  (theme) => {
    for (const background of [theme.card, theme.canvas, theme.surface2]) {
      for (const text of [theme.textSecondary, theme.textTertiary]) {
        const a = luminance(background);
        const b = luminance(text);
        expect((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)).toBeGreaterThanOrEqual(4.5);
      }
    }
  },
);
