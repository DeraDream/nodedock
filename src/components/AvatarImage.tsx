import Ionicons from '@react-native-vector-icons/ionicons';
import { Image, type ImageContentFit, type ImageStyle } from 'expo-image';
import React, { useEffect, useState } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { useAppTheme } from '@/theme/ThemeProvider';
import {
  buildNodeSeekImageSource,
  recoverSvgOrProtectedImageUri,
  useNodeSeekCookieVersion,
} from '@/utils/nodeseekImage';

interface AvatarImageProps {
  uri?: string | null;
  style?: StyleProp<ImageStyle>;
  fallbackStyle?: StyleProp<ViewStyle>;
  iconSize?: number;
  iconName?: React.ComponentProps<typeof Ionicons>['name'];
  iconColor?: string;
  contentFit?: ImageContentFit;
  transition?: number;
}

export function AvatarImage({
  uri,
  style,
  fallbackStyle,
  iconSize = 14,
  iconName = 'person',
  iconColor,
  contentFit = 'cover',
  transition = 140,
}: AvatarImageProps) {
  const { colors } = useAppTheme();
  const cookieVersion = useNodeSeekCookieVersion();
  const [overrideUri, setOverrideUri] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [recovering, setRecovering] = useState(false);

  useEffect(() => {
    setOverrideUri(null);
    setFailed(false);
    setRecovering(false);
  }, [uri, cookieVersion]);

  if (!uri || failed) {
    return (
      <View
        style={[
          styles.placeholder,
          { backgroundColor: colors.surface2 },
          style as StyleProp<ViewStyle>,
          fallbackStyle,
        ]}
      >
        <Ionicons name={iconName} size={iconSize} color={iconColor ?? colors.textSecondary} />
      </View>
    );
  }

  const source = overrideUri?.startsWith('data:')
    ? { uri: overrideUri, cacheKey: `${uri}#svg` }
    : buildNodeSeekImageSource(overrideUri ?? uri);

  return (
    <Image
      source={source}
      recyclingKey={uri}
      style={style}
      contentFit={contentFit}
      transition={transition}
      onError={() => {
        if (recovering || overrideUri) {
          setFailed(true);
          return;
        }
        setRecovering(true);
        void recoverSvgOrProtectedImageUri(uri).then((recovered) => {
          if (recovered) {
            setOverrideUri(recovered);
          } else {
            setFailed(true);
          }
        });
      }}
    />
  );
}

const styles = StyleSheet.create({
  placeholder: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
});
