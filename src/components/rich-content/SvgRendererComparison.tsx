import { Image as ExpoImage } from 'expo-image';
import React, { useCallback, useState } from 'react';
import { Image as NativeImage, Pressable, StyleSheet, Text, View } from 'react-native';
import { SvgCssUri } from 'react-native-svg/css';

import type { ImageSize } from '@/components/rich-content/types';
import { useAppTheme } from '@/theme/ThemeProvider';
import { radius, spacing, typography } from '@/theme/tokens';

interface Props {
  uri: string;
  size?: ImageSize;
  onPress: () => void;
}

type Renderer = 'expo' | 'svg' | 'native';

class SvgRenderBoundary extends React.Component<
  { children: React.ReactNode; fallback: React.ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

function ComparisonImage({ renderer, uri, size, onPress }: Props & { renderer: Renderer }) {
  const { colors } = useAppTheme();
  const [failed, setFailed] = useState(false);
  const onError = useCallback(() => setFailed(true), []);
  const aspectRatio =
    size && size.width > 0 && size.height > 0 ? size.width / size.height : 720 / 324;
  const errorView = (
    <View style={styles.error}>
      <Text style={[typography.metadata, { color: colors.textSecondary }]}>
        此渲染器无法显示该 SVG
      </Text>
    </View>
  );
  return (
    <Pressable
      accessibilityRole="imagebutton"
      accessibilityLabel="打开原始图片链接"
      onPress={onPress}
      style={[
        styles.image,
        { aspectRatio, backgroundColor: colors.surface2, borderColor: colors.divider },
      ]}
    >
      {failed ? (
        errorView
      ) : (
        <View style={styles.fill} pointerEvents="none">
          {renderer === 'expo' ? (
            <ExpoImage
              source={{ uri }}
              style={styles.fill}
              contentFit="contain"
              onError={onError}
            />
          ) : renderer === 'svg' ? (
            <SvgRenderBoundary fallback={errorView}>
              <SvgCssUri
                uri={uri}
                width="100%"
                height="100%"
                onError={onError}
                fallback={errorView}
              />
            </SvgRenderBoundary>
          ) : (
            <NativeImage
              source={{ uri }}
              style={styles.fill}
              resizeMode="contain"
              onError={onError}
            />
          )}
        </View>
      )}
    </Pressable>
  );
}

export function SvgRendererComparison({ uri, size, onPress }: Props) {
  const { colors } = useAppTheme();
  return (
    <View style={styles.comparisons}>
      {(
        [
          ['expo', 'expo-image（原生图片库）'],
          ['svg', 'react-native-svg（SvgCssUri）'],
          ['native', 'React Native Image（iOS 原生图片加载）'],
        ] as const
      ).map(([renderer, label]) => (
        <View key={renderer} style={styles.entry}>
          <Text style={[typography.metadata, styles.label, { color: colors.textSecondary }]}>
            {label}
          </Text>
          <ComparisonImage renderer={renderer} uri={uri} size={size} onPress={onPress} />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  comparisons: { gap: spacing.md, marginTop: spacing.md },
  entry: { gap: spacing.xs },
  label: { fontWeight: '600' },
  image: {
    width: '100%',
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  fill: { width: '100%', height: '100%' },
  error: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.md },
});
