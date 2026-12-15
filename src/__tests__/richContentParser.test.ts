import { cleanNodeSeekMarkdown } from '@/api/parsers';
import { parseNodeSeekContainerBlocks } from '@/components/rich-content/containerBlocks';
import {
  extractMarkdownImageUris,
  isImageUrl,
  prepareMarkdownSource,
  reconcileRichContentSource,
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

describe('parseNodeSeekContainerBlocks (NodeQuality tabs & details)', () => {
  it('解析 post-1131006-1 风格的双组 :::: tabs + ::: tab-item 结构，保留组间文字与链接', () => {
    const raw = [
      'CN2:',
      '',
      ':::: tabs',
      '::: tab-item 💻基本信息',
      '![💻基本信息](https://Report.Check.Place/hardware/HDBHBUSBD.svg)',
      ':::',
      '::: tab-item 🎬IP质量',
      '![🎬IP质量](https://Report.Check.Place/ip/ABC123.svg)',
      ':::',
      '::: tab-item 🌐网络质量',
      '![🌐网络质量](https://Report.Check.Place/net/DEF456.svg)',
      ':::',
      '::: tab-item 📍回程',
      '![📍回程](https://Report.Check.Place/route/GHI789.svg)',
      ':::',
      '::::',
      '',
      '[NodeQuality链接](https://nodequality.com/r/abc)',
      '',
      'ISP:',
      '',
      ':::: tabs',
      '::: tab-item 💻基本信息',
      '![💻基本信息](https://Report.Check.Place/hardware/ISP001.svg)',
      ':::',
      '::: tab-item 🎬IP质量',
      '![🎬IP质量](https://Report.Check.Place/ip/ISP002.svg)',
      ':::',
      '::::',
    ].join('\n');

    const cleaned = cleanNodeSeekMarkdown(raw);
    const reconciled = reconcileRichContentSource(cleaned);
    const blocks = parseNodeSeekContainerBlocks(reconciled);

    expect(blocks.map((b) => b.type)).toEqual(['markdown', 'tabs', 'markdown', 'tabs']);
    expect(blocks[0]).toMatchObject({ type: 'markdown', content: 'CN2:' });
    if (blocks[1]?.type === 'tabs') {
      expect(blocks[1].items.map((it) => it.title)).toEqual([
        '💻基本信息',
        '🎬IP质量',
        '🌐网络质量',
        '📍回程',
      ]);
      expect(blocks[1].items[0].content).toContain('HDBHBUSBD.svg');
      expect(blocks[1].items[3].content).toContain('GHI789.svg');
    }
    expect(blocks[2]).toMatchObject({
      type: 'markdown',
    });
    if (blocks[2]?.type === 'markdown') {
      expect(blocks[2].content).toContain('[NodeQuality链接](https://nodequality.com/r/abc)');
      expect(blocks[2].content).toContain('ISP:');
    }
    if (blocks[3]?.type === 'tabs') {
      expect(blocks[3].items.map((it) => it.title)).toEqual(['💻基本信息', '🎬IP质量']);
    }
  });

  it('解析 :::details 折叠块且不误拆代码围栏内的冒号', () => {
    const fence = '\u0060\u0060\u0060';
    const raw = [
      '前言',
      `${fence}markdown`,
      ':::: tabs',
      '::: tab-item 代码示例里的假标签',
      ':::',
      '::::',
      fence,
      ':::details 展开查看完整跑分日志',
      'Geekbench 6 单核 660 / 多核 1273',
      ':::',
    ].join('\n');

    const blocks = parseNodeSeekContainerBlocks(raw);
    expect(blocks.map((b) => b.type)).toEqual(['markdown', 'details']);
    if (blocks[0]?.type === 'markdown') {
      expect(blocks[0].content).toContain('代码示例里的假标签');
    }
    if (blocks[1]?.type === 'details') {
      expect(blocks[1].title).toBe('展开查看完整跑分日志');
      expect(blocks[1].content).toContain('Geekbench 6');
    }
  });
});
