import Ionicons from '@react-native-vector-icons/ionicons';
import { Pressable, StyleSheet, Text } from 'react-native';

import { useAppTheme } from '@/theme/ThemeProvider';
import { spacing, typography } from '@/theme/tokens';
import type { SearchTopicLinkTarget } from '@/utils/searchTopicLink';

/** 搜索框里是帖子链接时，显示在结果列表最上方的「打开帖子 #123」一行。 */
export function TopicLinkResultRow({
  target,
  onPress,
}: {
  target: SearchTopicLinkTarget;
  onPress: (target: SearchTopicLinkTarget) => void;
}) {
  const { colors } = useAppTheme();
  return (
    <Pressable
      onPress={() => onPress(target)}
      accessibilityRole="button"
      accessibilityLabel={target.label}
      style={({ pressed }) => [
        styles.row,
        {
          backgroundColor: pressed ? colors.surface2 : colors.card,
          borderBottomColor: colors.divider,
        },
      ]}
    >
      <Ionicons name="link-outline" size={20} color={colors.brand} />
      <Text
        style={[typography.body, styles.label, { color: colors.textPrimary }]}
        numberOfLines={1}
      >
        {target.label}
      </Text>
      <Ionicons name="chevron-forward" size={15} color={colors.textTertiary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    marginBottom: spacing.xs,
  },
  label: {
    flex: 1,
  },
});
