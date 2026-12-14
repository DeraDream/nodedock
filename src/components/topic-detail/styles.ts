import { StyleSheet } from 'react-native';

import type { ReplyDisplayMode } from '@/theme/ThemeProvider';
import { radius, spacing } from '@/theme/tokens';

export const REPLY_MODE_OPTIONS = [
  { key: 'flat', label: '平铺' },
  { key: 'quote', label: '引用' },
  { key: 'thread', label: '树状' },
] as const satisfies readonly { key: ReplyDisplayMode; label: string }[];

export const styles = StyleSheet.create({
  headerBtn: {
    paddingHorizontal: 4,
  },
  listContent: {
    paddingBottom: spacing.xl,
  },
  liquidHeaderTopCap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: '100%',
    height: 300,
  },
  topicHeader: {
    padding: spacing.lg,
    gap: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  authorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  authorPressable: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  avatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
  },
  avatarPlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  authorMeta: {
    flex: 1,
    gap: 2,
  },
  authorNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  nodePill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.soft,
  },
  title: {
    fontSize: 20,
    lineHeight: 27,
  },
  body: {
    lineHeight: 22,
  },
  supplementsWrap: {
    gap: spacing.sm,
  },
  supplementBox: {
    position: 'relative',
    overflow: 'hidden',
    paddingVertical: spacing.md,
    paddingRight: spacing.md,
    paddingLeft: spacing.md + 3,
    borderRadius: radius.md,
    gap: 4,
  },
  supplementAccent: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: 3,
  },
  repliesDivider: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  replyModeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 6,
  },
  replyModeBtnText: {
    fontSize: 12,
    fontWeight: '600',
    lineHeight: 16,
  },
  footerLoading: {
    paddingVertical: spacing.lg,
    alignItems: 'center',
  },
  composerContainer: {
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  composerRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
  },
  solidStickerPanel: {
    marginTop: spacing.sm,
  },
  composerInput: {
    flex: 1,
    minHeight: 38,
    maxHeight: 116,
    borderRadius: 19,
    paddingHorizontal: 14,
    paddingTop: 9,
    paddingBottom: 9,
    fontSize: 15,
    lineHeight: 20,
  },
  composerPlaceholder: {
    flex: 1,
    height: 38,
    borderRadius: 19,
    paddingHorizontal: 14,
    justifyContent: 'center',
  },
  composerPlaceholderText: {
    fontSize: 15,
  },
  bottomActionBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  glassComposerOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.xs,
  },
  glassComposerRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
  },
  glassIdleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
  },
  solidIdleRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  solidIdleRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  glassInputPill: {
    flex: 1,
    minHeight: 44,
    borderRadius: 22,
    justifyContent: 'center',
    overflow: 'hidden',
  },
  glassComposerInput: {
    minHeight: 44,
    maxHeight: 120,
    paddingHorizontal: 16,
    paddingTop: 11,
    paddingBottom: 11,
    fontSize: 15,
    lineHeight: 20,
  },
  glassPlaceholderPress: {
    height: 44,
    paddingHorizontal: 16,
    justifyContent: 'center',
  },
  glassActionsPill: {
    height: 44,
    borderRadius: 22,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 6,
    gap: 2,
    overflow: 'hidden',
  },
  glassComposerToolsPill: {
    height: 44,
    borderRadius: 22,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 4,
    overflow: 'hidden',
  },
  glassComposerToolItem: {
    width: 34,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  glassStickerPanel: {
    marginHorizontal: -spacing.md,
    marginTop: spacing.sm,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
  },
  glassActionItem: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  glassCircleBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    overflow: 'hidden',
  },
  glassCirclePress: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  glassSendActiveBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  embeddedRoot: {
    flex: 1,
  },
  embeddedHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
    paddingLeft: spacing.md,
    paddingRight: spacing.xs,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: spacing.xs,
  },
  embeddedBackBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
    paddingRight: 4,
    maxWidth: 120,
  },
  embeddedBackText: {
    fontWeight: '500',
  },
  embeddedTitle: {
    flex: 1,
    paddingLeft: spacing.xs,
  },
  embeddedActions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  embeddedActionBtn: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  embeddedBody: {
    flex: 1,
  },
  editTopicChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.pill,
    marginRight: 6,
  },
  replyModeSegment: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 2,
    borderRadius: radius.pill,
    gap: 2,
  },
  replyModeNative: {
    width: 168,
  },
});
