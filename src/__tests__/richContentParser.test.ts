import { cleanNodeSeekMarkdown } from '@/api/parsers';
import { parseNodeSeekContainerBlocks } from '@/components/rich-content/containerBlocks';
import {
  extractMarkdownImageUris,
  htmlToMarkdown,
  isImageUrl,
  prepareMarkdownSource,
  reconcileRichContentSource,
  splitStandaloneLinkedImages,
} from '@/components/rich-content/parser';
import { getAnsiTerminalSource, isAnsiTerminalImageUrl } from '@/utils/ansiTerminal';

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

describe('standalone linked images', () => {
  it('extracts the SVG image and destination after markdown preprocessing', () => {
    const input =
      '[![IP 信息卡片](https://card.net.coffee/v1/card.svg?sticker=rainbow&w=480)](https://ip.net.coffee/ip/ "查看 IP")';
    expect(splitStandaloneLinkedImages(prepareMarkdownSource(input))).toEqual([
      {
        type: 'linkedImage',
        uri: 'https://card.net.coffee/v1/card.svg?sticker=rainbow&w=480',
        alt: 'IP 信息卡片',
        href: 'https://ip.net.coffee/ip/',
      },
    ]);
  });

  it('preserves fenced and indented code, regular links and surrounding content', () => {
    const image = '[![alt](https://example.com/a.svg)](https://example.com/page)';
    const input = `前文\n\n${image}\n\n后文\n\n\`\`\`md\n${image}\n\`\`\`\n    ${image}\n[ordinary](https://example.com)`;
    const segments = splitStandaloneLinkedImages(input);
    expect(segments.filter((segment) => segment.type === 'linkedImage')).toEqual([
      {
        type: 'linkedImage',
        uri: 'https://example.com/a.svg',
        alt: 'alt',
        href: 'https://example.com/page',
      },
    ]);
    expect(segments[0]).toEqual({ type: 'markdown', content: '前文\n' });
    expect(segments[2]).toEqual({
      type: 'markdown',
      content: `\n后文\n\n\`\`\`md\n${image}\n\`\`\`\n    ${image}\n[ordinary](https://example.com)`,
    });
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

  it('解析 ::: info / tip / warning / danger 提示框、::: spoiler 剧透块与 ::: center', () => {
    const raw = [
      '::: warning 交易安全提示',
      '请优先走中介担保交易',
      ':::',
      '',
      '::: spoiler 点击查看抽奖口令',
      'NodeDock-2026',
      ':::',
      '',
      '::: center',
      '居中文本保留内容且不残留冒号',
      ':::',
    ].join('\n');

    const blocks = parseNodeSeekContainerBlocks(raw);
    expect(blocks.map((b) => b.type)).toEqual(['callout', 'spoiler', 'markdown']);
    if (blocks[0]?.type === 'callout') {
      expect(blocks[0].variant).toBe('warning');
      expect(blocks[0].title).toBe('交易安全提示');
      expect(blocks[0].content).toContain('中介担保交易');
    }
    if (blocks[1]?.type === 'spoiler') {
      expect(blocks[1].title).toBe('点击查看抽奖口令');
      expect(blocks[1].content).toBe('NodeDock-2026');
    }
    if (blocks[2]?.type === 'markdown') {
      expect(blocks[2].content).toBe('居中文本保留内容且不残留冒号');
    }
  });

  it('还原 HTML .nsk-magic-tabs（含 data-ansicode 控制字符恢复）、多层嵌套引用、表格、懒加载图片与 iframe', () => {
    const html = [
      '<div class="nsk-magic-tabs">',
      '<div class="nsk-magic-tab-title">网络测试</div>',
      '<div class="nsk-magic-tab-body"><pre><code class="language-ansi"><span data-ansicode="27"></span>[1;32m✓<span data-ansicode="27"></span>[0m CN2 GIA</code></pre></div>',
      '<div class="nsk-magic-tab-title">在线终端</div>',
      '<div class="nsk-magic-tab-body"><div class="xterm-rows">raw</div></div>',
      '</div>',
      '<blockquote><p>#1 一层引用</p><blockquote><p>二层嵌套引用</p></blockquote></blockquote>',
      '<table><tr><th>项目</th><th>参数</th></tr><tr><td>线路</td><td>三网直连<br>低延迟</td></tr></table>',
      '<p><img data-src="//cdn.nodeimage.com/lazy.webp" alt="懒加载图"></p>',
      '<iframe src="https://player.bilibili.com/player.html?bvid=BV1xx"></iframe>',
    ].join('');

    const reconciled = reconcileRichContentSource('', html);
    const blocks = parseNodeSeekContainerBlocks(reconciled);

    expect(blocks[0]?.type).toBe('tabs');
    if (blocks[0]?.type === 'tabs') {
      expect(blocks[0].items[0].title).toBe('网络测试');
      expect(blocks[0].items[0].content).toContain('\u001b[1;32m✓\u001b[0m CN2 GIA');
      const preparedTab = prepareMarkdownSource(blocks[0].items[0].content);
      const tabUris = extractMarkdownImageUris(preparedTab);
      expect(tabUris).toHaveLength(1);
      expect(isAnsiTerminalImageUrl(tabUris[0])).toBe(true);
      expect(getAnsiTerminalSource(tabUris[0])).toContain('\u001b[1;32m✓\u001b[0m CN2 GIA');
      expect(blocks[0].items[1].content).toContain('暂不支持直接显示');
    }

    const restMd = htmlToMarkdown(html);
    expect(restMd).toContain('>> 二层嵌套引用');
    expect(restMd).toContain('| 线路 | 三网直连 / 低延迟 |');
    expect(restMd).toContain('https://cdn.nodeimage.com/lazy.webp');
    expect(restMd).toContain('player.bilibili.com');
  });

  it('完整保留 ```ansi 彩色转义与退格序列，并转换为离线 xterm 彩色终端报告图片块', () => {
    const fence = '\u0060\u0060\u0060';
    const raw = [
      `${fence}ansi`,
      '\u001b[1;36m硬件质量体检报告：\u001b[32m154.17.*.*\u001b[0m\u0008',
      '报告链接: https://Report.Check.Place/hardware/JP50GDSNK.svg',
      fence,
      '',
      '| 节点 | 备注 |',
      '| --- | --- |',
      '| HK | 移动直连<br>晚高峰稳定 |',
    ].join('\n');

    const cleaned = cleanNodeSeekMarkdown(raw);
    expect(cleaned).toContain('\u001b[1;36m硬件质量体检报告：');
    expect(cleaned).toContain('\u0008');

    const prepared = prepareMarkdownSource(cleaned);
    expect(prepared).not.toContain(`${fence}text`);
    const uris = extractMarkdownImageUris(prepared);
    expect(uris).toHaveLength(1);
    expect(isAnsiTerminalImageUrl(uris[0])).toBe(true);
    expect(getAnsiTerminalSource(uris[0])).toContain('\u001b[1;36m硬件质量体检报告：');
    expect(prepared).toContain('| HK | 移动直连 / 晚高峰稳定 |');
  });
});
