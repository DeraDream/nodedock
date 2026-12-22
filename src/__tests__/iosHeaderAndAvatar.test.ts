import { resolveIosHeaderInset } from '@/utils/iosHeaderInset';
import {
  isNodeSeekDomainUrl,
  isPotentialSvgAvatarUrl,
  isSvgImageUrl,
  normalizeSvgMarkup,
} from '@/utils/nodeseekImage';

describe('resolveIosHeaderInset (Notch & Dynamic Island iOS 18–26 nav bar clearance)', () => {
  it('clears the iOS 26 Liquid Glass nav bar on iPhone 12 Pro Max (safeTopInset = 47pt)', () => {
    // Previously hardcoded 47 + 44 = 91pt tucked tabs ~13pt under the floating Liquid Glass bar
    expect(
      resolveIosHeaderInset({
        measuredHeaderHeight: undefined,
        safeTopInset: 47,
        hasLiquidGlass: true,
      }),
    ).toBe(104);

    // Display Zoom on notch iPhones (safeTopInset = 44pt) also stays >= 104pt
    expect(
      resolveIosHeaderInset({
        measuredHeaderHeight: 91,
        safeTopInset: 44,
        hasLiquidGlass: true,
      }),
    ).toBe(104);
  });

  it('honors UIKit measuredHeaderHeight when taller than the fallback floor', () => {
    expect(
      resolveIosHeaderInset({
        measuredHeaderHeight: 106.4,
        safeTopInset: 47,
        hasLiquidGlass: true,
      }),
    ).toBe(107);
  });

  it('preserves iPhone 15 Pro / 16 Pro Dynamic Island top clearance without adding an extra gap', () => {
    expect(
      resolveIosHeaderInset({
        measuredHeaderHeight: 103,
        safeTopInset: 59,
        hasLiquidGlass: true,
      }),
    ).toBe(104);

    expect(
      resolveIosHeaderInset({
        measuredHeaderHeight: undefined,
        safeTopInset: 62,
        hasLiquidGlass: true,
      }),
    ).toBe(106);
  });

  it('uses classic 44pt UINavigationBar height on iOS 18 and non-notch devices appropriately', () => {
    expect(
      resolveIosHeaderInset({
        measuredHeaderHeight: undefined,
        safeTopInset: 47,
        hasLiquidGlass: false,
      }),
    ).toBe(91);

    expect(
      resolveIosHeaderInset({
        measuredHeaderHeight: undefined,
        safeTopInset: 20,
        hasLiquidGlass: true,
      }),
    ).toBe(74);
  });
});

describe('NodeSeek preset SVG avatar URL detection', () => {
  it('detects NodeSeek /avatar/{uid}.png endpoints (which may return SVG) and explicit .svg URLs', () => {
    expect(isNodeSeekDomainUrl('https://www.nodeseek.com/avatar/10539.png')).toBe(true);
    expect(isPotentialSvgAvatarUrl('https://www.nodeseek.com/avatar/10539.png')).toBe(true);
    expect(isPotentialSvgAvatarUrl('https://www.nodeseek.com/avatar/10539.png?v=1734')).toBe(true);
    expect(isPotentialSvgAvatarUrl('https://cdn.example.com/badge.svg?x=1')).toBe(true);
    expect(isSvgImageUrl('https://cdn.example.com/badge.svg?x=1')).toBe(true);
  });

  it('skips non-avatar NodeSeek bitmaps, already-rasterized local file URIs, and data URIs', () => {
    expect(isPotentialSvgAvatarUrl('https://www.nodeseek.com/static/image/sticker/ac01.png')).toBe(
      false,
    );
    expect(isPotentialSvgAvatarUrl('https://cdn.nodeimage.com/i/abc123.webp')).toBe(false);
    expect(isPotentialSvgAvatarUrl('file:///var/mobile/Caches/avatar-123.png')).toBe(false);
    expect(isPotentialSvgAvatarUrl('data:image/png;base64,iVBORw0KGgo=')).toBe(false);
    expect(isPotentialSvgAvatarUrl(null)).toBe(false);
  });

  it('adds explicit width/height from viewBox when normalizing raw SVG markup fallback', () => {
    const raw =
      '<svg viewBox="0 0 80 80" fill="none"><mask id="m"><rect width="80" height="80" rx="160" fill="#FFF"/></mask></svg>';
    const normalized = normalizeSvgMarkup(raw);
    expect(normalized).toContain('width="80"');
    expect(normalized).toContain('height="80"');
  });
});
