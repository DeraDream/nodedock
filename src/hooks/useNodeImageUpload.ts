import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Alert } from 'react-native';

import { pickImageForUpload, uploadImageToNodeImage } from '@/services/nodeImageUpload';
import { useNodeImageConfig } from '@/store/NodeImageProvider';
import { toastError, toastSuccess } from '@/utils/toast';

interface UseNodeImageUploadOptions {
  onUploaded: (markdownOrUrl: string) => void;
}

export function useNodeImageUpload({ onUploaded }: UseNodeImageUploadOptions) {
  const { apiKey, isConfigured } = useNodeImageConfig();
  const [isUploading, setIsUploading] = useState(false);
  const uploadingRef = useRef(false);

  const pickAndUpload = useCallback(async () => {
    if (uploadingRef.current) return;

    void Haptics.selectionAsync();

    if (!isConfigured) {
      Alert.alert(
        '未配置 NodeImage 图床',
        'NodeImage 是 NodeSeek 官方配套图床，可使用已登录的 NodeSeek 账号一键授权获取 API Key。是否现在前往授权？',
        [
          { text: '取消', style: 'cancel' },
          {
            text: '去授权配置',
            onPress: () => {
              router.push('/nodeimage-config');
            },
          },
        ],
      );
      return;
    }

    uploadingRef.current = true;
    try {
      const asset = await pickImageForUpload();
      if (!asset) return;

      setIsUploading(true);
      const result = await uploadImageToNodeImage(asset, apiKey);
      onUploaded(result.markdownText);
      toastSuccess('图片已上传', {
        iosIcon: 'photo.badge.checkmark',
      });
    } catch (err) {
      toastError(
        '上传图片失败',
        err instanceof Error ? err.message : '请检查网络或 NodeImage 授权配置',
      );
    } finally {
      uploadingRef.current = false;
      setIsUploading(false);
    }
  }, [apiKey, isConfigured, onUploaded]);

  return {
    isUploading,
    isConfigured,
    pickAndUpload,
  };
}
