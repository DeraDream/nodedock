import * as Clipboard from 'expo-clipboard';
import { ActionSheetIOS, Alert, Platform } from 'react-native';
import type { LinkContextMenuItem } from 'react-native-enriched-markdown';

import { openMemberQuickCard } from '@/components/MemberQuickCardModal';
import { openExternalUrl } from '@/utils/externalLink';
import { toastSuccess } from '@/utils/toast';

const MENTION_PREFIX = 'https://mention.nodedock.invalid/';

/** Link plain mentions without changing code, existing links, URLs or email addresses. */
export function linkifyMentions(markdown: string): string {
  const protectedParts =
    /(^[ \t]*(?:`{3,}|~{3,})[^\n]*\n[\s\S]*?^[ \t]*(?:`{3,}|~{3,})[^\n]*(?:\n|$)|`+[^`\n]*`+|!?\[[^\]\n]*\]\([^\n)]*\)|<[^>\n]+>|(?:https?:\/\/|www\.)[^\s<>]+|[\w.+-]+@[\w.-]+\.[A-Za-z]{2,})/gm;
  return markdown
    .split(protectedParts)
    .map((part, index) => {
      if (index % 2) {
        // NodeSeek also renders mentions as /member?t=username.
        const queryMention = part.match(
          /^\[(@[\p{L}\p{M}\p{N}_-]+)\]\(((?:https?:\/\/(?:www\.)?nodeseek\.com)?\/member\?[^)\s]*)\)$/iu,
        );
        if (queryMention) {
          try {
            const url = new URL(queryMention[2], 'https://www.nodeseek.com');
            const username = url.searchParams.get('t');
            if (username && username.toLowerCase() === queryMention[1].slice(1).toLowerCase()) {
              return `[${queryMention[1]}](${MENTION_PREFIX}${encodeURIComponent(username)})`;
            }
          } catch {
            // Preserve malformed links unchanged.
          }
        }
        // Server-rendered forum mentions may already be Markdown links.
        return part.replace(
          /^\[(@[\p{L}\p{M}\p{N}_-]+)\]\((?:https?:\/\/(?:www\.)?nodeseek\.com)?\/(?:space|user|member|u)\/[^)]*\)$/iu,
          (_match, mention: string) =>
            `[${mention}](${MENTION_PREFIX}${encodeURIComponent(mention.slice(1))})`,
        );
      }
      return part.replace(
        /(^|[^\w.@/\\-])@([\p{L}\p{M}\p{N}_-]+)/gu,
        (_match, before: string, username: string) =>
          `${before}[@${username}](${MENTION_PREFIX}${encodeURIComponent(username)})`,
      );
    })
    .join('');
}

export function mentionFromUrl(url: string): string | null {
  if (!url.startsWith(MENTION_PREFIX)) return null;
  try {
    const name = decodeURIComponent(url.slice(MENTION_PREFIX.length));
    return /^[\p{L}\p{M}\p{N}_-]+$/u.test(name) ? name : null;
  } catch {
    return null;
  }
}

export function openMention(username: string): void {
  openMemberQuickCard({ username, verifyExists: true });
}

export function showRegularLinkActions(url: string): void {
  Alert.alert('链接', url, [
    {
      text: '复制链接',
      onPress: () => {
        void Clipboard.setStringAsync(url).then(() => toastSuccess('已复制'));
      },
    },
    {
      text: '打开链接',
      onPress: () => {
        void openExternalUrl(url);
      },
    },
    { text: '取消', style: 'cancel' },
  ]);
}

const copyMentionValue = (value: string) => {
  void Clipboard.setStringAsync(value).then(() => toastSuccess('已复制'));
};

const copyUsername: LinkContextMenuItem = {
  text: '复制用户名',
  icon: 'doc.on.doc',
  onPress: ({ url }) => {
    const username = mentionFromUrl(url);
    if (username) copyMentionValue(`@${username}`);
  },
};

/** iOS 17+: the renderer presents this native menu at the long-pressed link. */
export const MENTION_LINK_CONTEXT_MENUS: Record<string, LinkContextMenuItem[]> = {
  '^https://mention\\.nodedock\\.invalid/[A-Za-z0-9_]{5,32}$': [
    copyUsername,
    {
      text: '复制 Telegram 链接',
      icon: 'link',
      onPress: ({ url }) => {
        const username = mentionFromUrl(url);
        if (username) copyMentionValue(`https://t.me/${username}`);
      },
    },
    {
      text: '在 Telegram 打开',
      icon: 'paperplane',
      onPress: ({ url }) => {
        const username = mentionFromUrl(url);
        if (username) void openExternalUrl(`https://t.me/${username}`);
      },
    },
  ],
  '^https://mention\\.nodedock\\.invalid/': [copyUsername],
};

export function showMentionActions(username: string): void {
  const link = `https://t.me/${username}`;
  const buttons = [
    { text: '复制用户名', onPress: () => copyMentionValue(`@${username}`) },
    ...(/^[A-Za-z0-9_]{5,32}$/.test(username)
      ? [
          { text: '复制 Telegram 链接', onPress: () => copyMentionValue(link) },
          {
            text: '在 Telegram 打开',
            onPress: () => {
              void openExternalUrl(link);
            },
          },
        ]
      : []),
    { text: '取消', style: 'cancel' as const },
  ];
  if (Platform.OS === 'ios') {
    ActionSheetIOS.showActionSheetWithOptions(
      {
        title: `@${username}`,
        options: buttons.map((button) => button.text),
        cancelButtonIndex: buttons.length - 1,
      },
      (index) => {
        const action = buttons[index];
        if (action && 'onPress' in action) action.onPress?.();
      },
    );
  } else {
    Alert.alert(
      `@${username}`,
      undefined,
      buttons.filter((button) => !('style' in button)),
      { cancelable: true },
    );
  }
}
