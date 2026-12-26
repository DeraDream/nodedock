import { linkifyMentions, mentionFromUrl } from '@/components/rich-content/mentions';

jest.mock('@/components/MemberQuickCardModal', () => ({ openMemberQuickCard: jest.fn() }));
jest.mock('@/utils/externalLink', () => ({ openExternalUrl: jest.fn() }));
jest.mock('@/utils/toast', () => ({ toastSuccess: jest.fn() }));

describe('rich content mentions', () => {
  it('links plain mentions and resolves their username', () => {
    const result = linkifyMentions('tg联系 @UKNumber');
    expect(result).toBe('tg联系 [@UKNumber](https://mention.nodedock.invalid/UKNumber)');
    expect(mentionFromUrl('https://mention.nodedock.invalid/UKNumber')).toBe('UKNumber');
  });

  it('preserves code, links, URLs and email addresses', () => {
    const text =
      'a@example.com `@code` [@link](https://example.com) https://example.com/@name\n```js\n@code\n```';
    expect(linkifyMentions(text)).toBe(text);
    expect(mentionFromUrl('https://example.com/UKNumber')).toBeNull();
  });

  it('converts existing forum mention links but not external links', () => {
    expect(linkifyMentions('[@alice](/space/123)')).toBe(
      '[@alice](https://mention.nodedock.invalid/alice)',
    );
    expect(linkifyMentions('[@alice](https://example.com/alice)')).toBe(
      '[@alice](https://example.com/alice)',
    );
  });
});
