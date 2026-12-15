import {
  extractMarkdownImageUris,
  isImageUrl,
  prepareMarkdownSource,
} from '@/components/rich-content/parser';

// '@/api' 的入口会连带加载 Provider、通知等原生模块；这里只需要真实的解析函数和常量。
jest.mock('@/api', () => ({
  ...jest.requireActual('@/api/parsers'),
  ...jest.requireActual('@/api/config'),
}));

const HOST = 'https://www.nodeseek.com';

describe('isImageUrl', () => {
  it.each([
    'https://example.com/a.png',
    'https://example.com/a.JPG?x=1',
    'https://img.example.com/photo/image',
    'https://cdn.example.com/x?format=webp',
  ])('识别图片地址：%s', (url) => {
    expect(isImageUrl(url)).toBe(true);
  });

  it.each(['https://example.com/post-1-1', 'https://example.com/a.pngx', 'https://example.com/'])(
    '非图片地址：%s',
    (url) => {
      expect(isImageUrl(url)).toBe(false);
    },
  );
});

describe('prepareMarkdownSource', () => {
  it('空内容返回空字符串', () => {
    expect(prepareMarkdownSource('', '')).toBe('');
    expect(prepareMarkdownSource(null, null)).toBe('');
  });

  it('把裸图片链接提升为独立的 Markdown 图片', () => {
    const out = prepareMarkdownSource('看图 https://example.com/a.png 好看');
    expect(out).toContain('![](https://example.com/a.png)');
  });

  it('普通裸链接转成 <autolink>，不当作图片', () => {
    const out = prepareMarkdownSource('官网https://example.com/page，欢迎');
    expect(out).toContain('<https://example.com/page>');
    expect(out).not.toContain('![](https://example.com/page)');
  });

  it('代码块里的链接与表情代码保持原样', () => {
    const fence = '\u0060\u0060\u0060';
    const md = `${fence}\nhttps://example.com/a.png :ac01:\n${fence}`;
    const out = prepareMarkdownSource(md);
    expect(out).toContain('https://example.com/a.png :ac01:');
    expect(out).not.toContain('![](https://example.com/a.png)');
  });

  it('表情代码替换为表情图片', () => {
    const out = prepareMarkdownSource('哈哈 :ac01:');
    expect(out).toContain(`![ac01](${HOST}/static/image/sticker/ac/01.png)`);
  });

  it('只有 HTML 时转换为 Markdown 并保留图片', () => {
    const out = prepareMarkdownSource(
      '',
      '<p>正文</p><p><img src="https://example.com/b.jpg" alt="b"></p>',
    );
    expect(out).toContain('正文');
    expect(out).toContain('https://example.com/b.jpg');
  });

  it('Markdown 里缺失的渲染图片会补到末尾', () => {
    const out = prepareMarkdownSource(
      '只有文字',
      '<p>只有文字<img src="https://example.com/c.png"></p>',
    );
    expect(out).toContain('https://example.com/c.png');
  });

  it('站内 /categories/ 节点路径转成完整链接，URL 中的路径不重复处理', () => {
    const out = prepareMarkdownSource('去 /categories/tech 看看');
    expect(out).toContain(`[/categories/tech](${HOST}/categories/tech)`);
    expect(prepareMarkdownSource('a/categories/tech')).toBe('a/categories/tech');
  });

  it('结果可重复计算且稳定（命中缓存）', () => {
    const md = '图 https://example.com/d.png';
    expect(prepareMarkdownSource(md)).toBe(prepareMarkdownSource(md));
  });
});

describe('extractMarkdownImageUris', () => {
  it('按顺序去重提取图片，跳过表情与代码', () => {
    const fence = '\u0060\u0060\u0060';
    const md = [
      '![](https://example.com/1.png)',
      '![](https://example.com/2.png)',
      '![](https://example.com/1.png)',
      `![ac01](${HOST}/static/image/sticker/ac/01.png)`,
      `${fence}\n![](https://example.com/code.png)\n${fence}`,
    ].join('\n\n');
    expect(extractMarkdownImageUris(md)).toEqual([
      'https://example.com/1.png',
      'https://example.com/2.png',
    ]);
  });

  it('空输入返回空数组', () => {
    expect(extractMarkdownImageUris('')).toEqual([]);
  });
});
