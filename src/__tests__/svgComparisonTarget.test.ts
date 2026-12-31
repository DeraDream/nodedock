import { isSvgComparisonTarget } from '@/utils/svgComparisonTarget';

describe('SVG comparison scope', () => {
  it('matches only the supplied asset and boarding style', () => {
    expect(
      isSvgComparisonTarget(
        'https://agent-api.nodeseek.org/open/server/5a4ba41d2b8c.svg?style=boarding',
      ),
    ).toBe(true);
    expect(
      isSvgComparisonTarget(
        'https://agent-api.nodeseek.org/open/server/5a4ba41d2b8c.svg?style=other',
      ),
    ).toBe(false);
    expect(
      isSvgComparisonTarget(
        'https://agent-api.nodeseek.org/open/server/another.svg?style=boarding',
      ),
    ).toBe(false);
    expect(
      isSvgComparisonTarget('https://other.example/open/server/5a4ba41d2b8c.svg?style=boarding'),
    ).toBe(false);
    expect(
      isSvgComparisonTarget(
        'http://agent-api.nodeseek.org/open/server/5a4ba41d2b8c.svg?style=boarding',
      ),
    ).toBe(false);
  });
});
