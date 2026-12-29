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

  it('links complete Unicode usernames in plain text and forum links', () => {
    const name = 'ICMP不可达喵';
    const encoded = encodeURIComponent(name);
    const expected = `[@${name}](https://mention.nodedock.invalid/${encoded})`;
    expect(linkifyMentions(`@${name} #1 收到`)).toBe(`${expected} #1 收到`);
    expect(linkifyMentions(`[@${name}](/member?t=${encoded})`)).toBe(expected);
    expect(linkifyMentions(`[@${name}](/space/123)`)).toBe(expected);
    expect(mentionFromUrl(`https://mention.nodedock.invalid/${encoded}`)).toBe(name);
    expect(mentionFromUrl('https://mention.nodedock.invalid/a%2Fb')).toBeNull();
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

  it('converts NodeSeek member query mentions without changing other links', () => {
    expect(linkifyMentions('tg联系 [@UKNumber](https://www.nodeseek.com/member?t=UKNumber)')).toBe(
      'tg联系 [@UKNumber](https://mention.nodedock.invalid/UKNumber)',
    );
    expect(linkifyMentions('[@tgmknmkn](/member?x=1&t=tgmknmkn)')).toBe(
      '[@tgmknmkn](https://mention.nodedock.invalid/tgmknmkn)',
    );
    expect(linkifyMentions('[@alice](/member?t=bob)')).toBe('[@alice](/member?t=bob)');
    expect(linkifyMentions('[@alice](https://example.com/member?t=alice)')).toBe(
      '[@alice](https://example.com/member?t=alice)',
    );
    expect(linkifyMentions('[members](/member?t=alice)')).toBe('[members](/member?t=alice)');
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
