import Ionicons from '@react-native-vector-icons/ionicons';
import { Image, type ImageContentFit, type ImageStyle } from 'expo-image';
import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { useAppTheme } from '@/theme/ThemeProvider';
import { sanitizePersistedSessionAvatarUrl } from '@/utils/memberProfilePolicy';
import {
  buildNodeSeekImageSource,
  dropLocalUploadedAvatarForUri,
  getCachedResolvedAvatarUri,
  recoverSvgOrProtectedImageUri,
  resolveNodeSeekAvatarUri,
  shouldPreResolveAvatarOnIos,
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

interface AvatarAsyncState {
  key: string;
  overrideUri: string | null;
  preResolveDone: boolean;
  recovering: boolean;
  failed: boolean;
}

export function AvatarImage({
  uri: rawUri,
  style,
  fallbackStyle,
  iconSize = 14,
  iconName = 'person',
  iconColor,
  contentFit = 'cover',
  transition = 0,
}: AvatarImageProps) {
  const uri = rawUri ? sanitizePersistedSessionAvatarUrl(rawUri) : rawUri;
  const { colors } = useAppTheme();
  const cookieVersion = useNodeSeekCookieVersion();
  const stateKey = `${uri ?? ''}@${cookieVersion}`;
  const [asyncState, setAsyncState] = useState<AvatarAsyncState | null>(null);

  const current = asyncState?.key === stateKey ? asyncState : null;
  const overrideUri = current?.overrideUri ?? null;
  const failed = current?.failed ?? false;
  const recovering = current?.recovering ?? false;

  const syncResolvedUri = uri ? getCachedResolvedAvatarUri(uri) : undefined;
  const needsPreResolve = Boolean(
    uri &&
    !syncResolvedUri &&
    !overrideUri &&
    !current?.preResolveDone &&
    shouldPreResolveAvatarOnIos(uri),
  );

  useEffect(() => {
    if (!uri || !needsPreResolve) return;
    let cancelled = false;
    void resolveNodeSeekAvatarUri(uri).then((resolved) => {
      if (cancelled) return;
      setAsyncState((prev) => {
        const base: AvatarAsyncState =
          prev?.key === stateKey
            ? prev
            : {
                key: stateKey,
                overrideUri: null,
                preResolveDone: false,
                recovering: false,
                failed: false,
              };
        return {
          ...base,
          overrideUri: resolved ?? base.overrideUri,
          preResolveDone: true,
        };
      });
    });
    return () => {
      cancelled = true;
    };
  }, [needsPreResolve, stateKey, uri]);

  const effectiveUri = overrideUri ?? syncResolvedUri ?? uri;
  const nextSource = effectiveUri
    ? effectiveUri.startsWith('data:') || effectiveUri.startsWith('file:')
      ? { uri: effectiveUri, cacheKey: effectiveUri }
      : buildNodeSeekImageSource(effectiveUri)
    : null;
  // Keep the native image source stable across unrelated list/refresh renders while
  // still picking up changes to resolved URIs or authentication headers.
  const sourceUri = nextSource?.uri;
  const sourceCacheKey = nextSource?.cacheKey;
  const sourceHeaders = JSON.stringify(nextSource?.headers ?? null);
  const source = useMemo(() => {
    if (!sourceUri) return null;
    const headers: Record<string, string> | null = JSON.parse(sourceHeaders);
    return {
      uri: sourceUri,
      ...(sourceCacheKey ? { cacheKey: sourceCacheKey } : {}),
      ...(headers ? { headers } : {}),
    };
  }, [sourceUri, sourceCacheKey, sourceHeaders]);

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

  // 在原生嗅探/WebKit 光栅化完成前暂不挂载 <Image>，防止 iOS CoreSVG 直接解码带 <mask> 的预置 SVG 产生左上角色块并污染 SDWebImage 缓存
  if (needsPreResolve) {
    return (
      <View
        style={[
          styles.placeholder,
          { backgroundColor: colors.surface2 },
          style as StyleProp<ViewStyle>,
          fallbackStyle,
        ]}
      />
    );
  }

  return (
    <Image
      source={source}
      recyclingKey={effectiveUri ?? undefined}
      style={style}
      contentFit={contentFit}
      transition={transition}
      onError={() => {
        if (syncResolvedUri?.startsWith('file:') && !overrideUri) {
          dropLocalUploadedAvatarForUri(uri);
          return;
        }
        if (recovering || overrideUri) {
          setAsyncState({
            key: stateKey,
            overrideUri,
            preResolveDone: true,
            recovering: false,
            failed: true,
          });
          return;
        }
        setAsyncState({
          key: stateKey,
          overrideUri: null,
          preResolveDone: true,
          recovering: true,
          failed: false,
        });
        void recoverSvgOrProtectedImageUri(uri).then((recovered) => {
          setAsyncState((prev) => {
            if (prev && prev.key !== stateKey) return prev;
            if (recovered) {
              return {
                key: stateKey,
                overrideUri: recovered,
                preResolveDone: true,
                recovering: false,
                failed: false,
              };
            }
            return {
              key: stateKey,
              overrideUri: null,
              preResolveDone: true,
              recovering: false,
              failed: true,
            };
          });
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
