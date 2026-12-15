import { Directory, File, Paths } from 'expo-file-system';
import { Image } from 'expo-image';
import { Asset, requestPermissionsAsync } from 'expo-media-library';
import { Platform, Share } from 'react-native';

import { buildNodeSeekImageSource } from '@/utils/nodeseekImage';

/**
 * 大图预览里的「保存到相册」「分享」：
 * 先用 expo-image 已有的磁盘缓存（不重复下载），没有再带同样的请求头下载到临时目录。
 * 保存到相册需要原生模块 expo-media-library（需要重新打包）。
 */

const EXPORT_DIR_NAME = 'nodedock-image-export';
const IMAGE_EXTENSIONS = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'heic', 'avif'];

export function guessImageExtension(uri: string): string {
  const dataMatch = uri.match(/^data:image\/([a-z0-9+.-]+);/i);
  if (dataMatch) {
    const sub = dataMatch[1].toLowerCase();
    return sub === 'svg+xml' ? 'svg' : sub === 'jpeg' ? 'jpg' : sub;
  }
  const path = uri.split(/[?#]/)[0] ?? '';
  const ext = path.split('.').pop()?.toLowerCase() ?? '';
  if (IMAGE_EXTENSIONS.includes(ext)) return ext === 'jpeg' ? 'jpg' : ext;
  return 'jpg';
}

/** 简单稳定的文件名（djb2 哈希），同一张图重复保存不会堆积临时文件。 */
export function exportFileName(uri: string): string {
  let hash = 5381;
  for (let i = 0; i < uri.length; i += 1) {
    hash = ((hash << 5) + hash + uri.charCodeAt(i)) >>> 0;
  }
  return `img-${hash.toString(16)}.${guessImageExtension(uri)}`;
}

function exportDirectory(): Directory {
  const dir = new Directory(Paths.cache, EXPORT_DIR_NAME);
  if (!dir.exists) {
    dir.create({ intermediates: true, idempotent: true });
  }
  return dir;
}

/** 把图片准备成本地文件，返回 file:// 地址。 */
export async function prepareLocalImageFile(rawUri: string): Promise<File> {
  const dir = exportDirectory();
  const target = new File(dir, exportFileName(rawUri));
  if (target.exists) return target;

  if (rawUri.startsWith('data:')) {
    const base64 = rawUri.slice(rawUri.indexOf(',') + 1);
    target.create({ overwrite: true });
    target.write(base64, { encoding: 'base64' });
    return target;
  }

  const source = buildNodeSeekImageSource(rawUri);
  const cachedPath = source.cacheKey ? await Image.getCachePathAsync(source.cacheKey) : null;
  if (cachedPath) {
    const cached = new File(cachedPath.startsWith('file://') ? cachedPath : `file://${cachedPath}`);
    if (cached.exists) {
      cached.copy(target);
      return target;
    }
  }

  return File.downloadFileAsync(source.uri, target, {
    headers: source.headers,
    idempotent: true,
  });
}

export async function saveImageToLibrary(rawUri: string): Promise<void> {
  const permission = await requestPermissionsAsync(true);
  if (!permission.granted) {
    throw new Error('没有相册写入权限，请在系统设置中允许 NodeDock 添加照片');
  }
  const file = await prepareLocalImageFile(rawUri);
  await Asset.create(file.uri);
}

export async function shareImage(rawUri: string): Promise<void> {
  if (Platform.OS === 'ios') {
    const file = await prepareLocalImageFile(rawUri);
    await Share.share({ url: file.uri });
    return;
  }
  // Android 的系统分享不接受本地文件地址，这里分享原图链接
  await Share.share({ message: rawUri.startsWith('data:') ? '图片' : rawUri });
}
