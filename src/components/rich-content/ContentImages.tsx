import Ionicons from '@react-native-vector-icons/ionicons';
import * as Haptics from 'expo-haptics';
import { Image, type ImageLoadEventData } from 'expo-image';
import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View, type ViewStyle } from 'react-native';

import {
  isSmallEmojiSize,
  MAX_IMAGE_HEIGHT,
  type ImageSize,
} from '@/components/rich-content/types';
import { useImageAutoLoadAllowed } from '@/hooks/useImageAutoLoad';
import { useAppTheme } from '@/theme/ThemeProvider';
import { radius, spacing } from '@/theme/tokens';
import { openExternalUrl } from '@/utils/externalLink';
import {
  buildNodeSeekImageSource,
  isNodeSeekStickerUrl,
  recoverSvgOrProtectedImageUri,
  useNodeSeekCookieVersion,
} from '@/utils/nodeseekImage';

const STICKER_DEFAULT_SIZE = 42;
const STICKER_MAX_SIZE = 52;

interface BlockImageProps {
  uri: string;
  alt?: string;
  maxWidth: number;
  cachedSize?: ImageSize;
  onMeasure: (uri: string, size: ImageSize) => void;
  onPress: (uri: string) => void;
}

export function BlockImage({
  uri,
  alt,
  maxWidth,
  cachedSize,
  onMeasure,
  onPress,
}: BlockImageProps) {
  const { colors, typography, contentImageMode } = useAppTheme();
  const cookieVersion = useNodeSeekCookieVersion();
  const [overrideUri, setOverrideUri] = useState<string | null>(null);
  const [recovering, setRecovering] = useState(false);
  const [failed, setFailed] = useState(false);
  const autoLoadAllowed = useImageAutoLoadAllowed();
  const [forceLoad, setForceLoad] = useState(false);
  // 每次「点击重试」加一，作为 Image 的 key 强制重新请求（失败结果本身不会进缓存）
  const [retryCount, setRetryCount] = useState(0);

  const isSticker = isNodeSeekStickerUrl(uri);

  useEffect(() => {
    setOverrideUri(null);
    setRecovering(false);
    setFailed(false);
  }, [uri, cookieVersion]);

  const handleLoad = (event: ImageLoadEventData) => {
    const { width, height } = event.source;
    if (width > 0 && height > 0 && (cachedSize?.width !== width || cachedSize.height !== height)) {
      onMeasure(uri, { width, height });
    }
  };

  const handleError = () => {
    if (recovering || overrideUri) {
      setFailed(true);
      return;
    }
    setRecovering(true);
    void recoverSvgOrProtectedImageUri(uri).then((recovered) => {
      if (recovered) {
        setOverrideUri(recovered);
      } else {
        setFailed(true);
      }
    });
  };

  if (failed) {
    if (isSticker) {
      return (
        <Text style={[typography.body, { color: colors.textSecondary }]}>
          {alt ? `[${alt}]` : '[表情]'}
        </Text>
      );
    }

    return (
      <View
        style={[
          styles.imageFallback,
          { backgroundColor: colors.surface2, borderColor: colors.divider },
        ]}
      >
        <Pressable
          onPress={() => {
            void Haptics.selectionAsync();
            setOverrideUri(null);
            setRecovering(false);
            setFailed(false);
            setRetryCount((n) => n + 1);
          }}
          accessibilityRole="button"
          accessibilityLabel="图片加载失败，点击重试"
          style={({ pressed }) => [styles.retryRow, { opacity: pressed ? 0.6 : 1 }]}
        >
          <Ionicons name="refresh" size={16} color={colors.brand} />
          <Text
            style={[typography.metadata, styles.imageFallbackText, { color: colors.textSecondary }]}
            numberOfLines={1}
          >
            {alt ? `${alt} · 加载失败，点击重试` : '图片加载失败，点击重试'}
          </Text>
        </Pressable>
        <Pressable
          hitSlop={8}
          onPress={() => {
            void Haptics.selectionAsync();
            void openExternalUrl(uri);
          }}
          accessibilityRole="button"
          accessibilityLabel="在浏览器中打开图片"
        >
          <Ionicons name="open-outline" size={16} color={colors.textTertiary} />
        </Pressable>
      </View>
    );
  }

  // 仅 Wi-Fi 加载：蜂窝网络下先显示占位，用户点「仍然加载」后再请求
  if (!isSticker && contentImageMode !== 'none' && !autoLoadAllowed && !forceLoad) {
    return (
      <View
        style={[
          styles.wifiPlaceholder,
          { backgroundColor: colors.surface2, borderColor: colors.divider },
        ]}
      >
        <Ionicons name="cellular-outline" size={16} color={colors.textSecondary} />
        <Text
          style={[typography.metadata, styles.imageFallbackText, { color: colors.textSecondary }]}
          numberOfLines={1}
        >
          {alt ? `图片：${alt}` : '非 Wi-Fi 网络，图片未加载'}
        </Text>
        <Pressable
          hitSlop={8}
          onPress={() => {
            void Haptics.selectionAsync();
            setForceLoad(true);
          }}
          accessibilityRole="button"
          accessibilityLabel="仍然加载图片"
          style={({ pressed }) => [
            styles.wifiLoadBtn,
            { backgroundColor: `${colors.brand}16`, opacity: pressed ? 0.7 : 1 },
          ]}
        >
          <Text style={[typography.metadata, { color: colors.brand, fontWeight: '600' }]}>
            仍然加载
          </Text>
        </Pressable>
      </View>
    );
  }

  if (!isSticker && contentImageMode === 'none') {
    return (
      <Pressable
        onPress={() => {
          void Haptics.selectionAsync();
          onPress(uri);
        }}
        accessibilityRole="imagebutton"
        accessibilityLabel={alt || '点击查看图片'}
        style={({ pressed }) => [
          styles.imageFallback,
          {
            backgroundColor: colors.surface2,
            borderColor: colors.divider,
            opacity: pressed ? 0.7 : 1,
          },
        ]}
      >
        <Ionicons name="image-outline" size={16} color={colors.brand} />
        <Text
          style={[typography.metadata, styles.imageFallbackText, { color: colors.link }]}
          numberOfLines={1}
        >
          {alt ? `查看图片：${alt}` : '点击查看图片'}
        </Text>
      </Pressable>
    );
  }

  let frameSize: ViewStyle = isSticker
    ? { width: STICKER_DEFAULT_SIZE, height: STICKER_DEFAULT_SIZE }
    : { width: '100%', height: 160 };
  let innerWidth: number | '100%' = '100%';
  let innerHeight: number | '100%' = '100%';
  let isSmall = isSticker;

  if (cachedSize) {
    const { width, height } = cachedSize;
    if (isSticker) {
      const scale = Math.min(1, STICKER_MAX_SIZE / Math.max(width, height, 1));
      const scaledW = Math.max(24, Math.round(width * scale));
      const scaledH = Math.max(24, Math.round(height * scale));
      frameSize = { width: scaledW, height: scaledH };
      innerWidth = scaledW;
      innerHeight = scaledH;
      isSmall = true;
    } else {
      isSmall = isSmallEmojiSize(cachedSize);
      if (isSmall) {
        frameSize = { width: Math.max(16, width), height: Math.max(16, height) };
      } else if (contentImageMode === 'full') {
        frameSize = { width: '100%', aspectRatio: width / height };
      } else {
        const scale = Math.min(1, maxWidth / width, MAX_IMAGE_HEIGHT / height);
        const scaledW = Math.max(16, Math.round(width * scale));
        const scaledH = Math.max(16, Math.round(height * scale));
        frameSize = { width: '100%', height: scaledH };
        innerWidth = scaledW;
        innerHeight = scaledH;
      }
    }
  }

  const source = overrideUri?.startsWith('data:')
    ? { uri: overrideUri, cacheKey: `${uri}#svg` }
    : buildNodeSeekImageSource(overrideUri ?? uri);

  if (isSticker) {
    return (
      <View style={[styles.blockImageWrap, styles.smallImageWrap, frameSize]}>
        <Image
          key={retryCount}
          source={source}
          style={{ width: innerWidth, maxWidth: '100%', height: innerHeight }}
          contentFit="contain"
          transition={120}
          onLoad={handleLoad}
          onError={handleError}
        />
      </View>
    );
  }

  return (
    <Pressable
      onPress={() => {
        void Haptics.selectionAsync();
        onPress(uri);
      }}
      accessibilityRole="imagebutton"
      accessibilityLabel={alt || '查看图片'}
      style={({ pressed }) => [
        styles.blockImageWrap,
        isSmall
          ? styles.smallImageWrap
          : {
              backgroundColor: colors.surface2,
              borderColor: colors.divider,
            },
        frameSize,
        { opacity: pressed ? 0.9 : 1 },
      ]}
    >
      <Image
        key={retryCount}
        source={source}
        style={{ width: innerWidth, maxWidth: '100%', height: innerHeight }}
        contentFit="contain"
        transition={180}
        onLoad={handleLoad}
        onError={handleError}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  blockImageWrap: {
    alignSelf: 'flex-start',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.md,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  smallImageWrap: {
    borderRadius: radius.soft,
    borderWidth: 0,
    backgroundColor: 'transparent',
    overflow: 'hidden',
  },
  imageFallback: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  imageFallbackText: {
    flex: 1,
  },
  retryRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  wifiPlaceholder: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
  },
  wifiLoadBtn: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.pill,
  },
});
