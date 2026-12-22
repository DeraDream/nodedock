/**
 * 从文本中识别 NodeSeek 帖子链接，返回主题 ID 与楼层。
 * 支持 https://www.nodeseek.com/post-123-1、nodeseek.com/post-123-2#15 以及 /t/123 形式。
 */
export interface NodeSeekTopicLink {
  topicId: number;
  page?: number;
  floor?: number;
  url: string;
}

const TOPIC_LINK_REGEX =
  /(?:https?:\/\/)?(?:www\.)?nodeseek\.com\/(?:post-(\d+)(?:-(\d+))?|t\/(\d+))(?:[^\s#]*)(?:#(\d+))?/i;

export function parseNodeSeekTopicLink(text?: string | null): NodeSeekTopicLink | null {
  if (!text) return null;
  const match = text.match(TOPIC_LINK_REGEX);
  if (!match) return null;
  const topicId = Number(match[1] ?? match[3]);
  if (!Number.isSafeInteger(topicId) || topicId <= 0) return null;
  const page = match[2] ? Number(match[2]) : undefined;
  const floor = match[4] ? Number(match[4]) : undefined;
  return {
    topicId,
    page: page && page > 0 ? page : undefined,
    floor: floor !== undefined && floor >= 0 ? floor : undefined,
    url: `https://www.nodeseek.com/post-${topicId}-${page && page > 0 ? page : 1}`,
  };
}

/**
 * 根据帖子链接中的 `floor` 或 `page` 推算打开详情页时应定位到的初始楼层：
 * - 显式带 `#floor`（> 0）时优先使用 `floor`；
 * - 未带 `#floor` 但带了页码（如 `/post-1146932-12`，`page > 1`）时，定位到该页起始楼层 `(page - 1) * perPage + 1`。
 */
export function resolveTopicLinkInitialFloor(
  link: Pick<NodeSeekTopicLink, 'page' | 'floor'>,
  commentsPerPage = 10,
): number | undefined {
  if (link.floor && link.floor > 0) {
    return link.floor;
  }
  if (link.page && link.page > 1) {
    const safePerPage = commentsPerPage > 0 ? commentsPerPage : 10;
    return (link.page - 1) * safePerPage + 1;
  }
  return undefined;
}

/** 解析用户输入的楼层号，返回 null 表示无效。 */
export function parseFloorInput(text: string | null | undefined): number | null {
  if (!text) return null;
  const normalized = text.trim().replace(/^#/, '');
  if (!/^\d{1,6}$/.test(normalized)) return null;
  const floor = Number(normalized);
  return floor >= 0 ? floor : null;
}
