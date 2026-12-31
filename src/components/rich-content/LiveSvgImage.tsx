import React, { useMemo } from 'react';
import { Platform, StyleSheet, View, type ViewStyle } from 'react-native';
import { WebView } from 'react-native-webview';

import { buildLiveSvgHtml, getLiveSvgScale } from '@/components/rich-content/liveSvgRendering';
import type { ImageSize } from '@/components/rich-content/types';

interface LiveSvgImageProps {
  uri: string;
  style: ViewStyle;
  onMeasure: (uri: string, size: ImageSize) => void;
  onError?: () => void;
}

/** Render SVG as a browser image so its native SVG animations remain live. */
export function LiveSvgImage({ uri, style, onMeasure, onError }: LiveSvgImageProps) {
  const html = useMemo(() => buildLiveSvgHtml(uri, getLiveSvgScale(uri, Platform.OS)), [uri]);

  return (
    <View style={style} pointerEvents="none">
      <WebView
        originWhitelist={['*']}
        source={{ html }}
        scrollEnabled={false}
        automaticallyAdjustContentInsets={false}
        style={styles.webview}
        onShouldStartLoadWithRequest={(request) => request.url === 'about:blank'}
        onMessage={(event) => {
          try {
            const data = JSON.parse(event.nativeEvent.data) as {
              width?: number;
              height?: number;
              error?: boolean;
            };
            if (data.error) onError?.();
            else if (data.width && data.height)
              onMeasure(uri, { width: data.width, height: data.height });
          } catch {
            // Ignore unrelated messages.
          }
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  webview: { flex: 1, backgroundColor: 'transparent' },
});
