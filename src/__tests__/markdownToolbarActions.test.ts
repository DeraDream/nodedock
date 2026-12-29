import { applyMarkdownToolbarAction } from '@/utils/markdownEditorActions';

describe('shared Markdown toolbar actions', () => {
  it('wraps the selected text and preserves the selection', () => {
    const result = applyMarkdownToolbarAction('hello world', { start: 0, end: 5 }, 'bold');
    expect(result.text).toBe('**hello** world');
    expect(result.selection).toEqual({ start: 2, end: 7 });
  });

  it('inserts a placeholder when no text is selected', () => {
    const result = applyMarkdownToolbarAction('', null, 'italic');
    expect(result.text).toBe('*斜体文字*');
  });

  it('formats a selected line as a quote', () => {
    const result = applyMarkdownToolbarAction('hello', { start: 0, end: 5 }, 'quote');
    expect(result.text).toBe('> hello');
  });
});
