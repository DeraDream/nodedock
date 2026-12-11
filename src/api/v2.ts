import type {
  Member,
  NodeSummary,
  NotificationItem,
  PaginatedResult,
  Reply,
  TokenInfo,
  TopicDetail,
  TopicSummary,
} from '@/api/types';
import { v1 } from '@/api/v1';
import { web } from '@/api/web';

export const v2 = {
  auth: {
    async tokenInfo(tokenOverride?: string): Promise<TokenInfo> {
      const now = Math.floor(Date.now() / 1000);
      return {
        token: tokenOverride ?? '',
        scope: 'nodeseek:web',
        expiration: now + 365 * 86400,
        good_for_days: 365,
        total_used: 0,
        last_used: now,
        created: now,
      };
    },

    async me(_tokenOverride?: string): Promise<Member> {
      const status = await web.auth.sessionStatus();
      return web.members.get(status.username || String(status.uid ?? ''));
    },
  },

  nodes: {
    get(nodeName: string): Promise<NodeSummary> {
      return v1.nodes.get(nodeName);
    },

    topics(nodeName: string, page = 1): Promise<PaginatedResult<TopicSummary>> {
      return web.topics.byNode(nodeName, page);
    },
  },

  topics: {
    latest(page = 1): Promise<PaginatedResult<TopicSummary>> {
      return web.topics.recent(page);
    },

    get(topicId: number): Promise<TopicDetail> {
      return web.topics.detail(topicId);
    },

    replies(topicId: number, page = 1): Promise<PaginatedResult<Reply>> {
      return web.topics.replies(topicId, page);
    },

    reply(topicId: number, content: string): Promise<Reply> {
      return web.topics.reply(topicId, content);
    },
  },

  notifications: {
    list(page = 1): Promise<PaginatedResult<NotificationItem>> {
      return web.notifications.list(page);
    },

    remove(notificationId: number): Promise<void> {
      return web.notifications.remove(notificationId);
    },
  },
} as const;
