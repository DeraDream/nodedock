import { StyleSheet, Text, View } from 'react-native';

import { useAppTheme } from '@/theme/ThemeProvider';
import { radius } from '@/theme/tokens';

export function ReplyBadge({ label }: { label: '楼主' | '置顶' | '热评' }) {
  const { colors, accentColor } = useAppTheme();
  const color = label === '置顶' && accentColor === 'default' ? '#FF6B2C' : colors.brand;
  return (
    <View style={[styles.badge, { backgroundColor: `${color}1E` }]}>
      <Text style={[styles.label, { color }]} maxFontSizeMultiplier={1.2} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

// Match the level badge's 14 pt line height, vertical padding and font scaling.
const styles = StyleSheet.create({
  badge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radius.soft,
  },
  label: {
    fontSize: 11,
    fontWeight: '700',
    lineHeight: 14,
    includeFontPadding: false,
  },
});
