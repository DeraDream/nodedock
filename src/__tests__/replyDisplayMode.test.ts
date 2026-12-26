import type { Reply } from '@/api/types';
import {
  prepareMarkdownSource,
  reconcileRichContentSource,
} from '@/components/rich-content/parser';
import { REPLY_MODE_OPTIONS, resolveReplyDisplayMode } from '@/utils/replyDisplayMode';
import { buildReplyThreadRows } from '@/utils/replyThreading';

jest.mock('@/api', () => ({
  ...jest.requireActual('@/api/parsers'),
  ...jest.requireActual('@/api/config'),
}));

function reply(id: number, username: string, content: string): Reply {
  return { id, floor: id, created: id, content, rawMarkdown: content, member: { username } };
}

describe('回复样式', () => {
  it('仅提供平铺和树状，兼容旧引用偏好', () => {
    expect(REPLY_MODE_OPTIONS.map((option) => option.key)).toEqual(['flat', 'thread']);
    for (const saved of ['quote', '1', 'thread'])
      expect(resolveReplyDisplayMode(saved)).toBe('thread');
    for (const saved of ['flat', '0', null, 'unknown'])
      expect(resolveReplyDisplayMode(saved)).toBe('flat');
  });

  it('多个普通 @ 不生成引用块，树状归属不改变原文', () => {
    const text =
      '@SVIP [#1](https://www.nodeseek.com/post-123-1#1) @zhangwuji [#2](https://www.nodeseek.com/post-123-1#2) 还是 ebs';
    const replies = [
      reply(1, 'SVIP', '家里云啊'),
      reply(2, 'zhangwuji', '哪家啊哥'),
      reply(5, 'easton', text),
    ];
    const result = buildReplyThreadRows(replies, 'easton');
    const child = result.rows.find((row) => row.floor === 5)!;
    expect(child.parentFloor).toBe(1);
    expect(child.reply.content).toBe(text);
    expect(prepareMarkdownSource(child.reply.content)).not.toMatch(/^\s*>/m);
    expect('quotesMap' in result).toBe(false);
  });

  it('明确的 Markdown 引用块及其正文完整保留，不会因为嵌套而被剥离', () => {
    const quote =
      '> @alice #1 发布于 2026-12-26\n> 引用的原文第一行\n> 引用的原文第二行\n\n回复正文';
    const parent = reply(1, 'alice', '之后已编辑的正文');
    const child = reply(2, 'bob', quote);
    const row = buildReplyThreadRows([parent, child]).rows.find((item) => item.floor === 2)!;
    expect(row.parentFloor).toBe(1);
    expect(row.reply.content).toBe(quote);
    const markdown = prepareMarkdownSource(row.reply.content);
    expect(markdown).toContain('> @alice #1');
    expect(markdown).toContain('> 引用的原文第一行');
    expect(markdown).toContain('> 引用的原文第二行');
    expect(markdown).toContain('回复正文');
    expect(markdown).not.toContain('之后已编辑的正文');
  });

  it('HTML 兜底中的真实 blockquote 仍按引用呈现', () => {
    const html = '<blockquote><p>引用原文</p></blockquote><p>我的回复</p>';
    const markdown = reconcileRichContentSource('', html);
    expect(markdown).toMatch(/>\s*引用原文/);
    expect(markdown).toContain('我的回复');
  });
});
