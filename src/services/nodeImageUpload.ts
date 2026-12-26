import * as ImagePicker from 'expo-image-picker';
import { ActionSheetIOS, Alert, Platform } from 'react-native';

import { NODEIMAGE_UPLOAD_ENDPOINT, normalizeNodeImageApiKey } from '@/store/NodeImageProvider';
import { canNativeUploadNodeImage, nativeUploadNodeImage } from '@/utils/cookieBridge';

const UPLOAD_TIMEOUT_MS = 35_000;

export interface NodeImageUploadResult {
  imageUrl: string;
  markdownText: string;
}

function inferMimeType(asset: ImagePicker.ImagePickerAsset): string {
  if (asset.mimeType && asset.mimeType.startsWith('image/')) {
    return asset.mimeType;
  }
  const source = (asset.fileName || asset.uri || '').toLowerCase();
  if (source.endsWith('.png')) return 'image/png';
  if (source.endsWith('.gif')) return 'image/gif';
  if (source.endsWith('.webp')) return 'image/webp';
  return 'image/jpeg';
}

function inferFileName(asset: ImagePicker.ImagePickerAsset, mimeType: string): string {
  if (asset.fileName && asset.fileName.trim()) {
    return asset.fileName.trim();
  }
  const ext = mimeType.split('/')[1]?.replace('jpeg', 'jpg') || 'jpg';
  return `nodeseek-${Math.floor(Date.now() / 1000)}.${ext}`;
}

function findFirstHttpUrl(value: unknown): string | null {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (/^https?:\/\/\S+$/i.test(trimmed)) {
      return trimmed.replace(/^http:\/\//i, 'https://');
    }
    return null;
  }

  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findFirstHttpUrl(item);
      if (found) return found;
    }
    return null;
  }

  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const preferredKeys = ['url', 'direct', 'direct_url', 'image_url', 'src', 'link', 'links'];
    for (const key of preferredKeys) {
      if (key in record) {
        const found = findFirstHttpUrl(record[key]);
        if (found) return found;
      }
    }
    for (const nested of Object.values(record)) {
      const found = findFirstHttpUrl(nested);
      if (found) return found;
    }
  }

  return null;
}

function findFirstStringByKeys(value: unknown, keys: ReadonlySet<string>): string | null {
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findFirstStringByKeys(item, keys);
      if (found) return found;
    }
    return null;
  }

  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    for (const [k, v] of Object.entries(record)) {
      if (keys.has(k.toLowerCase()) && typeof v === 'string' && v.trim()) {
        return v.trim();
      }
    }
    for (const nested of Object.values(record)) {
      const found = findFirstStringByKeys(nested, keys);
      if (found) return found;
    }
  }

  return null;
}

export function parseNodeImageUploadPayload(payload: unknown): NodeImageUploadResult | null {
  if (!payload || typeof payload !== 'object') return null;

  const markdownCandidate = findFirstStringByKeys(payload, new Set(['markdown', 'md']));
  const imageUrl = findFirstHttpUrl(payload);

  if (markdownCandidate && imageUrl && markdownCandidate.includes('![')) {
    return {
      imageUrl,
      markdownText: markdownCandidate,
    };
  }

  if (!imageUrl) return null;
  return {
    imageUrl,
    markdownText: `![](${imageUrl})`,
  };
}

function extractNodeImageErrorMessage(payload: unknown, status: number): string {
  if (status === 401 || status === 403) {
    return 'NodeImage API Key 无效或已过期，请重新授权获取';
  }
  if (status === 413) {
    return '图片体积过大，请选择较小的图片重试';
  }
  if (status === 429) {
    return 'NodeImage 上传频率受限，请稍后再试';
  }
  const serverMsg = findFirstStringByKeys(payload, new Set(['message', 'error', 'msg']));
  if (serverMsg) return serverMsg;
  return `NodeImage 上传失败（HTTP ${status}）`;
}

async function launchLibrary(limit: number): Promise<ImagePicker.ImagePickerAsset[]> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsMultipleSelection: limit > 1,
    orderedSelection: limit > 1,
    selectionLimit: limit,
    allowsEditing: false,
    // Compress large camera photos cleanly near NodeImage's 1MB optimal threshold
    quality: 0.78,
    preferredAssetRepresentationMode:
      ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
  });
  return result.assets?.slice(0, limit) ?? [];
}

async function launchCamera(): Promise<ImagePicker.ImagePickerAsset | null> {
  const perm = await ImagePicker.requestCameraPermissionsAsync();
  if (!perm.granted) {
    Alert.alert('无相机权限', '请在系统设置中允许 NodeDock 访问相机后再拍照上传。');
    return null;
  }
  const result = await ImagePicker.launchCameraAsync({
    mediaTypes: ['images'],
    allowsEditing: false,
    quality: 0.75,
  });
  if (result.canceled || !result.assets?.length) return null;
  return result.assets[0];
}

export async function pickImageForUpload(): Promise<ImagePicker.ImagePickerAsset | null> {
  const assets = await pickImages(1, '上传图片到 NodeImage');
  return assets[0] ?? null;
}

export async function pickImages(
  limit: number,
  title: string,
): Promise<ImagePicker.ImagePickerAsset[]> {
  if (limit < 1) return [];
  if (Platform.OS === 'web') return launchLibrary(limit);

  const sourceChoice = await new Promise<'library' | 'camera' | null>((resolve) => {
    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions(
        {
          title,
          options: ['从相册选择', '拍照', '取消'],
          cancelButtonIndex: 2,
        },
        (buttonIndex) => {
          if (buttonIndex === 0) resolve('library');
          else if (buttonIndex === 1) resolve('camera');
          else resolve(null);
        },
      );
    } else {
      Alert.alert(
        title,
        '请选择图片来源',
        [
          { text: '取消', style: 'cancel', onPress: () => resolve(null) },
          { text: '拍照', onPress: () => resolve('camera') },
          { text: '从相册选择', onPress: () => resolve('library') },
        ],
        { onDismiss: () => resolve(null) },
      );
    }
  });

  if (sourceChoice === 'camera') {
    const asset = await launchCamera();
    return asset ? [asset] : [];
  }
  return sourceChoice === 'library' ? launchLibrary(limit) : [];
}

function parseJsonSafely(rawText: string): unknown {
  if (!rawText || !rawText.trim()) return null;
  try {
    return JSON.parse(rawText);
  } catch {
    return null;
  }
}

function finalizeNodeImageHttpResponse(status: number, bodyText: string): NodeImageUploadResult {
  const payload = parseJsonSafely(bodyText);
  if (status < 200 || status >= 300) {
    throw new Error(extractNodeImageErrorMessage(payload, status));
  }
  const parsed = parseNodeImageUploadPayload(payload);
  if (!parsed) {
    throw new Error(extractNodeImageErrorMessage(payload, status));
  }
  return parsed;
}

function uploadViaXmlHttpRequest(
  formData: FormData,
  apiKey: string,
): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', NODEIMAGE_UPLOAD_ENDPOINT);
    xhr.timeout = UPLOAD_TIMEOUT_MS;
    xhr.setRequestHeader('X-API-Key', apiKey);
    xhr.setRequestHeader('Accept', 'application/json');

    xhr.onload = () => {
      resolve({
        status: xhr.status,
        body: typeof xhr.responseText === 'string' ? xhr.responseText : '',
      });
    };
    xhr.onerror = () => {
      reject(new Error('网络请求失败，请检查网络连接后重试'));
    };
    xhr.ontimeout = () => {
      reject(new Error('上传超时，请检查网络后重试'));
    };

    xhr.send(formData);
  });
}

export async function uploadImageToNodeImage(
  asset: ImagePicker.ImagePickerAsset,
  rawApiKey: string,
): Promise<NodeImageUploadResult> {
  const apiKey = normalizeNodeImageApiKey(rawApiKey);
  if (!apiKey) {
    throw new Error('请先授权或配置 NodeImage API Key');
  }

  const mimeType = inferMimeType(asset);
  const fileName = inferFileName(asset, mimeType);

  // iOS Primary Path: Native Swift ImageIO <=1MB compressor + URLSession multipart uploader
  // (bypasses Expo SDK 58 WinterCG fetch's "Unsupported FormDataPart implementation")
  if (canNativeUploadNodeImage()) {
    const nativeRes = await nativeUploadNodeImage({
      fileUri: asset.uri,
      fileName,
      mimeType,
      apiKey,
      endpoint: NODEIMAGE_UPLOAD_ENDPOINT,
    });
    return finalizeNodeImageHttpResponse(nativeRes.status, nativeRes.body);
  }

  const formData = new FormData();
  if (Platform.OS === 'web') {
    if (asset.file) {
      formData.append('image', asset.file);
    } else {
      const blobRes = await fetch(asset.uri);
      const blob = await blobRes.blob();
      formData.append('image', blob, fileName);
    }
  } else {
    formData.append('image', {
      uri: asset.uri,
      name: fileName,
      type: mimeType,
    } as unknown as Blob);
  }

  // Use XMLHttpRequest (RCTNetworking) rather than Expo WinterCG fetch so RN { uri, name, type } parts stream natively
  const xhrRes = await uploadViaXmlHttpRequest(formData, apiKey);
  return finalizeNodeImageHttpResponse(xhrRes.status, xhrRes.body);
}
