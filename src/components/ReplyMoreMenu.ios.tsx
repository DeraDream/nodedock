import { Button, Host, Image, Menu, Section } from '@expo/ui/swift-ui';
import { frame, menuIndicator } from '@expo/ui/swift-ui/modifiers';
import React from 'react';

import type { ReplyMoreMenuProps } from './ReplyMoreMenu';

import { useAppTheme } from '@/theme/ThemeProvider';
import { REPORT_REASONS } from '@/utils/moderationActions';

export type { ReplyMoreMenuProps };

export function ReplyMoreMenu({
  reply,
  floor,
  canEdit = false,
  isSelf = false,
  isThanked = false,
  onReplyToUser,
  onThankReply,
  onCopyReply,
  onEditReply,
  onReportReply,
  onBlockAuthor,
}: ReplyMoreMenuProps) {
  const { colors } = useAppTheme();
  const username = reply.member.username;

  return (
    <Host matchContents colorScheme={colors.isDark ? 'dark' : 'light'}>
      <Menu
        modifiers={[menuIndicator('hidden')]}
        label={
          <Image
            systemName="ellipsis"
            size={14}
            color={colors.iconInactive}
            modifiers={[frame({ width: 28, height: 22 })]}
          />
        }
      >
        <Section>
          {onReplyToUser ? (
            <Button
              label={`回复 @${username}`}
              systemImage="arrowshape.turn.up.left"
              onPress={() => onReplyToUser(username, floor)}
            />
          ) : null}

          {!isThanked && onThankReply ? (
            <Button
              label="点赞 / 加鸡腿"
              systemImage="heart"
              onPress={() => onThankReply(reply)}
            />
          ) : null}

          {onCopyReply ? (
            <Button
              label="复制内容"
              systemImage="doc.on.doc"
              onPress={() => onCopyReply(reply)}
            />
          ) : null}

          {canEdit && onEditReply ? (
            <Button
              label="编辑此回复"
              systemImage="pencil"
              onPress={() => onEditReply(reply, floor)}
            />
          ) : null}
        </Section>

        <Section>
          {onReportReply ? (
            <Menu label="举报此回复" systemImage="exclamationmark.bubble">
              {REPORT_REASONS.map((reason) => (
                <Button
                  key={reason}
                  label={reason}
                  onPress={() => onReportReply(reply, reason)}
                />
              ))}
            </Menu>
          ) : null}

          {!isSelf && onBlockAuthor ? (
            <Button
              role="destructive"
              label={`屏蔽 @${username}`}
              systemImage="hand.raised"
              onPress={() => onBlockAuthor(reply)}
            />
          ) : null}
        </Section>
      </Menu>
    </Host>
  );
}
