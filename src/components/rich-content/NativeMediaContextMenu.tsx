import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Platform, View, type StyleProp, type ViewStyle } from 'react-native';

import {
  detectMediaKind,
  prepareLocalImageFile,
  saveAllImagesToLibrary,
  saveImageToLibrary,
  shareImage,
} from '@/services/imageSaving';
import {
  extractReportUrlFromAnsi,
  getAnsiTerminalSource,
  isAnsiTerminalImageUrl,
  stripAnsiControlSequences,
} from '@/utils/ansiTerminal';
import {
  nativeCopyImageToPasteboard,
  nativeDetectImageQRCode,
  NativeMediaContextMenuView,
} from '@/utils/cookieBridge';
import { openExternalUrl } from '@/utils/externalLink';
import { buildNodeSeekImageSource } from '@/utils/nodeseekImage';
import { toastError, toastSuccess } from '@/utils/toast';

const qrCache = new Map<string, string>();

export async function copyImageToClipboard(rawUri: string): Promise<void> {
  const kind = detectMediaKind(rawUri);
  const file = await prepareLocalImageFile(rawUri);
  const ok = await nativeCopyImageToPasteboard(file.uri, kind === 'gif');
  if (!ok) {
    await Clipboard.setStringAsync(rawUri);
  }
}

export async function detectQRCodeInMedia(rawUri: string): Promise<string> {
  if (Platform.OS !== 'ios' || detectMediaKind(rawUri) === 'video') return '';
  const hit = qrCache.get(rawUri);
  if (hit !== undefined) return hit;
  try {
    const source = buildNodeSeekImageSource(rawUri);
    let localUri: string | null = null;
    if (rawUri.startsWith('file:')) {
      localUri = rawUri;
    } else if (source.uri.startsWith('file:')) {
      localUri = source.uri;
    } else if (rawUri.startsWith('data:')) {
      const file = await prepareLocalImageFile(rawUri);
      localUri = file.uri;
    } else if (source.cacheKey) {
      const cachedPath = await Image.getCachePathAsync(source.cacheKey);
      if (cachedPath) {
        localUri = cachedPath.startsWith('file://') ? cachedPath : `file://${cachedPath}`;
      }
    }
    if (!localUri) return '';
    const detected = await nativeDetectImageQRCode(localUri);
    qrCache.set(rawUri, detected);
    return detected;
  } catch {
    return '';
  }
}

export function handleRecognizedQRCode(qrText: string): void {
  const trimmed = qrText.trim();
  if (!trimmed) return;
  const isUrl = /^https?:\/\//i.test(trimmed);
  Alert.alert('识别到二维码内容', trimmed, [
    { text: '取消', style: 'cancel' },
    {
      text: '复制内容',
      onPress: () => {
        void Clipboard.setStringAsync(trimmed);
        toastSuccess('已复制二维码内容');
      },
    },
    ...(isUrl
      ? [
          {
            text: '打开链接',
            onPress: () => {
              void openExternalUrl(trimmed);
            },
          },
        ]
      : []),
  ]);
}

export function runNativeMediaAction(params: {
  action: 'save' | 'saveAll' | 'copy' | 'share' | 'qr' | 'openBrowser';
  uri: string;
  allUris?: readonly string[];
  qrText?: string;
  onBeforeOpenBrowser?: () => void;
}): void {
  const { action, uri, allUris, qrText, onBeforeOpenBrowser } = params;
  switch (action) {
    case 'save':
      void saveImageToLibrary(uri)
        .then((kind) => {
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          toastSuccess(
            kind === 'video'
              ? '已保存视频到相册'
              : kind === 'gif'
                ? '已保存动图到相册'
                : '已保存图片到相册',
          );
        })
        .catch((err: unknown) =>
          toastError('保存失败', err instanceof Error ? err.message : undefined),
        );
      break;
    case 'saveAll':
      if (!allUris || allUris.length <= 1) return;
      void saveAllImagesToLibrary(allUris)
        .then(({ saved, failed }) => {
          if (saved > 0) {
            void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
            toastSuccess(
              failed > 0 ? `已保存 ${saved} 张，${failed} 张失败` : `已保存全部 ${saved} 张到相册`,
            );
          } else {
            toastError('保存失败', '未能保存图片到相册');
          }
        })
        .catch((err: unknown) =>
          toastError('保存失败', err instanceof Error ? err.message : undefined),
        );
      break;
    case 'copy':
      void copyImageToClipboard(uri)
        .then(() => {
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          toastSuccess(detectMediaKind(uri) === 'gif' ? '已复制动图' : '已复制图片');
        })
        .catch((err: unknown) =>
          toastError('复制失败', err instanceof Error ? err.message : undefined),
        );
      break;
    case 'share':
      void shareImage(uri).catch((err: unknown) =>
        toastError('分享失败', err instanceof Error ? err.message : undefined),
      );
      break;
    case 'qr':
      if (qrText) {
        handleRecognizedQRCode(qrText);
      }
      break;
    case 'openBrowser': {
      if (isAnsiTerminalImageUrl(uri)) {
        const ansiSrc = getAnsiTerminalSource(uri) ?? '';
        const reportUrl = extractReportUrlFromAnsi(ansiSrc);
        if (reportUrl) {
          onBeforeOpenBrowser?.();
          void openExternalUrl(reportUrl);
        } else if (ansiSrc) {
          void Clipboard.setStringAsync(stripAnsiControlSequences(ansiSrc));
          toastSuccess('已复制终端报告文本');
        }
        break;
      }
      onBeforeOpenBrowser?.();
      void openExternalUrl(uri);
      break;
    }
  }
}

export interface NativeMediaContextMenuProps {
  uri: string;
  allUris?: readonly string[];
  previewCornerRadius?: number;
  enabled?: boolean;
  /** 图片解码完成后设为 true，触发后台静默检测图中是否含二维码（命中后菜单自动增加「识别图中二维码」）。 */
  detectQrReady?: boolean;
  onBeforeOpenBrowser?: () => void;
  onMenuActiveChange?: (active: boolean) => void;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}

/**
 * 1:1 复刻 Qingbo 的 iOS 原生 `UIContextMenuInteraction` 媒体长按菜单容器：
 * 按住图片 / 动图 / 视频卡片时触发系统圆角抬起预览、毛玻璃背景虚化及带 SF Symbols 图标的原生悬浮菜单。
 */
export function NativeMediaContextMenu({
  uri,
  allUris,
  previewCornerRadius = 10,
  enabled = true,
  detectQrReady = false,
  onBeforeOpenBrowser,
  onMenuActiveChange,
  style,
  children,
}: NativeMediaContextMenuProps) {
  const [qrText, setQrText] = useState('');
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    setQrText('');
    if (Platform.OS !== 'ios' || !enabled || !detectQrReady || !uri) return;
    let cancelled = false;
    void detectQRCodeInMedia(uri).then((found) => {
      if (!cancelled && mountedRef.current && found) {
        setQrText(found);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [uri, enabled, detectQrReady]);

  const handleMenuAction = useCallback(
    (event: {
      nativeEvent: {
        action: 'save' | 'saveAll' | 'copy' | 'share' | 'qr' | 'openBrowser';
        qrText?: string;
      };
    }) => {
      runNativeMediaAction({
        action: event.nativeEvent.action,
        uri,
        allUris,
        qrText: event.nativeEvent.qrText || qrText,
        onBeforeOpenBrowser,
      });
    },
    [allUris, onBeforeOpenBrowser, qrText, uri],
  );

  const handleVisibilityChange = useCallback(
    (event: { nativeEvent: { visible: boolean } }) => {
      onMenuActiveChange?.(Boolean(event.nativeEvent.visible));
    },
    [onMenuActiveChange],
  );

  if (Platform.OS !== 'ios' || !NativeMediaContextMenuView || !enabled) {
    return style ? <View style={style}>{children}</View> : <>{children}</>;
  }

  const mediaKind = detectMediaKind(uri);
  const totalCount = allUris ? allUris.length : 1;

  return (
    <NativeMediaContextMenuView
      mediaKind={mediaKind}
      totalCount={totalCount}
      qrText={qrText}
      previewCornerRadius={previewCornerRadius}
      menuEnabled={enabled}
      onMenuAction={handleMenuAction}
      onMenuVisibilityChange={handleVisibilityChange}
      style={style}
    >
      {children}
    </NativeMediaContextMenuView>
  );
}
