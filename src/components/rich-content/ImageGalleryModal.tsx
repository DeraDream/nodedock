import Ionicons from '@react-native-vector-icons/ionicons';
import {
  Button as SwiftButton,
  Host as SwiftHost,
  Image as SwiftSymbol,
  Menu as SwiftMenu,
  Section as SwiftSection,
} from '@expo/ui/swift-ui';
import { frame, menuIndicator } from '@expo/ui/swift-ui/modifiers';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  FlatList,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  fitContainer,
  Gallery,
  type GalleryRefType,
  type SwipeDirection,
} from 'react-native-zoom-toolkit';

import {
  detectQRCodeInMedia,
  NativeMediaContextMenu,
  runNativeMediaAction,
} from '@/components/rich-content/NativeMediaContextMenu';
import { imageSizeCache, type ImageSize } from '@/components/rich-content/types';
import { detectMediaKind } from '@/services/imageSaving';
import { radius, spacing } from '@/theme/tokens';
import { isAnsiTerminalImageUrl } from '@/utils/ansiTerminal';
import { canNativeRasterizeSvg, canNativeRenderAnsiTerminal } from '@/utils/cookieBridge';
import { showActionMenu } from '@/utils/moderationActions';
import {
  buildNodeSeekImageSource,
  ensureRasterizedSvgUri,
  ensureRenderedAnsiTerminalUri,
  getCachedRasterizedSvg,
  getCachedRenderedAnsiTerminal,
  isSvgImageUrl,
  useNodeSeekCookieVersion,
} from '@/utils/nodeseekImage';

const THUMB_SIZE = 48;
const THUMB_GAP = 8;

interface ImageGalleryModalProps {
  uris: string[];
  initialIndex: number | null;
  activeIndex: number;
  knownSizes: Record<string, ImageSize>;
  onIndexChange: (index: number) => void;
  onMeasureImage: (uri: string, size: ImageSize) => void;
  onClose: () => void;
}

export function ImageGalleryModal({
  uris,
  initialIndex,
  activeIndex,
  knownSizes,
  onIndexChange,
  onMeasureImage,
  onClose,
}: ImageGalleryModalProps) {
  const insets = useSafeAreaInsets();
  useNodeSeekCookieVersion();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const galleryRef = useRef<GalleryRefType>(null);
  const thumbsRef = useRef<FlatList<string>>(null);
  const menuCooldownUntilRef = useRef(0);
  const [activeQrText, setActiveQrText] = useState('');
  const [, setSvgRasterTick] = useState(0);

  const visible = initialIndex !== null && uris.length > 0;
  const activeUri = visible ? (uris[activeIndex] ?? null) : null;

  // 预热画廊中尚未打开过的标签页 ANSI 终端报告与 SVG 报告（支持跨分栏左右翻页查看全部报告图）
  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    const canSvg = canNativeRasterizeSvg();
    const canAnsi = canNativeRenderAnsiTerminal();
    for (const u of uris) {
      if (canAnsi && isAnsiTerminalImageUrl(u) && !getCachedRenderedAnsiTerminal(u)) {
        void ensureRenderedAnsiTerminalUri(u).then((res) => {
          if (cancelled || !res) return;
          if (res.width > 0 && res.height > 0) {
            onMeasureImage(u, { width: res.width, height: res.height });
          }
          setSvgRasterTick((n) => n + 1);
        });
        continue;
      }
      if (canSvg && isSvgImageUrl(u) && !getCachedRasterizedSvg(u)) {
        void ensureRasterizedSvgUri(u).then((res) => {
          if (cancelled || !res) return;
          if (res.width > 0 && res.height > 0) {
            onMeasureImage(u, { width: res.width, height: res.height });
          }
          setSvgRasterTick((n) => n + 1);
        });
      }
    }
    return () => {
      cancelled = true;
    };
  }, [visible, uris, onMeasureImage]);

  useEffect(() => {
    setActiveQrText('');
    if (!visible || !activeUri || Platform.OS !== 'ios') return;
    let cancelled = false;
    void detectQRCodeInMedia(activeUri).then((found) => {
      if (!cancelled && found) {
        setActiveQrText(found);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [activeUri, visible]);

  // Keep active thumbnail centered when user swipes the gallery
  useEffect(() => {
    if (!visible || uris.length <= 1) return;
    if (activeIndex < 0 || activeIndex >= uris.length) return;
    try {
      thumbsRef.current?.scrollToIndex({
        index: activeIndex,
        animated: true,
        viewPosition: 0.5,
      });
    } catch {
      // ignore if list hasn't measured yet
    }
  }, [visible, activeIndex, uris.length]);

  const handleGallerySwipe = useCallback(
    (direction: SwipeDirection) => {
      if (direction === 'down' || direction === 'up') {
        onClose();
      }
    },
    [onClose],
  );

  const handleGalleryTap = useCallback(() => {
    if (Date.now() < menuCooldownUntilRef.current) return;
    onClose();
  }, [onClose]);

  const handleSelectThumbnail = useCallback(
    (index: number) => {
      if (index === activeIndex) return;
      void Haptics.selectionAsync();
      galleryRef.current?.setIndex(index);
      onIndexChange(index);
    },
    [activeIndex, onIndexChange],
  );

  const renderGalleryItem = useCallback(
    (uri: string) => {
      const cached = knownSizes[uri] ?? imageSizeCache.get(uri);
      const size = cached
        ? fitContainer(cached.width / cached.height, {
            width: windowWidth,
            height: windowHeight,
          })
        : { width: windowWidth, height: Math.round(windowHeight * 0.82) };

      return (
        <NativeMediaContextMenu
          uri={uri}
          allUris={uris}
          previewCornerRadius={0}
          detectQrReady
          onBeforeOpenBrowser={onClose}
          onMenuActiveChange={(active) => {
            menuCooldownUntilRef.current = active ? Number.MAX_SAFE_INTEGER : Date.now() + 300;
          }}
          style={{ width: size.width, height: size.height }}
        >
          <Image
            source={buildNodeSeekImageSource(uri)}
            style={{ width: size.width, height: size.height }}
            contentFit="contain"
            transition={150}
            onLoad={(e) => {
              const { width, height } = e.source;
              if (width > 0 && height > 0) {
                onMeasureImage(uri, { width, height });
              }
            }}
          />
        </NativeMediaContextMenu>
      );
    },
    [knownSizes, windowWidth, windowHeight, onMeasureImage, uris, onClose],
  );

  const activeKind = activeUri ? detectMediaKind(activeUri) : 'image';

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <GestureHandlerRootView style={styles.backdrop}>
        {initialIndex !== null ? (
          <Gallery
            ref={galleryRef}
            data={uris}
            keyExtractor={(uri, i) => `${i}-${uri}`}
            initialIndex={initialIndex}
            gap={16}
            renderItem={renderGalleryItem}
            onIndexChange={onIndexChange}
            onTap={handleGalleryTap}
            onSwipe={handleGallerySwipe}
          />
        ) : null}

        {/* Top bar: close, page counter, native UIMenu / fallback menu */}
        <View
          pointerEvents="box-none"
          style={[styles.topBar, { top: Math.max(insets.top, 16) + 8 }]}
        >
          <Pressable
            hitSlop={10}
            onPress={onClose}
            accessibilityLabel="关闭图片预览"
            style={({ pressed }) => [styles.iconBtn, { opacity: pressed ? 0.7 : 1 }]}
          >
            <Ionicons name="close" size={22} color="#FFFFFF" />
          </Pressable>

          {uris.length > 1 ? (
            <View style={styles.counterPill}>
              <Text style={styles.counterText} allowFontScaling={false}>
                {activeIndex + 1} / {uris.length}
              </Text>
            </View>
          ) : null}

          {activeUri ? (
            Platform.OS === 'ios' ? (
              <View style={styles.iconBtn}>
                <SwiftHost matchContents colorScheme="dark">
                  <SwiftMenu
                    modifiers={[menuIndicator('hidden')]}
                    label={
                      <SwiftSymbol
                        systemName="ellipsis"
                        size={17}
                        color="#FFFFFF"
                        modifiers={[frame({ width: 38, height: 38 })]}
                      />
                    }
                  >
                    <SwiftSection>
                      <SwiftButton
                        label={activeKind === 'gif' ? '保存动图到相册' : '保存图片到相册'}
                        systemImage="square.and.arrow.down"
                        onPress={() =>
                          runNativeMediaAction({
                            action: 'save',
                            uri: activeUri,
                            allUris: uris,
                          })
                        }
                      />
                      {uris.length > 1 ? (
                        <SwiftButton
                          label={`保存全部 ${uris.length} 张`}
                          systemImage="square.and.arrow.down.on.square"
                          onPress={() =>
                            runNativeMediaAction({
                              action: 'saveAll',
                              uri: activeUri,
                              allUris: uris,
                            })
                          }
                        />
                      ) : null}
                    </SwiftSection>

                    <SwiftSection>
                      <SwiftButton
                        label={activeKind === 'gif' ? '复制动图' : '复制图片'}
                        systemImage="doc.on.doc"
                        onPress={() => runNativeMediaAction({ action: 'copy', uri: activeUri })}
                      />
                      <SwiftButton
                        label={activeKind === 'gif' ? '分享动图' : '分享图片'}
                        systemImage="square.and.arrow.up"
                        onPress={() => runNativeMediaAction({ action: 'share', uri: activeUri })}
                      />
                      {activeQrText ? (
                        <SwiftButton
                          label="识别图中二维码"
                          systemImage="qrcode.viewfinder"
                          onPress={() =>
                            runNativeMediaAction({
                              action: 'qr',
                              uri: activeUri,
                              qrText: activeQrText,
                            })
                          }
                        />
                      ) : null}
                      <SwiftButton
                        label="在浏览器中打开"
                        systemImage="safari"
                        onPress={() =>
                          runNativeMediaAction({
                            action: 'openBrowser',
                            uri: activeUri,
                            onBeforeOpenBrowser: onClose,
                          })
                        }
                      />
                    </SwiftSection>
                  </SwiftMenu>
                </SwiftHost>
              </View>
            ) : (
              <Pressable
                hitSlop={10}
                onPress={() => {
                  const target = activeUri;
                  void Haptics.selectionAsync();
                  showActionMenu(undefined, undefined, [
                    {
                      label: '保存图片到相册',
                      onPress: () =>
                        runNativeMediaAction({ action: 'save', uri: target, allUris: uris }),
                    },
                    ...(uris.length > 1
                      ? [
                          {
                            label: `保存全部 ${uris.length} 张`,
                            onPress: () =>
                              runNativeMediaAction({
                                action: 'saveAll',
                                uri: target,
                                allUris: uris,
                              }),
                          },
                        ]
                      : []),
                    {
                      label: '分享',
                      onPress: () => runNativeMediaAction({ action: 'share', uri: target }),
                    },
                    {
                      label: '在浏览器中打开',
                      onPress: () =>
                        runNativeMediaAction({
                          action: 'openBrowser',
                          uri: target,
                          onBeforeOpenBrowser: onClose,
                        }),
                    },
                  ]);
                }}
                accessibilityLabel="图片操作：保存、分享"
                style={({ pressed }) => [styles.iconBtn, { opacity: pressed ? 0.7 : 1 }]}
              >
                <Ionicons name="ellipsis-horizontal" size={20} color="#FFFFFF" />
              </Pressable>
            )
          ) : (
            <View style={styles.iconBtnPlaceholder} />
          )}
        </View>

        {/* Bottom thumbnail strip for quick jumping when multiple images exist */}
        {uris.length > 1 ? (
          <View
            pointerEvents="box-none"
            style={[styles.thumbBarWrap, { bottom: Math.max(insets.bottom, 14) + 8 }]}
          >
            <FlatList
              ref={thumbsRef}
              data={uris}
              keyExtractor={(uri, i) => `thumb-${i}-${uri}`}
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.thumbListContent}
              getItemLayout={(_data, index) => ({
                length: THUMB_SIZE + THUMB_GAP,
                offset: (THUMB_SIZE + THUMB_GAP) * index,
                index,
              })}
              renderItem={({ item, index }) => {
                const isActive = index === activeIndex;
                return (
                  <Pressable
                    onPress={() => handleSelectThumbnail(index)}
                    accessibilityRole="button"
                    accessibilityLabel={`查看第 ${index + 1} 张图片`}
                    style={({ pressed }) => [
                      styles.thumbItem,
                      isActive ? styles.thumbItemActive : styles.thumbItemInactive,
                      pressed && { opacity: 0.85 },
                    ]}
                  >
                    <Image
                      source={buildNodeSeekImageSource(item)}
                      style={styles.thumbImage}
                      contentFit="cover"
                      transition={100}
                    />
                  </Pressable>
                );
              }}
            />
          </View>
        ) : null}
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.92)',
  },
  topBar: {
    position: 'absolute',
    left: spacing.lg,
    right: spacing.lg,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  iconBtnPlaceholder: {
    width: 38,
    height: 38,
  },
  counterPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
  },
  counterText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },
  thumbBarWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  thumbListContent: {
    paddingHorizontal: spacing.lg,
    gap: THUMB_GAP,
    alignItems: 'center',
  },
  thumbItem: {
    width: THUMB_SIZE,
    height: THUMB_SIZE,
    borderRadius: radius.md,
    borderCurve: 'continuous',
    overflow: 'hidden',
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
  },
  thumbItemActive: {
    borderWidth: 2,
    borderColor: '#FFFFFF',
    opacity: 1,
  },
  thumbItemInactive: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.25)',
    opacity: 0.55,
  },
  thumbImage: {
    width: '100%',
    height: '100%',
  },
});
