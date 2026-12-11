import Ionicons from '@react-native-vector-icons/ionicons';
import * as Haptics from 'expo-haptics';
import React from 'react';
import { Pressable, Text, View } from 'react-native';

import type { NodeSummary } from '@/api';
import { AvatarImage } from '@/components/AvatarImage';
import { useAppTheme } from '@/theme/ThemeProvider';
import { typography } from '@/theme/tokens';

import { styles } from './styles';

export function FavoriteNodeRow({
  node,
  onPress,
}: {
  node: NodeSummary;
  onPress: (nodeName: string) => void;
}) {
  const { colors } = useAppTheme();

  return (
    <Pressable
      onPress={() => {
        void Haptics.selectionAsync();
        onPress(node.name);
      }}
      style={({ pressed }) => [
        styles.favNodeRow,
        {
          backgroundColor: pressed ? colors.surface2 : colors.card,
          borderBottomColor: colors.divider,
        },
      ]}
    >
      <AvatarImage
        uri={node.avatar}
        style={[styles.favNodeAvatar, { backgroundColor: colors.surface2 }]}
        iconName="grid-outline"
        iconSize={16}
      />
      <View style={styles.favNodeInfo}>
        <Text
          style={[typography.body, { color: colors.textPrimary, fontWeight: '600' }]}
          numberOfLines={1}
        >
          {node.title || node.name}
        </Text>
        <Text style={[typography.metadata, { color: colors.textTertiary }]} numberOfLines={1}>
          /categories/{node.name}
        </Text>
      </View>
      {typeof node.topics === 'number' ? (
        <View style={[styles.favNodeBadge, { backgroundColor: colors.surface2 }]}>
          <Text
            style={[typography.metadata, { color: colors.textSecondary }]}
            maxFontSizeMultiplier={1.35}
          >
            {node.topics}
          </Text>
        </View>
      ) : null}
      <Ionicons name="chevron-forward" size={16} color={colors.textTertiary} />
    </Pressable>
  );
}
