import { parseNodeSeekTopicLink } from '@/utils/nodeseekLinks';

export interface SearchTopicLinkTarget {
  topicId: number;
  /** 链接里带的楼层；没有或为 0 时为 undefined。 */
  floor?: number;
  /** 结果列表顶部那一行的文字。 */
  label: string;
}

/**
 * 搜索框内容是 NodeSeek 帖子链接时，返回要打开的主题和楼层；普通文字或非 NodeSeek 链接返回 null。
 * 只认整段输入就是链接的情况（允许前后空白），避免把「看看 https://... 这个帖子」这类文字当成链接。
 */
export function getSearchTopicLinkTarget(
  text: string | null | undefined,
): SearchTopicLinkTarget | null {
  const trimmed = text?.trim();
  if (!trimmed || /\s/.test(trimmed)) return null;
  const link = parseNodeSeekTopicLink(trimmed);
  if (!link) return null;
  // parseNodeSeekTopicLink 允许链接前面有其他字符，这里要求整段以链接开头
  if (!/^(?:https?:\/\/)?(?:www\.)?nodeseek\.com\//i.test(trimmed)) return null;
  const floor = link.floor && link.floor > 0 ? link.floor : undefined;
  return {
    topicId: link.topicId,
    floor,
    label: floor
      ? '打开帖子 #' + link.topicId + ' 的 #' + floor + ' 楼'
      : '打开帖子 #' + link.topicId,
  };
}

/** 打开帖子用的路由参数；带楼层时附上 floor，详情页会通过跳楼层逻辑定位。 */
export function buildTopicLinkParams(target: SearchTopicLinkTarget): {
  id: string;
  floor?: string;
} {
  return target.floor
    ? { id: String(target.topicId), floor: String(target.floor) }
    : { id: String(target.topicId) };
}

/** 解析详情页路由里的 floor 参数，无效时返回 null。 */
export function parseFloorParam(value: string | string[] | undefined): number | null {
  const raw = Array.isArray(value) ? value[0] : value;
  if (!raw || !/^\d{1,6}$/.test(raw)) return null;
  const floor = Number(raw);
  return floor > 0 ? floor : null;
}
