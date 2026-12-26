import {
  linkifyMentions,
  MENTION_LINK_CONTEXT_MENUS,
  mentionFromUrl,
} from '@/components/rich-content/mentions';
import { openExternalUrl } from '@/utils/externalLink';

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

  it('provides an anchored native menu with Telegram actions only for valid usernames', () => {
    const patterns = Object.keys(MENTION_LINK_CONTEXT_MENUS).sort((a, b) => b.length - a.length);
    const menuFor = (url: string) =>
      MENTION_LINK_CONTEXT_MENUS[patterns.find((p) => new RegExp(p).test(url))!];
    const telegramUrl = 'https://mention.nodedock.invalid/UKNumber';
    const menu = menuFor(telegramUrl);
    expect(menu.map((item) => item.text)).toEqual([
      '复制用户名',
      '复制 Telegram 链接',
      '在 Telegram 打开',
    ]);
    menu[2].onPress({ url: telegramUrl });
    expect(openExternalUrl).toHaveBeenCalledWith('https://t.me/UKNumber');
    expect(menuFor('https://mention.nodedock.invalid/a-b').map((item) => item.text)).toEqual([
      '复制用户名',
    ]);
    expect(patterns.some((pattern) => new RegExp(pattern).test('https://example.com/alice'))).toBe(
      false,
    );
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
