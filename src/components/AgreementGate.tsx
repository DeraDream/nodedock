import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useModeration } from '@/store/ModerationProvider';
import { useAppTheme } from '@/theme/ThemeProvider';
import { SUPPORT_EMAIL } from '@/utils/moderationActions';

export function AgreementGate() {
  const { eulaAccepted, isLoaded, acceptEula } = useModeration();
  const { colors, typography } = useAppTheme();
  const insets = useSafeAreaInsets();

  if (!isLoaded || eulaAccepted) {
    return null;
  }

  return (
    <View style={[styles.overlay, { backgroundColor: colors.canvas, paddingTop: insets.top + 24 }]}>
      <ScrollView contentContainerStyle={styles.body}>
        <Text style={[typography.largeTitle, { color: colors.textPrimary }]}>使用条款与社区规范</Text>
        <Text style={[typography.body, styles.paragraph, { color: colors.textSecondary }]}>
          NodeDock 是 NodeSeek 的第三方客户端。继续使用即表示你同意本条款。社区帖子和回复由用户发布，不代表 NodeDock 的立场。
        </Text>
        <Text style={[typography.body, styles.paragraph, { color: colors.textPrimary }]}>
          本应用对违法、色情、骚扰、仇恨言论和垃圾广告零容忍。你可以举报或屏蔽不当内容和用户，这些内容会立即从你的信息流中移除。
        </Text>
        <Text style={[typography.body, styles.paragraph, { color: colors.textPrimary }]}>
          {`开发者（${SUPPORT_EMAIL}）会在 24 小时内移除违规内容，并处理发布该内容的用户。`}
        </Text>
      </ScrollView>
      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 16) }]}>
        <Pressable
          onPress={() => void acceptEula()}
          style={[styles.button, { backgroundColor: colors.brand }]}
        >
          <Text style={styles.buttonText}>同意并继续</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFill,
    zIndex: 50,
  },
  body: {
    paddingHorizontal: 24,
    paddingBottom: 24,
  },
  paragraph: {
    marginTop: 16,
  },
  footer: {
    paddingHorizontal: 24,
    paddingTop: 12,
  },
  button: {
    borderRadius: 14,
    minHeight: 52,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '600',
  },
});
