import { StyleSheet } from 'react-native';

import { radius, spacing } from '@/theme/tokens';

export const PROFILE_HEADER_HEIGHT = 240;
export const AVATAR_SIZE = 84;

export const styles = StyleSheet.create({
  headerContainer: {
    shadowOpacity: 0,
    elevation: 0,
  },
  profileCard: {
    flexDirection: 'column',
    paddingHorizontal: spacing.lg,
    paddingBottom: 18,
    overflow: 'hidden',
  },
  coverAnimatedContent: {
    width: '100%',
    alignItems: 'center',
    gap: 12,
  },
  avatarCenterWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  avatarPressable: {
    width: AVATAR_SIZE,
    height: AVATAR_SIZE,
    borderRadius: AVATAR_SIZE / 2,
  },
  avatar: {
    width: AVATAR_SIZE,
    height: AVATAR_SIZE,
    borderRadius: AVATAR_SIZE / 2,
    borderWidth: 2.5,
    borderColor: 'rgba(255, 255, 255, 0.36)',
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
  },
  avatarEditBadge: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: 'rgba(0, 0, 0, 0.42)',
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.72)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarPlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  identityCenterBlock: {
    width: '100%',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    gap: 4,
  },
  centeredNameRow: {
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  usernameText: {
    fontSize: 22,
    lineHeight: 28,
    fontWeight: '700',
    letterSpacing: -0.3,
    color: '#FFFFFF',
    flexShrink: 1,
  },
  levelPill: {
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.26)',
  },
  levelPillText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#FFFFFF',
    fontVariant: ['tabular-nums'],
  },
  bioText: {
    fontSize: 13.5,
    lineHeight: 19,
    color: 'rgba(255, 255, 255, 0.88)',
    textAlign: 'center',
  },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    columnGap: 6,
    rowGap: 2,
    marginTop: 1,
  },
  metaText: {
    color: 'rgba(255, 255, 255, 0.74)',
  },
  peerActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    marginTop: 2,
  },
  peerPrimaryPill: {
    minWidth: 92,
    height: 36,
    paddingHorizontal: 16,
    borderRadius: radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  peerSolidWhitePill: {
    backgroundColor: 'rgba(255, 255, 255, 0.95)',
  },
  peerFrostedPill: {
    backgroundColor: 'rgba(0, 0, 0, 0.22)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.22)',
  },
  peerBlockedBtn: {
    backgroundColor: 'rgba(255, 59, 48, 0.34)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 180, 180, 0.48)',
  },
  peerCircleBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  peerPillLabel: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  selfTabItem: {
    paddingHorizontal: 11,
  },
  tabLabel: {
    fontSize: 14,
    fontWeight: '600',
  },
  historyHeaderBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xs,
    paddingBottom: spacing.xs,
  },
  historyClearBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 4,
    paddingHorizontal: 6,
  },
  cardListContent: {
    paddingVertical: spacing.sm,
    paddingBottom: spacing.xl,
  },
  classicListContent: {
    paddingBottom: spacing.xl,
  },
  footerLoading: {
    paddingVertical: spacing.lg,
    alignItems: 'center',
  },
  v1FooterContainer: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  v1FooterButton: {
    minHeight: 42,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
  },
  v1FooterHintCard: {
    minHeight: 44,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  favNodesContent: {
    paddingTop: spacing.xs,
  },
  favNodeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  favNodeAvatar: {
    width: 36,
    height: 36,
    borderRadius: 10,
  },
  favNodeAvatarPlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  favNodeInfo: {
    flex: 1,
    gap: 2,
  },
  favNodeBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.pill,
  },
});
