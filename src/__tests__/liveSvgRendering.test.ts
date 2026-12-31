import { buildLiveSvgHtml, getLiveSvgScale } from '@/components/rich-content/liveSvgRendering';

const asset = 'https://agent-api.nodeseek.org/open/server/5a4ba41d2b8c.svg?style=boarding';

describe('live SVG rendering', () => {
  it('uses the tested 3x layout only for iOS boarding asset cards', () => {
    expect(getLiveSvgScale(asset, 'ios')).toBe(3);
    expect(
      getLiveSvgScale('https://agent-api.nodeseek.org/open/server/other.svg?style=boarding', 'ios'),
    ).toBe(3);
    expect(getLiveSvgScale(asset, 'android')).toBe(1);
    expect(getLiveSvgScale(asset.replace('boarding', 'other'), 'ios')).toBe(1);
    expect(getLiveSvgScale(asset.replace('agent-api.nodeseek.org', 'example.com'), 'ios')).toBe(1);
    expect(getLiveSvgScale('not a url', 'ios')).toBe(1);
  });

  it('scales only the surrounding image layout and keeps the original URL', () => {
    const html = buildLiveSvgHtml(asset, 3);
    expect(html).toContain('width:300%;height:300%;transform:scale(0.3333333333)');
    expect(html).toContain(`image.src = ${JSON.stringify(asset)}`);
    expect(html).toContain('image.naturalWidth');
    expect(buildLiveSvgHtml(asset, 1)).toContain('width:100%;height:100%');
    expect(buildLiveSvgHtml('https://example.com/</script>', 3)).not.toContain(
      'https://example.com/</script>',
    );
  });
});
