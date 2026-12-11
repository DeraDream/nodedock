import { DEFAULT_API_HOST, getNodeSeekCategory, getNodeSeekNodesList } from '@/api/config';
import type { Member, NodeSummary, Reply, TopicDetail, TopicSummary } from '@/api/types';
import { web } from '@/api/web';

export const v1 = {
  nodes: {
    async list(): Promise<NodeSummary[]> {
      return getNodeSeekNodesList();
    },

    async get(nodeName: string): Promise<NodeSummary> {
      const cat = getNodeSeekCategory(nodeName);
      if (cat) {
        return {
          name: cat.name,
          title: cat.title,
          header: cat.header,
          url: `${DEFAULT_API_HOST}/categories/${cat.name}`,
        };
      }
      return {
        name: nodeName,
        title: nodeName,
        url: `${DEFAULT_API_HOST}/categories/${nodeName}`,
      };
    },
  },

  topics: {
    async hot(): Promise<TopicSummary[]> {
      const res = await web.topics.hot(1);
      return res.items;
    },

    async latest(): Promise<TopicSummary[]> {
      const res = await web.topics.recent(1);
      return res.items;
    },

    async get(topicId: number): Promise<TopicDetail> {
      return web.topics.detail(topicId);
    },

    async byNode(nodeName: string): Promise<TopicSummary[]> {
      const res = await web.topics.byNode(nodeName, 1);
      return res.items;
    },

    async byUsername(username: string): Promise<TopicSummary[]> {
      const res = await web.topics.byUsername(username, 1);
      return res.items;
    },
  },

  replies: {
    async list(topicId: number, _options?: { timeoutMs?: number }): Promise<Reply[]> {
      const res = await web.topics.replies(topicId, 1);
      return res.items;
    },
  },

  members: {
    async get(username: string): Promise<Member> {
      return web.members.get(username);
    },
  },
} as const;
