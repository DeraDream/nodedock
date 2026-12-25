export const PRIVATE_POST_MESSAGE = '本帖已经被用户设为私有，您没有阅读权限';

/** NodeSeek 会用不同的 HTTP 状态返回同一权限页，不能仅凭 403/404 判断。 */
export function isPrivatePostPage(html: string): boolean {
  // 正常帖子可能引用这条提示；不匹配正文、回复或脚本中的文案。
  if (!html.includes('私有') || /<article\b[^>]*\bpost-content\b/i.test(html)) return false;
  const text = html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<[^>]+>|&nbsp;|\s+/gi, '');
  return /本帖已(?:经)?被用户设为私有[，,]您没有阅读权限/.test(text);
}
