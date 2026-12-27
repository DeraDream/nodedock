import { htmlToMarkdown } from '@/components/rich-content/parser';

/** Convert server-rendered HTML or Markdown to isolated signature content. */
export function signatureToMarkdown(input?: string | null): string {
  const source = input?.trim();
  if (!source) return '';
  // HTML source often has a formatting newline immediately after <br>; it is not a second break.
  const markdown = /<\/?[a-z][a-z0-9-]*(?:\s[^>]*|\s*\/?)>/i.test(source)
    ? htmlToMarkdown(source.replace(/<br\s*\/?>(?:[ \t]*\r?\n[ \t]*)?/gi, '<br>'))
    : source;
  const protectedParts =
    /(```[\s\S]*?```|~~~[\s\S]*?~~~|`+[^`\n]*`+|!?\[[^\]\n]*\]\([^\n)]*\)|<[^>\n]+>)/g;
  return markdown
    .split(protectedParts)
    .map((part, index) => {
      if (index % 2) return part;
      return part.replace(/https?:\/\/[^\s<>\[\]"']+/gi, (match) => {
        const url = match.replace(/[.,!?;:，。！？；：)）]+$/, '');
        const trailing = match.slice(url.length);
        try {
          const parsed = new URL(url);
          if (!parsed.hostname || !['http:', 'https:'].includes(parsed.protocol)) return match;
          return `[${url}](${url})${trailing}`;
        } catch {
          return match;
        }
      });
    })
    .join('')
    .trim();
}
