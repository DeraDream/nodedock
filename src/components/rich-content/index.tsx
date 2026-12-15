import * as Haptics from 'expo-haptics';
import { Image as ExpoImage } from 'expo-image';
import React, { useCallback, useMemo, useState } from 'react';
import { type LayoutChangeEvent, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import {
  EnrichedMarkdownText,
  type MarkdownImageBlock,
  type MarkdownRenderers,
  type MarkdownStyle,
  type TextContextMenuItem,
} from 'react-native-enriched-markdown';

import { DEFAULT_API_HOST } from '@/api';
import { openBase64Decode } from '@/components/Base64DecodeModal';
import { BlockImage } from '@/components/rich-content/ContentImages';
import { ImageGalleryModal } from '@/components/rich-content/ImageGalleryModal';
import { openRichContentLink } from '@/components/rich-content/linkHandler';
import { VoteCard } from '@/components/rich-content/VoteCard';
import { extractMarkdownImageUris, prepareMarkdownSource } from '@/components/rich-content/parser';
import {
  buildStickerInlineLines,
  type StickerInlineLine,
} from '@/components/rich-content/stickerInline';
import {
  imageSizeCache,
  MAX_IMAGE_HEIGHT,
  type ImageSize,
  type RichContentProps,
} from '@/components/rich-content/types';
import { useAppTheme } from '@/theme/ThemeProvider';
import { radius, spacing } from '@/theme/tokens';
import {
  buildNodeSeekImageHeaders,
  buildNodeSeekImageSource,
  isNodeSeekStickerUrl,
  useNodeSeekCookieVersion,
} from '@/utils/nodeseekImage';
import { extractVoteIds, stripVoteMarkers } from '@/utils/voteMarker';

export type { RichContentProps };

const INLINE_STICKER_SIZE = 26;
const STANDALONE_STICKER_SIZE = 44;

/** 纯文字 + 表情：RN Text 内联 expo-image，GIF 动态表情可正常播放 */
function StickerInlineContent({
  lines,
  style,
}: {
  lines: StickerInlineLine[];
  style?: RichContentProps['style'];
}) {
  const { colors, typography } = useAppTheme();
  useNodeSeekCookieVersion();
  const bodySize = typography.body.fontSize ?? 16;
  const bodyLineHeight = typography.body.lineHeight ?? 25;

  return (
    <View style={[styles.container, style]}>
      {lines.map((line, lineIdx) => {
        const size = line.stickerOnly ? STANDALONE_STICKER_SIZE : INLINE_STICKER_SIZE;
        return (
          <Text
            key={lineIdx}
            selectable
            style={[
              styles.inlineLine,
              {
                color: colors.textPrimary,
                fontSize: bodySize,
                lineHeight: line.stickerOnly ? size + 4 : Math.max(bodyLineHeight, size + 2),
              },
            ]}
          >
            {line.tokens.length === 0
              ? ' '
              : line.tokens.map((token, idx) => {
                  if (token.type === 'text') {
                    return <Text key={idx}>{token.value}</Text>;
                  }
                  if (token.type === 'link') {
                    return (
                      <Text
                        key={idx}
                        style={{ color: colors.link, textDecorationLine: 'underline' }}
                        onPress={() => openRichContentLink(token.url)}
                      >
                        {token.text}
                      </Text>
                    );
                  }
                  return (
                    <ExpoImage
                      key={idx}
                      source={buildNodeSeekImageSource(token.url)}
                      style={{ width: size, height: size }}
                      contentFit="contain"
                      autoplay
                      // 不用内存缓存：同一张动图如果同时挂在两个视图上（例如 Duo 展开时，单栏帖子页正在关闭、
                      // 右栏又打开了同一个帖子），会共用内存里同一份动图，关闭的那个会把动画帧带走，
                      // 新视图回调显示成功但画面是空的。只用磁盘缓存，每个视图各自解码（不会重新下载）。
                      cachePolicy="disk"
                      accessibilityLabel={token.alt || '表情'}
                    />
                  );
                })}
          </Text>
        );
      })}
    </View>
  );
}

export function RichContent(props: RichContentProps) {
  const voteIds = useMemo(
    () => extractVoteIds(props.content, props.contentRendered),
    [props.content, props.contentRendered],
  );
  if (voteIds.length === 0) {
    return <RichContentBody {...props} />;
  }
  // 投票标记从正文里去掉，改为在正文后面单独显示投票卡片
  return (
    <View style={styles.container}>
      <RichContentBody
        {...props}
        content={stripVoteMarkers(props.content)}
        contentRendered={stripVoteMarkers(props.contentRendered)}
      />
      {voteIds.map((id) => (
        <VoteCard key={id} voteId={id} topicId={props.topicId} />
      ))}
    </View>
  );
}

function RichContentBody(props: RichContentProps) {
  const { content, contentRendered, style } = props;
  const stickerLines = useMemo(
    () => buildStickerInlineLines(content, contentRendered),
    [content, contentRendered],
  );
  if (stickerLines) {
    return <StickerInlineContent lines={stickerLines} style={style} />;
  }
  return <MarkdownRichContent {...props} />;
}

const RICH_CONTENT_CONTEXT_MENU_ITEMS: TextContextMenuItem[] = [
  {
    text: 'Base64 解码',
    icon: 'lock.open',
    onPress: ({ text }) => {
      void Haptics.selectionAsync();
      openBase64Decode(text);
    },
  },
];

type ThemeValue = ReturnType<typeof useAppTheme>;
const markdownStyleCache = new WeakMap<object, WeakMap<object, MarkdownStyle>>();

function getCachedMarkdownStyle(
  colors: ThemeValue['colors'],
  typography: ThemeValue['typography'],
): MarkdownStyle {
  let byTypography = markdownStyleCache.get(colors);
  if (byTypography) {
    const cached = byTypography.get(typography);
    if (cached) return cached;
  } else {
    byTypography = new WeakMap<object, MarkdownStyle>();
    markdownStyleCache.set(colors, byTypography);
  }

  const bodySize = typography.body.fontSize ?? 16;
  const bodyLineHeight = typography.body.lineHeight ?? 25;
  const codeSize = typography.code.fontSize ?? 14;
  const codeLineHeight = typography.code.lineHeight ?? 21;

  const built: MarkdownStyle = {
    paragraph: {
      fontSize: bodySize,
      lineHeight: bodyLineHeight,
      color: colors.textPrimary,
      marginBottom: spacing.sm,
    },
    h1: {
      fontSize: Math.round(bodySize * 1.35),
      lineHeight: Math.round(bodySize * 1.35 * 1.38),
      fontWeight: '700',
      color: colors.textPrimary,
      marginTop: spacing.sm,
      marginBottom: spacing.xs,
    },
    h2: {
      fontSize: Math.round(bodySize * 1.22),
      lineHeight: Math.round(bodySize * 1.22 * 1.38),
      fontWeight: '700',
      color: colors.textPrimary,
      marginTop: spacing.sm,
      marginBottom: spacing.xs,
    },
    h3: {
      fontSize: Math.round(bodySize * 1.12),
      lineHeight: Math.round(bodySize * 1.12 * 1.38),
      fontWeight: '700',
      color: colors.textPrimary,
      marginTop: spacing.xs,
      marginBottom: spacing.xs,
    },
    h4: {
      fontSize: Math.round(bodySize * 1.04),
      lineHeight: Math.round(bodySize * 1.04 * 1.38),
      fontWeight: '700',
      color: colors.textPrimary,
      marginTop: spacing.xs,
      marginBottom: spacing.xs,
    },
    blockquote: {
      fontSize: bodySize,
      lineHeight: bodyLineHeight,
      color: colors.textSecondary,
      borderColor: colors.brand,
      borderWidth: 3,
      backgroundColor: colors.surface2,
      borderRadius: radius.soft,
      padding: spacing.sm,
      gapWidth: spacing.sm,
      marginTop: spacing.xs,
      marginBottom: spacing.sm,
    },
    list: {
      fontSize: bodySize,
      lineHeight: bodyLineHeight,
      color: colors.textPrimary,
      bulletColor: colors.textSecondary,
      markerColor: colors.textSecondary,
      marginBottom: spacing.sm,
      itemSpacing: 4,
    },
    code: {
      fontSize: codeSize,
      color: colors.textPrimary,
      backgroundColor: colors.surface2,
    },
    codeBlock: {
      fontSize: codeSize,
      lineHeight: codeLineHeight,
      color: colors.textPrimary,
      backgroundColor: colors.surface2,
      borderColor: colors.divider,
      borderWidth: StyleSheet.hairlineWidth,
      borderRadius: radius.md,
      padding: spacing.md,
      marginTop: spacing.xs,
      marginBottom: spacing.sm,
    },
    link: {
      color: colors.link,
      underline: true,
    },
    thematicBreak: {
      color: colors.divider,
      height: StyleSheet.hairlineWidth,
      marginTop: spacing.sm,
      marginBottom: spacing.sm,
    },
    inlineImage: {
      size: 26,
    },
    image: {
      maxHeight: MAX_IMAGE_HEIGHT,
      resizeMode: 'contain',
      borderRadius: radius.md,
    },
    table: {
      fontSize: Math.max(13, bodySize - 1),
      color: colors.textPrimary,
      borderColor: colors.divider,
      headerBackgroundColor: colors.surface2,
      headerTextColor: colors.textPrimary,
      marginTop: spacing.xs,
      marginBottom: spacing.sm,
    },
  };

  byTypography.set(typography, built);
  return built;
}

function MarkdownRichContent({ content, contentRendered, style }: RichContentProps) {
  const { colors, typography } = useAppTheme();
  const cookieVersion = useNodeSeekCookieVersion();
  const { width: windowWidth } = useWindowDimensions();
  const [containerWidth, setContainerWidth] = useState<number>(Math.max(200, windowWidth - 48));
  const [initialPreviewIndex, setInitialPreviewIndex] = useState<number | null>(null);
  const [previewIndex, setPreviewIndex] = useState<number>(0);
  const [knownSizes, setKnownSizes] = useState<Record<string, ImageSize>>({});

  const handleMeasureImage = useCallback((uri: string, size: ImageSize) => {
    imageSizeCache.set(uri, size);
    setKnownSizes((curr) => {
      const prev = curr[uri];
      if (prev?.width === size.width && prev.height === size.height) return curr;
      return { ...curr, [uri]: size };
    });
  }, []);

  const markdown = useMemo(
    () => prepareMarkdownSource(content, contentRendered),
    [content, contentRendered],
  );

  const allImageUris = useMemo(() => extractMarkdownImageUris(markdown), [markdown]);
  const hasBlockImages = useMemo(() => /!\[[^\]]*\]\(/.test(markdown), [markdown]);
  const hasGalleryImages = allImageUris.length > 0;

  const handleLayout = useCallback((e: LayoutChangeEvent) => {
    const w = Math.floor(e.nativeEvent.layout.width);
    setContainerWidth((prev) => (w > 0 && Math.abs(w - prev) > 2 ? w : prev));
  }, []);

  const handleOpenPreview = useCallback(
    (uri: string) => {
      if (isNodeSeekStickerUrl(uri)) return;
      const idx = allImageUris.indexOf(uri);
      if (idx < 0 && allImageUris.length === 0) return;
      const resolved = idx >= 0 ? idx : 0;
      setPreviewIndex(resolved);
      setInitialPreviewIndex(resolved);
    },
    [allImageUris],
  );

  const inlineImageHeaders = useMemo(
    () => buildNodeSeekImageHeaders(DEFAULT_API_HOST),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [cookieVersion],
  );

  const handleClosePreview = useCallback(() => {
    setInitialPreviewIndex(null);
  }, []);

  const markdownStyle = useMemo<MarkdownStyle>(
    () => getCachedMarkdownStyle(colors, typography),
    [colors, typography],
  );

  const renderers = useMemo<MarkdownRenderers>(
    () => ({
      image: (block: MarkdownImageBlock) => {
        const cached = knownSizes[block.url] ?? imageSizeCache.get(block.url);
        return (
          <View key={block.id} style={styles.imageSlot}>
            <BlockImage
              uri={block.url}
              alt={block.altText || undefined}
              maxWidth={containerWidth}
              cachedSize={cached}
              onMeasure={handleMeasureImage}
              onPress={handleOpenPreview}
            />
          </View>
        );
      },
    }),
    [knownSizes, containerWidth, handleMeasureImage, handleOpenPreview],
  );

  if (!markdown) {
    return null;
  }

  return (
    <View style={[styles.container, style]} onLayout={hasBlockImages ? handleLayout : undefined}>
      <EnrichedMarkdownText
        flavor="github"
        markdown={markdown}
        markdownStyle={markdownStyle}
        imageRequestHeaders={inlineImageHeaders}
        selectable
        contextMenuItems={RICH_CONTENT_CONTEXT_MENU_ITEMS}
        allowTrailingMargin={false}
        md4cFlags={{ hardSoftBreaks: true, latexMath: false }}
        onLinkPress={({ url }) => openRichContentLink(url)}
        onImagePress={({ url }) => handleOpenPreview(url)}
        renderers={hasBlockImages ? renderers : undefined}
      />

      {hasGalleryImages ? (
        <ImageGalleryModal
          uris={allImageUris}
          initialIndex={initialPreviewIndex}
          activeIndex={previewIndex}
          knownSizes={knownSizes}
          onIndexChange={setPreviewIndex}
          onMeasureImage={handleMeasureImage}
          onClose={handleClosePreview}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
  },
  inlineLine: {
    marginBottom: 2,
  },
  imageSlot: {
    marginVertical: spacing.xs,
  },
});
