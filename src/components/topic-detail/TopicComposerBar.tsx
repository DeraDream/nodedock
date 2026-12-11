import Ionicons from '@react-native-vector-icons/ionicons';
import { GlassContainer, GlassView } from 'expo-glass-effect';
import * as Haptics from 'expo-haptics';
import React from 'react';
import {
  ActivityIndicator,
  Keyboard,
  Pressable,
  TextInput,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, { type AnimatedStyle } from 'react-native-reanimated';

import { ENABLE_IMAGE_UPLOAD } from '@/api';
import { NodeSeekStickerPanel } from '@/components/NodeSeekStickerPanel';
import type { AppColors } from '@/theme/tokens';
import type { NodeSeekStickerItem, TextSelectionRange } from '@/utils/nodeseekStickers';

import { styles } from './styles';

export interface TopicComposerBarProps {
  colors: AppColors;
  useLiquidGlass: boolean;
  glassColorScheme: 'light' | 'dark';
  composerOpen: boolean;
  stickerPanelOpen: boolean;
  replyText: string;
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
  stickerPanelOpen,
  replyText,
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
  if (useLiquidGlass) {
    return (
      <Animated.View
        pointerEvents="box-none"
        style={[styles.glassComposerOverlay, composerAnimatedStyle]}
      >
        {composerOpen ? (
          <>
            <GlassContainer spacing={8} style={styles.glassComposerRow}>
              <GlassView
                glassEffectStyle="regular"
                isInteractive
                colorScheme={glassColorScheme}
                style={styles.glassCircleBtn}
              >
                <Pressable
                  hitSlop={8}
                  onPress={() => {
                    onCloseComposer();
                    Keyboard.dismiss();
                  }}
                  accessibilityRole="button"
                  accessibilityLabel="关闭回复框"
                  style={styles.glassCirclePress}
                >
                  <Ionicons name="close" size={20} color={colors.textSecondary} />
                </Pressable>
              </GlassView>

              <GlassView
                glassEffectStyle="regular"
                isInteractive
                colorScheme={glassColorScheme}
                style={styles.glassInputPill}
              >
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
                  style={[styles.glassComposerInput, { color: colors.textPrimary }]}
                />
              </GlassView>

              <GlassView
                glassEffectStyle="regular"
                isInteractive
                colorScheme={glassColorScheme}
                style={styles.glassComposerToolsPill}
              >
                {ENABLE_IMAGE_UPLOAD ? (
                  <Pressable
                    hitSlop={4}
                    disabled={isUploadingImage}
                    onPress={onPickAndUploadImage}
                    accessibilityRole="button"
                    accessibilityLabel="上传图片"
                    style={({ pressed }) => [
                      styles.glassComposerToolItem,
                      { opacity: isUploadingImage ? 0.55 : pressed ? 0.65 : 1 },
                    ]}
                  >
                    {isUploadingImage ? (
                      <ActivityIndicator size="small" color={colors.brand} />
                    ) : (
                      <Ionicons name="image-outline" size={19} color={colors.brand} />
                    )}
                  </Pressable>
                ) : null}

                <Pressable
                  hitSlop={4}
                  onPress={onToggleStickerPanel}
                  accessibilityRole="button"
                  accessibilityLabel={stickerPanelOpen ? '切换键盘' : '插入表情'}
                  style={({ pressed }) => [
                    styles.glassComposerToolItem,
                    stickerPanelOpen && { backgroundColor: `${colors.brand}22` },
                    { opacity: pressed ? 0.65 : 1 },
                  ]}
                >
                  <Ionicons
                    name={stickerPanelOpen ? 'keypad-outline' : 'happy-outline'}
                    size={19}
                    color={colors.brand}
                  />
                </Pressable>

                <Pressable
                  hitSlop={4}
                  onPress={() => {
                    void Haptics.selectionAsync();
                    onOpenEncodeModal();
                  }}
                  accessibilityRole="button"
                  accessibilityLabel="Base64 编码插入"
                  style={({ pressed }) => [
                    styles.glassComposerToolItem,
                    { opacity: pressed ? 0.65 : 1 },
                  ]}
                >
                  <Ionicons name="lock-closed-outline" size={18} color={colors.brand} />
                </Pressable>
              </GlassView>

              {replyText.trim() && !isSubmittingReply ? (
                <Pressable
                  onPress={onSubmitReply}
                  accessibilityRole="button"
                  accessibilityLabel="发送回复"
                  style={({ pressed }) => [
                    styles.glassSendActiveBtn,
                    {
                      backgroundColor: pressed ? colors.brandPressed : colors.brand,
                    },
                  ]}
                >
                  <Ionicons name="arrow-up" size={20} color="#FFFFFF" />
                </Pressable>
              ) : (
                <GlassView
                  glassEffectStyle="regular"
                  colorScheme={glassColorScheme}
                  style={styles.glassCircleBtn}
                >
                  <View style={styles.glassCirclePress}>
                    {isSubmittingReply ? (
                      <ActivityIndicator size="small" color={colors.brand} />
                    ) : (
                      <Ionicons name="arrow-up" size={20} color={colors.textTertiary} />
                    )}
                  </View>
                </GlassView>
              )}
            </GlassContainer>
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
          <GlassContainer spacing={8} style={styles.glassIdleRow}>
            <GlassView
              glassEffectStyle="regular"
              isInteractive
              colorScheme={glassColorScheme}
              style={styles.glassCircleBtn}
            >
              <Pressable
                onPress={() => {
                  void Haptics.selectionAsync();
                  onOpenComposer();
                }}
                accessibilityRole="button"
                accessibilityLabel="回复"
                style={({ pressed }) => [
                  styles.glassCirclePress,
                  { opacity: pressed ? 0.72 : 1 },
                ]}
              >
                <Ionicons name="chatbubble-outline" size={20} color={colors.textPrimary} />
              </Pressable>
            </GlassView>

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
                accessibilityLabel={isTopicThanked ? '已感谢' : '感谢'}
                style={({ pressed }) => [
                  styles.glassActionItem,
                  { opacity: pressed && !isTopicThanked ? 0.65 : 1 },
                ]}
              >
                <Ionicons
                  name={isTopicThanked ? 'heart' : 'heart-outline'}
                  size={21}
                  color={isTopicThanked ? colors.brand : colors.textPrimary}
                />
              </Pressable>
            </GlassView>
          </GlassContainer>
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
          <View style={styles.composerRow}>
            <Pressable
              hitSlop={8}
              onPress={() => {
                onCloseComposer();
                Keyboard.dismiss();
              }}
              accessibilityRole="button"
              accessibilityLabel="关闭回复框"
              style={styles.bottomActionBtn}
            >
              <Ionicons name="close-circle-outline" size={22} color={colors.iconInactive} />
            </Pressable>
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
              style={[
                styles.composerInput,
                {
                  backgroundColor: colors.surface2,
                  color: colors.textPrimary,
                },
              ]}
            />
            {ENABLE_IMAGE_UPLOAD ? (
              <Pressable
                hitSlop={6}
                disabled={isUploadingImage}
                onPress={onPickAndUploadImage}
                accessibilityRole="button"
                accessibilityLabel="上传图片"
                style={({ pressed }) => [
                  styles.bottomActionBtn,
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
                styles.bottomActionBtn,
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
                styles.bottomActionBtn,
                {
                  backgroundColor: `${colors.brand}16`,
                  opacity: pressed ? 0.7 : 1,
                },
              ]}
            >
              <Ionicons name="lock-closed-outline" size={18} color={colors.brand} />
            </Pressable>
            <Pressable
              onPress={onSubmitReply}
              disabled={!replyText.trim() || isSubmittingReply}
              accessibilityRole="button"
              accessibilityLabel="发送回复"
              style={({ pressed }) => [
                styles.sendBtn,
                {
                  backgroundColor:
                    !replyText.trim() || isSubmittingReply
                      ? colors.surface2
                      : pressed
                        ? colors.brandPressed
                        : colors.brand,
                },
              ]}
            >
              {isSubmittingReply ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Ionicons
                  name="arrow-up"
                  size={18}
                  color={replyText.trim() ? '#FFFFFF' : colors.textTertiary}
                />
              )}
            </Pressable>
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
          <View style={styles.solidIdleRow}>
            <Pressable
              hitSlop={6}
              onPress={() => {
                void Haptics.selectionAsync();
                onOpenComposer();
              }}
              accessibilityRole="button"
              accessibilityLabel="回复"
              style={({ pressed }) => [
                styles.bottomActionBtn,
                {
                  backgroundColor: colors.surface2,
                  opacity: pressed ? 0.72 : 1,
                },
              ]}
            >
              <Ionicons name="chatbubble-outline" size={20} color={colors.textPrimary} />
            </Pressable>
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
                accessibilityLabel={isTopicThanked ? '已感谢' : '感谢'}
                style={({ pressed }) => [
                  styles.bottomActionBtn,
                  { opacity: pressed && !isTopicThanked ? 0.65 : 1 },
                ]}
              >
                <Ionicons
                  name={isTopicThanked ? 'heart' : 'heart-outline'}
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
