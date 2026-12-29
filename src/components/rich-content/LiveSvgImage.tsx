import React, { useMemo } from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import { WebView } from 'react-native-webview';

import type { ImageSize } from '@/components/rich-content/types';

interface LiveSvgImageProps {
  uri: string;
  style: ViewStyle;
  onMeasure: (uri: string, size: ImageSize) => void;
  onError?: () => void;
}

/** Render SVG as a browser image so its native SVG animations remain live. */
export function LiveSvgImage({ uri, style, onMeasure, onError }: LiveSvgImageProps) {
  const html = useMemo(() => {
    // Escaping '<' prevents a URL from ending the script element.
    const url = JSON.stringify(uri).replace(/</g, '\\u003c');
    return `<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><style>html,body{margin:0;width:100%;height:100%;overflow:hidden;background:transparent}img{display:block;width:100%;height:100%;object-fit:contain}</style></head><body><img id="image"><script>
      const image = document.getElementById('image');
      image.onload = () => window.ReactNativeWebView.postMessage(JSON.stringify({width:image.naturalWidth,height:image.naturalHeight}));
      image.onerror = () => window.ReactNativeWebView.postMessage(JSON.stringify({error:true}));
      image.src = ${url};
    </script></body></html>`;
  }, [uri]);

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
