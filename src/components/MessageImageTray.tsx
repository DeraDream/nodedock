import Ionicons from '@react-native-vector-icons/ionicons';
import { Image } from 'expo-image';
import type { ImagePickerAsset } from 'expo-image-picker';
import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAppTheme } from '@/theme/ThemeProvider';
import { spacing } from '@/theme/tokens';
import { MESSAGE_IMAGE_LIMIT } from '@/utils/messageImages';

interface Props {
  assets: ImagePickerAsset[];
  busy: boolean;
  progress: number;
  onAdd: () => void;
  onRemove: (asset: ImagePickerAsset) => void;
}

export function MessageImageTray({ assets, busy, progress, onAdd, onRemove }: Props) {
  const { colors, typography } = useAppTheme();
  const [preview, setPreview] = useState<string | null>(null);
  const insets = useSafeAreaInsets();
  return (
    <View>
      <ScrollView
        horizontal
        keyboardShouldPersistTaps="handled"
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.strip}
      >
        {assets.map((asset, index) => (
          <View key={`${index}:${asset.uri}`}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`预览第 ${index + 1} 张图片`}
              onPress={() => setPreview(asset.uri)}
              disabled={busy}
            >
              <Image source={{ uri: asset.uri }} style={styles.thumb} contentFit="cover" />
            </Pressable>
            {!busy ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`移除第 ${index + 1} 张图片`}
                hitSlop={6}
                style={styles.remove}
                onPress={() => onRemove(asset)}
              >
                <Ionicons name="close" size={15} color="white" />
              </Pressable>
            ) : null}
          </View>
        ))}
        {!busy && assets.length < MESSAGE_IMAGE_LIMIT ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="继续添加图片"
            onPress={onAdd}
            style={[styles.thumb, styles.add, { backgroundColor: colors.surface2 }]}
          >
            <Ionicons name="add" size={26} color={colors.textSecondary} />
          </Pressable>
        ) : null}
      </ScrollView>
      <Text style={[typography.metadata, styles.note, { color: colors.textSecondary }]}>
        {busy
          ? progress > 0
            ? `正在上传 ${progress}/${assets.length}`
            : '正在发送…'
          : '发送时上传至 NodeImage，持有图片链接的人可查看。'}
      </Text>
      {preview ? (
        <Modal visible animationType="fade" onRequestClose={() => setPreview(null)}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="关闭图片预览"
            onPress={() => setPreview(null)}
            style={styles.fullscreen}
          >
            <Image source={{ uri: preview }} contentFit="contain" style={StyleSheet.absoluteFill} />
            <View style={[styles.close, { top: insets.top + spacing.sm }]}>
              <Ionicons name="close" size={24} color="white" />
            </View>
          </Pressable>
        </Modal>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  strip: { paddingHorizontal: spacing.md, paddingTop: spacing.md, gap: spacing.md },
  thumb: { width: 68, height: 68, borderRadius: 12 },
  add: { alignItems: 'center', justifyContent: 'center' },
  remove: {
    position: 'absolute',
    top: 2,
    right: 2,
    backgroundColor: '#000A',
    borderRadius: 11,
    padding: 3,
  },
  note: { paddingHorizontal: spacing.md, marginTop: spacing.xs },
  fullscreen: { flex: 1, backgroundColor: 'black' },
  close: {
    position: 'absolute',
    right: spacing.lg,
    backgroundColor: '#333C',
    borderRadius: 20,
    padding: 8,
  },
});
