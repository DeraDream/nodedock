import type { StyleProp, TextStyle, ViewStyle } from 'react-native';

export interface RichContentProps {
  /** 草稿预览不挂载需要真实帖子上下文的投票、收款卡片。 */
  preview?: boolean;
  /** 签名使用较小的次级文字样式，并禁用正文专用卡片。 */
  variant?: 'signature';
  content?: string | null;
  contentRendered?: string | null;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
  /** 所在主题 ID：投票卡片 / 星辰收款卡用来定位原帖 */
  topicId?: number;
  /** 所在楼层号（楼主正文为 0，回复从 1 开始） */
  floor?: number;
  /** 每页回复数（默认 10，用于定位回复所在页码） */
  commentsPerPage?: number;
}

export interface ImageSize {
  width: number;
  height: number;
}

export const MAX_IMAGE_HEIGHT = 340;
/** Images with both width & height <= this threshold stay small without a full-width frame */
export const INLINE_EMOJI_MAX_PX = 80;

// Module-level cache of loaded image dimensions to avoid layout flicker on re-render/recycle
export const imageSizeCache = new Map<string, ImageSize>();

export function isSmallEmojiSize(size?: ImageSize): boolean {
  if (!size) return false;
  return size.width <= INLINE_EMOJI_MAX_PX && size.height <= INLINE_EMOJI_MAX_PX;
}
