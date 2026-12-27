import { signatureToMarkdown } from '@/components/rich-content/signature';

jest.mock('@/api', () => ({
  ...jest.requireActual('@/api/parsers'),
  ...jest.requireActual('@/api/config'),
}));

describe('signature formatting', () => {
  it('preserves line breaks, entities and links from server-rendered HTML', () => {
    expect(
      signatureToMarkdown(
        '<p>博客：heming.org<br>\nTG &amp; 微信<br>\n<a href="https://example.com/">链接</a></p>',
      ),
    ).toBe('博客：heming.org\nTG & 微信\n[链接](<https://example.com/>)');
    expect(signatureToMarkdown('<h2><a href="https://www.nodeimage.com/">图床</a></h2>')).toBe(
      '## [图床](<https://www.nodeimage.com/>)',
    );
  });

  it('supports Markdown and detects full URLs without changing links, code or incomplete URLs', () => {
    expect(
      signatureToMarkdown(
        '**加粗** [链接](https://example.com) `https://example.com` https://example.org/path。 https://',
      ),
    ).toBe(
      '**加粗** [链接](https://example.com) `https://example.com` [https://example.org/path](https://example.org/path)。 https://',
    );
    expect(signatureToMarkdown('<p>https://</p>')).toBe('https://');
    expect(signatureToMarkdown('<p>  </p>')).toBe('');
  });
});
