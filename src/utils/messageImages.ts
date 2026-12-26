import type { ImagePickerAsset } from 'expo-image-picker';

export const MESSAGE_IMAGE_LIMIT = 9;

/** 只在当前草稿内复用成功上传的图片；同名文件重新选择后视作新附件。 */
export async function prepareImageMessage(
  assets: ImagePickerAsset[],
  draft: string,
  uploaded: Map<ImagePickerAsset, string>,
  upload: (asset: ImagePickerAsset, index: number) => Promise<string>,
): Promise<string> {
  const parts: string[] = [];
  for (const [index, asset] of assets.entries()) {
    let markdown = uploaded.get(asset);
    if (!markdown) {
      markdown = await upload(asset, index);
      uploaded.set(asset, markdown);
    }
    parts.push(markdown);
  }
  if (draft.trim()) parts.push(draft.trim());
  return parts.join('\n\n');
}

/** 在去掉 HTML 标签前替换图片，兼容接口返回的 HTML 和 Markdown。 */
export function summarizeMessageImages(content: string): string {
  return content
    .replace(/<img\b[^>]*>/gi, ' [图片] ')
    .replace(/!\[[^\]\n]*\]\((?:[^()\n]|\([^()\n]*\))*\)/g, ' [图片] ')
    .replace(/\[\s*\[图片\]\s*\]\([^\n)]*\)/g, ' [图片] ')
    .replace(/(?:\[图片\]\s*)+/g, '[图片] ');
}
