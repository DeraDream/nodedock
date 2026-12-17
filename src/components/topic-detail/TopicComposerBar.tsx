import Ionicons from '@react-native-vector-icons/ionicons';
import { GlassContainer, GlassView } from 'expo-glass-effect';
import * as Haptics from 'expo-haptics';
import React, { useCallback, useEffect, useState } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Keyboard,
  Pressable,
  Text,
  TextInput,
  useWindowDimensions,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
  type AnimatedStyle,
} from 'react-native-reanimated';

import { ENABLE_IMAGE_UPLOAD } from '@/api';
import { DrumstickIcon } from '@/components/DrumstickIcon';
import { NodeSeekStickerPanel } from '@/components/NodeSeekStickerPanel';
import type { AppColors } from '@/theme/tokens';
import type { NodeSeekStickerItem, TextSelectionRange } from '@/utils/nodeseekStickers';

import { styles } from './styles';

export interface TopicComposerBarProps {
  colors: AppColors;
  useLiquidGlass: boolean;
  glassColorScheme: 'light' | 'dark';
  composerOpen: boolean;
  /** 向上滑动阅读正文/评论时展开为「写评论...」长胶囊，回到顶部时收为圆形按钮 */
  replyBarExpanded?: boolean;
  stickerPanelOpen: boolean;
  replyText: string;
  /** 有未发送的回复草稿：收起状态下的回复按钮高亮提示。 */
  hasReplyDraft?: boolean;
  isUploadingImage: boolean;
  isSubmittingReply: boolean;
  isCollected: boolean;
  isTogglingFavorite: boolean;
  isTopicThanked: boolean;
  isThankingTopic: boolean;
  bottomSafeInset: number;
  composerAnimatedStyle: StyleProp<AnimatedStyle<StyleProp<ViewStyle>>>;
  inputRef: React.RefObject<React.ComponentRef<typeof TextInput> | null>;
  replySelectionRef: React.MutableRefObject<TextSelectionRange | null>;
  onChangeReplyText: (text: string) => void;
  onCloseComposer: () => void;
  onOpenComposer: () => void;
  onFocusInput: () => void;
  onToggleStickerPanel: () => void;
  onCloseStickerPanel: () => void;
  onSelectSticker: (item: NodeSeekStickerItem) => void;
  onPickAndUploadImage: () => void;
  onOpenEncodeModal: () => void;
  onSubmitReply: () => void;
  onToggleFavorite: () => void;
  onThankTopic: () => void;
}

export function TopicComposerBar({
  colors,
  useLiquidGlass,
  glassColorScheme,
  composerOpen,
  replyBarExpanded = false,
  stickerPanelOpen,
  replyText,
  hasReplyDraft = false,
  isUploadingImage,
  isSubmittingReply,
  isCollected,
  isTogglingFavorite,
  isTopicThanked,
  isThankingTopic,
  bottomSafeInset,
  composerAnimatedStyle,
  inputRef,
  replySelectionRef,
  onChangeReplyText,
  onCloseComposer,
  onOpenComposer,
  onFocusInput,
  onToggleStickerPanel,
  onCloseStickerPanel,
  onSelectSticker,
  onPickAndUploadImage,
  onOpenEncodeModal,
  onSubmitReply,
  onToggleFavorite,
  onThankTopic,
}: TopicComposerBarProps) {
  const hasReplyPayload = Boolean(replyText.trim());
  const toolNeutralBg = colors.isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.05)';
  const replyIconName = hasReplyDraft ? 'chatbubble-ellipses' : 'chatbubble-outline';
  const replyIconColor = hasReplyDraft ? colors.brand : colors.textPrimary;
  const replyA11yLabel = hasReplyDraft ? '继续回复（有草稿）' : '回复';

  const { width: windowWidth } = useWindowDimensions();
  const [measuredRowWidth, setMeasuredRowWidth] = useState(0);
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((enabled) => {
      if (active) setReduceMotion(Boolean(enabled));
    });
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', (enabled) => {
      setReduceMotion(Boolean(enabled));
    });
    return () => {
      active = false;
      sub.remove();
    };
  }, []);

  const handleIdleRowLayout = useCallback((event: LayoutChangeEvent) => {
    const nextW = Math.round(event.nativeEvent.layout.width);
    if (nextW > 0) {
      setMeasuredRowWidth((prev) => (Math.abs(prev - nextW) > 1 ? nextW : prev));
    }
  }, []);

  const collapsedSize = useLiquidGlass ? 44 : 40;
  const rightClusterWidth = useLiquidGlass ? 90 : 84;
  const effectiveRowWidth = measuredRowWidth > 0 ? measuredRowWidth : Math.max(240, windowWidth - 24);
  const expandedCapsuleWidth = Math.max(148, effectiveRowWidth - rightClusterWidth - 10);
  const draftPreview = hasReplyDraft ? replyText.trim().replace(/\s+/g, ' ') : '';

  const capsuleWidth = useSharedValue(collapsedSize);
  const collapsedIconOpacity = useSharedValue(1);
  const expandedContentOpacity = useSharedValue(0);
  const expandedContentShift = useSharedValue(-4);
  const pressScale = useSharedValue(1);

  useEffect(() => {
    const targetWidth = replyBarExpanded ? expandedCapsuleWidth : collapsedSize;
    if (reduceMotion) {
      capsuleWidth.value = withTiming(targetWidth, { duration: 180 });
      collapsedIconOpacity.value = withTiming(replyBarExpanded ? 0 : 1, { duration: 160 });
      expandedContentOpacity.value = withTiming(replyBarExpanded ? 1 : 0, { duration: 160 });
      expandedContentShift.value = 0;
      return;
    }

    // 复刻 iOS 原生弹簧胶囊拉伸（阻尼约 0.86）：文字不随胶囊挤压，先淡出旧态、形变过半再淡入新态
    capsuleWidth.value = withSpring(targetWidth, {
      damping: 23,
      stiffness: 210,
      mass: 0.9,
    });

    if (replyBarExpanded) {
      collapsedIconOpacity.value = withTiming(0, { duration: 100 });
      expandedContentOpacity.value = withDelay(130, withTiming(1, { duration: 210 }));
      expandedContentShift.value = withDelay(
        115,
        withSpring(0, { damping: 20, stiffness: 240 }),
      );
    } else {
      expandedContentOpacity.value = withTiming(0, { duration: 95 });
      expandedContentShift.value = withTiming(-4, { duration: 110 });
      collapsedIconOpacity.value = withDelay(145, withTiming(1, { duration: 190 }));
    }
  }, [
    capsuleWidth,
    collapsedIconOpacity,
    collapsedSize,
    expandedCapsuleWidth,
    expandedContentOpacity,
    expandedContentShift,
    reduceMotion,
    replyBarExpanded,
  ]);

  const handleReplyPressIn = useCallback(() => {
    pressScale.value = withTiming(0.97, { duration: 110 });
  }, [pressScale]);

  const handleReplyPressOut = useCallback(() => {
    pressScale.value = withSpring(1, { damping: 16, stiffness: 280 });
  }, [pressScale]);

  const morphCapsuleAnimatedStyle = useAnimatedStyle(() => ({
    width: capsuleWidth.value,
    transform: [{ scale: pressScale.value }],
  }));

  const collapsedIconAnimatedStyle = useAnimatedStyle(() => ({
    opacity: collapsedIconOpacity.value,
  }));

  const expandedRowAnimatedStyle = useAnimatedStyle(() => ({
    opacity: expandedContentOpacity.value,
    transform: [{ translateX: expandedContentShift.value }],
  }));

  const expandedComposerContent = (
    <>
      <TextInput
        ref={inputRef}
        autoFocus
        value={replyText}
        onChangeText={onChangeReplyText}
        onFocus={onFocusInput}
        onSelectionChange={(e) => {
          replySelectionRef.current = e.nativeEvent.selection;
        }}
        placeholder="添加回复..."
        placeholderTextColor={colors.textTertiary}
        multiline
        style={[styles.composerCardInput, { color: colors.textPrimary }]}
      />
      <View style={styles.composerToolbar}>
        <View style={styles.composerToolbarLeft}>
          <Pressable
            hitSlop={6}
            onPress={() => {
              onCloseComposer();
              Keyboard.dismiss();
            }}
            accessibilityRole="button"
            accessibilityLabel="关闭回复框"
            style={({ pressed }) => [
              styles.composerToolBtn,
              {
                backgroundColor: toolNeutralBg,
                opacity: pressed ? 0.65 : 1,
              },
            ]}
          >
            <Ionicons name="close" size={18} color={colors.textSecondary} />
          </Pressable>

          {ENABLE_IMAGE_UPLOAD ? (
            <Pressable
              hitSlop={6}
              disabled={isUploadingImage}
              onPress={onPickAndUploadImage}
              accessibilityRole="button"
              accessibilityLabel="上传图片"
              style={({ pressed }) => [
                styles.composerToolBtn,
                {
                  backgroundColor: `${colors.brand}16`,
                  opacity: isUploadingImage ? 0.6 : pressed ? 0.7 : 1,
                },
              ]}
            >
              {isUploadingImage ? (
                <ActivityIndicator size="small" color={colors.brand} />
              ) : (
                <Ionicons name="image-outline" size={18} color={colors.brand} />
              )}
            </Pressable>
          ) : null}

          <Pressable
            hitSlop={6}
            onPress={onToggleStickerPanel}
            accessibilityRole="button"
            accessibilityLabel={stickerPanelOpen ? '切换键盘' : '插入表情'}
            style={({ pressed }) => [
              styles.composerToolBtn,
              {
                backgroundColor: stickerPanelOpen ? colors.brand : `${colors.brand}16`,
                opacity: pressed ? 0.7 : 1,
              },
            ]}
          >
            <Ionicons
              name={stickerPanelOpen ? 'keypad-outline' : 'happy-outline'}
              size={18}
              color={stickerPanelOpen ? '#FFFFFF' : colors.brand}
            />
          </Pressable>

          <Pressable
            hitSlop={6}
            onPress={() => {
              void Haptics.selectionAsync();
              onOpenEncodeModal();
            }}
            accessibilityRole="button"
            accessibilityLabel="Base64 编码插入"
            style={({ pressed }) => [
              styles.composerToolBtn,
              {
                backgroundColor: `${colors.brand}16`,
                opacity: pressed ? 0.7 : 1,
              },
            ]}
          >
            <Ionicons name="lock-closed-outline" size={18} color={colors.brand} />
          </Pressable>
        </View>

        <Pressable
          onPress={onSubmitReply}
          disabled={!hasReplyPayload || isSubmittingReply}
          accessibilityRole="button"
          accessibilityLabel="发送回复"
          style={({ pressed }) => [
            styles.composerSendBtn,
            {
              backgroundColor:
                hasReplyPayload && !isSubmittingReply
                  ? pressed
                    ? colors.brandPressed
                    : colors.brand
                  : toolNeutralBg,
            },
          ]}
        >
          {isSubmittingReply ? (
            <ActivityIndicator size="small" color={colors.brand} />
          ) : (
            <Ionicons
              name="arrow-up"
              size={18}
              color={hasReplyPayload ? '#FFFFFF' : colors.textTertiary}
            />
          )}
        </Pressable>
      </View>
    </>
  );

  if (useLiquidGlass) {
    return (
      <Animated.View
        pointerEvents="box-none"
        style={[styles.glassComposerOverlay, composerAnimatedStyle]}
      >
        {composerOpen ? (
          <>
            <GlassView
              glassEffectStyle="regular"
              isInteractive
              colorScheme={glassColorScheme}
              style={styles.glassComposerCard}
            >
              {expandedComposerContent}
            </GlassView>
            {stickerPanelOpen ? (
              <NodeSeekStickerPanel
                onSelectSticker={onSelectSticker}
                onClose={onCloseStickerPanel}
                bottomInset={bottomSafeInset}
                style={styles.glassStickerPanel}
              />
            ) : null}
          </>
        ) : (
          <View onLayout={handleIdleRowLayout} style={styles.glassIdleRowWrap}>
            <GlassContainer spacing={8} style={styles.glassIdleRow}>
              <Animated.View style={[styles.glassMorphReplyOuter, morphCapsuleAnimatedStyle]}>
                <GlassView
                  glassEffectStyle="regular"
                  isInteractive
                  colorScheme={glassColorScheme}
                  style={styles.glassMorphReplyFill}
                >
                  <Pressable
                    onPressIn={handleReplyPressIn}
                    onPressOut={handleReplyPressOut}
                    onPress={() => {
                      void Haptics.selectionAsync();
                      onOpenComposer();
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={replyA11yLabel}
                    style={styles.morphReplyPress}
                  >
                    <Animated.View
                      pointerEvents="none"
                      style={[styles.morphCollapsedIconLayer, collapsedIconAnimatedStyle]}
                    >
                      <Ionicons name={replyIconName} size={20} color={replyIconColor} />
                    </Animated.View>

                    <Animated.View
                      pointerEvents="none"
                      style={[
                        styles.morphExpandedRowLayer,
                        { width: expandedCapsuleWidth },
                        expandedRowAnimatedStyle,
                      ]}
                    >
                      <Ionicons name={replyIconName} size={19} color={replyIconColor} />
                      <Text
                        numberOfLines={1}
                        style={[
                          styles.morphPlaceholderText,
                          {
                            color: hasReplyDraft ? colors.textPrimary : colors.textSecondary,
                          },
                        ]}
                      >
                        {draftPreview || '写评论...'}
                      </Text>
                    </Animated.View>
                  </Pressable>
                </GlassView>
              </Animated.View>

              <GlassView
                glassEffectStyle="regular"
                isInteractive
                colorScheme={glassColorScheme}
                style={styles.glassActionsPill}
              >
                <Pressable
                  hitSlop={6}
                  disabled={isTogglingFavorite}
                  onPress={onToggleFavorite}
                  accessibilityRole="button"
                  accessibilityLabel={isCollected ? '取消收藏' : '收藏'}
                  style={({ pressed }) => [
                    styles.glassActionItem,
                    { opacity: pressed ? 0.65 : 1 },
                  ]}
                >
                  <Ionicons
                    name={isCollected ? 'bookmark' : 'bookmark-outline'}
                    size={20}
                    color={isCollected ? colors.brand : colors.textPrimary}
                  />
                </Pressable>
                <Pressable
                  hitSlop={6}
                  disabled={isTopicThanked || isThankingTopic}
                  onPress={() => {
                    void Haptics.selectionAsync();
                    onThankTopic();
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={isTopicThanked ? '已加鸡腿' : '鸡腿'}
                  style={({ pressed }) => [
                    styles.glassActionItem,
                    { opacity: pressed && !isTopicThanked ? 0.65 : 1 },
                  ]}
                >
                  <DrumstickIcon
                    active={isTopicThanked}
                    size={21}
                    color={isTopicThanked ? colors.brand : colors.textPrimary}
                  />
                </Pressable>
              </GlassView>
            </GlassContainer>
          </View>
        )}
      </Animated.View>
    );
  }

  return (
    <Animated.View
      style={[
        styles.composerContainer,
        {
          backgroundColor: colors.card,
          borderTopColor: colors.divider,
        },
        composerAnimatedStyle,
      ]}
    >
      {composerOpen ? (
        <>
          <View style={[styles.solidComposerCard, { backgroundColor: colors.surface2 }]}>
            {expandedComposerContent}
          </View>
          {stickerPanelOpen ? (
            <NodeSeekStickerPanel
              onSelectSticker={onSelectSticker}
              onClose={onCloseStickerPanel}
              bottomInset={bottomSafeInset}
              style={styles.solidStickerPanel}
            />
          ) : null}
        </>
      ) : (
        <View style={styles.composerRow}>
          <View onLayout={handleIdleRowLayout} style={styles.solidIdleRow}>
            <Animated.View
              style={[
                styles.solidMorphReplyOuter,
                { backgroundColor: colors.surface2 },
                morphCapsuleAnimatedStyle,
              ]}
            >
              <Pressable
                hitSlop={6}
                onPressIn={handleReplyPressIn}
                onPressOut={handleReplyPressOut}
                onPress={() => {
                  void Haptics.selectionAsync();
                  onOpenComposer();
                }}
                accessibilityRole="button"
                accessibilityLabel={replyA11yLabel}
                style={styles.morphReplyPress}
              >
                <Animated.View
                  pointerEvents="none"
                  style={[
                    styles.morphCollapsedIconLayer,
                    styles.morphCollapsedIconLayerSolid,
                    collapsedIconAnimatedStyle,
                  ]}
                >
                  <Ionicons name={replyIconName} size={20} color={replyIconColor} />
                </Animated.View>

                <Animated.View
                  pointerEvents="none"
                  style={[
                    styles.morphExpandedRowLayer,
                    { width: expandedCapsuleWidth },
                    expandedRowAnimatedStyle,
                  ]}
                >
                  <Ionicons name={replyIconName} size={19} color={replyIconColor} />
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.morphPlaceholderText,
                      {
                        color: hasReplyDraft ? colors.textPrimary : colors.textSecondary,
                      },
                    ]}
                  >
                    {draftPreview || '写评论...'}
                  </Text>
                </Animated.View>
              </Pressable>
            </Animated.View>
            <View style={styles.solidIdleRight}>
              <Pressable
                hitSlop={6}
                disabled={isTogglingFavorite}
                onPress={onToggleFavorite}
                accessibilityRole="button"
                accessibilityLabel={isCollected ? '取消收藏' : '收藏'}
                style={({ pressed }) => [
                  styles.bottomActionBtn,
                  { opacity: pressed ? 0.65 : 1 },
                ]}
              >
                <Ionicons
                  name={isCollected ? 'bookmark' : 'bookmark-outline'}
                  size={21}
                  color={isCollected ? colors.brand : colors.textSecondary}
                />
              </Pressable>
              <Pressable
                hitSlop={6}
                disabled={isTopicThanked || isThankingTopic}
                onPress={() => {
                  void Haptics.selectionAsync();
                  onThankTopic();
                }}
                accessibilityRole="button"
                accessibilityLabel={isTopicThanked ? '已加鸡腿' : '鸡腿'}
                style={({ pressed }) => [
                  styles.bottomActionBtn,
                  { opacity: pressed && !isTopicThanked ? 0.65 : 1 },
                ]}
              >
                <DrumstickIcon
                  active={isTopicThanked}
                  size={22}
                  color={isTopicThanked ? colors.brand : colors.textSecondary}
                />
              </Pressable>
            </View>
          </View>
        </View>
      )}
    </Animated.View>
  );
}
