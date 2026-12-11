import Ionicons from '@react-native-vector-icons/ionicons';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import React, { memo, useCallback, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
  type ListRenderItemInfo,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { NativeSegmentedControl } from '@/components/NativeSegmentedControl';
import { useAppTheme } from '@/theme/ThemeProvider';
import { radius, spacing } from '@/theme/tokens';
import { buildNodeSeekImageSource, useNodeSeekCookieVersion } from '@/utils/nodeseekImage';
import {
  NODESEEK_STICKER_PACK_OPTIONS,
  NODESEEK_STICKER_PACKS,
  type NodeSeekStickerItem,
  type NodeSeekStickerPackKey,
} from '@/utils/nodeseekStickers';

export const NODESEEK_STICKER_PANEL_BODY_HEIGHT = 246;

interface NodeSeekStickerPanelProps {
  onSelectSticker: (item: NodeSeekStickerItem) => void;
  onClose?: () => void;
  bottomInset?: number;
  height?: number;
  style?: StyleProp<ViewStyle>;
}

interface StickerCellProps {
  item: NodeSeekStickerItem;
  cellBg: string;
  pressedBg: string;
  fallbackColor: string;
  onSelect: (item: NodeSeekStickerItem) => void;
}

const NUM_COLUMNS = 5;

const StickerGridCell = memo(function StickerGridCell({
  item,
  cellBg,
  pressedBg,
  fallbackColor,
  onSelect,
}: StickerCellProps) {
  const [failed, setFailed] = useState(false);

  return (
    <View style={styles.cellOuter}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`插入表情 ${item.token}`}
        onPress={() => {
          void Haptics.selectionAsync();
          onSelect(item);
        }}
        style={({ pressed }) => [
          styles.cellButton,
          {
            backgroundColor: pressed ? pressedBg : cellBg,
            transform: [{ scale: pressed ? 0.94 : 1 }],
          },
        ]}
      >
        {failed ? (
          <Text
            style={[styles.fallbackToken, { color: fallbackColor }]}
            numberOfLines={1}
            maxFontSizeMultiplier={1.2}
          >
            :{item.token}:
          </Text>
        ) : (
          <Image
            source={buildNodeSeekImageSource(item.url)}
            style={styles.stickerImage}
            contentFit="contain"
            autoplay
            cachePolicy="memory-disk"
            recyclingKey={item.token}
            onError={() => setFailed(true)}
          />
        )}
      </Pressable>
    </View>
  );
});

export function NodeSeekStickerPanel({
  onSelectSticker,
  onClose,
  bottomInset = 0,
  height = NODESEEK_STICKER_PANEL_BODY_HEIGHT,
  style,
}: NodeSeekStickerPanelProps) {
  const { colors } = useAppTheme();
  // Re-render sources whenever NodeSeek cookies refresh so protected assets load cleanly
  useNodeSeekCookieVersion();

  const [packKey, setPackKey] = useState<NodeSeekStickerPackKey>('xhj');
  const listRef = useRef<FlatList<NodeSeekStickerItem>>(null);

  const activePack = useMemo(
    () => NODESEEK_STICKER_PACKS.find((p) => p.key === packKey) ?? NODESEEK_STICKER_PACKS[0],
    [packKey],
  );

  const handlePackChange = useCallback((next: NodeSeekStickerPackKey) => {
    setPackKey(next);
    listRef.current?.scrollToOffset({ offset: 0, animated: false });
  }, []);

  const cellBg = colors.isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.035)';
  const pressedBg = colors.isDark ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.09)';

  const renderItem = useCallback(
    ({ item }: ListRenderItemInfo<NodeSeekStickerItem>) => (
      <StickerGridCell
        item={item}
        cellBg={cellBg}
        pressedBg={pressedBg}
        fallbackColor={colors.textTertiary}
        onSelect={onSelectSticker}
      />
    ),
    [cellBg, colors.textTertiary, onSelectSticker, pressedBg],
  );

  const keyExtractor = useCallback((item: NodeSeekStickerItem) => item.token, []);

  return (
    <View
      style={[
        styles.container,
        {
          height: height + bottomInset,
          paddingBottom: bottomInset,
          backgroundColor: colors.card,
          borderTopColor: colors.divider,
        },
        style,
      ]}
    >
      <View style={styles.headerRow}>
        <NativeSegmentedControl
          accessibilityLabel="NodeSeek 表情分组"
          options={NODESEEK_STICKER_PACK_OPTIONS}
          value={packKey}
          onChange={handlePackChange}
          style={styles.segmented}
        />
        {onClose ? (
          <Pressable
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="收起表情面板"
            onPress={() => {
              void Haptics.selectionAsync();
              onClose();
            }}
            style={({ pressed }) => [
              styles.closeBtn,
              {
                backgroundColor: colors.surface2,
                opacity: pressed ? 0.68 : 1,
              },
            ]}
          >
            <Ionicons name="chevron-down" size={17} color={colors.textSecondary} />
          </Pressable>
        ) : null}
      </View>

      <FlatList
        ref={listRef}
        data={activePack.items as NodeSeekStickerItem[]}
        keyExtractor={keyExtractor}
        renderItem={renderItem}
        numColumns={NUM_COLUMNS}
        keyboardShouldPersistTaps="always"
        showsVerticalScrollIndicator
        initialNumToRender={25}
        maxToRenderPerBatch={30}
        windowSize={5}
        contentContainerStyle={styles.gridContent}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderTopWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingTop: 9,
    paddingBottom: 6,
  },
  segmented: {
    flex: 1,
  },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gridContent: {
    paddingHorizontal: spacing.sm,
    paddingTop: 4,
    paddingBottom: spacing.md,
  },
  cellOuter: {
    width: `${100 / NUM_COLUMNS}%`,
    padding: 4,
  },
  cellButton: {
    height: 56,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 6,
  },
  stickerImage: {
    width: 42,
    height: 42,
  },
  fallbackToken: {
    fontSize: 10,
    textAlign: 'center',
  },
});
