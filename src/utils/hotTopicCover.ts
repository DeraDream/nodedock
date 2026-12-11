import type Ionicons from '@react-native-vector-icons/ionicons';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { Platform } from 'react-native';

import { DEFAULT_API_HOST, topics, queryKeys, type TopicDetail, type TopicSummary } from '@/api';
import { isNodeSeekStickerUrl } from '@/utils/nodeseekImage';

type IoniconName = React.ComponentProps<typeof Ionicons>['name'];

export interface HotTopicPosterTheme {
  gradientCss: string;
  baseColor: string;
  orbPrimaryColor: string;
  orbSecondaryColor: string;
  orbVariant: 0 | 1 | 2 | 3;
  watermarkIcon: IoniconName;
}

interface BoardPalette {
  stopsSets: readonly [readonly [string, string, string], readonly [string, string, string]];
  orbPrimary: string;
  orbSecondary: string;
  icon: IoniconName;
}

const BOARD_PALETTES: Record<string, BoardPalette> = {
  daily: {
    stopsSets: [
      ['#1E293B', '#274060', '#1B4965'],
      ['#232946', '#33415C', '#1D3557'],
    ],
    orbPrimary: 'rgba(96, 165, 250, 0.34)',
    orbSecondary: 'rgba(56, 189, 248, 0.24)',
    icon: 'chatbubbles-outline',
  },
  tech: {
    stopsSets: [
      ['#0F172A', '#1E3A8A', '#0F4C81'],
      ['#111827', '#1D4ED8', '#0E7490'],
    ],
    orbPrimary: 'rgba(56, 189, 248, 0.36)',
    orbSecondary: 'rgba(99, 102, 241, 0.28)',
    icon: 'terminal-outline',
  },
  info: {
    stopsSets: [
      ['#3B1D38', '#6D28D9', '#2563EB'],
      ['#311042', '#7C2D12', '#9A3412'],
    ],
    orbPrimary: 'rgba(251, 146, 60, 0.35)',
    orbSecondary: 'rgba(192, 132, 252, 0.28)',
    icon: 'megaphone-outline',
  },
  review: {
    stopsSets: [
      ['#062C30', '#0F766E', '#155E75'],
      ['#0D2818', '#047857', '#0E7490'],
    ],
    orbPrimary: 'rgba(45, 212, 191, 0.34)',
    orbSecondary: 'rgba(52, 211, 153, 0.26)',
    icon: 'speedometer-outline',
  },
  trade: {
    stopsSets: [
      ['#3B2110', '#78350F', '#92400E'],
      ['#2C1810', '#6B3410', '#854D0E'],
    ],
    orbPrimary: 'rgba(251, 191, 36, 0.34)',
    orbSecondary: 'rgba(245, 158, 11, 0.24)',
    icon: 'pricetag-outline',
  },
  carpool: {
    stopsSets: [
      ['#1E1B4B', '#3730A3', '#0F766E'],
      ['#172554', '#4338CA', '#1D4ED8'],
    ],
    orbPrimary: 'rgba(129, 140, 248, 0.36)',
    orbSecondary: 'rgba(45, 212, 191, 0.26)',
    icon: 'car-sport-outline',
  },
  dev: {
    stopsSets: [
      ['#18181B', '#312E81', '#4C1D95'],
      ['#090D16', '#1E293B', '#4338CA'],
    ],
    orbPrimary: 'rgba(167, 139, 250, 0.36)',
    orbSecondary: 'rgba(56, 189, 248, 0.26)',
    icon: 'code-slash-outline',
  },
  award: {
    stopsSets: [
      ['#3F1D2B', '#881337', '#9A3412'],
      ['#3B182F', '#7C2D12', '#B45309'],
    ],
    orbPrimary: 'rgba(251, 191, 36, 0.38)',
    orbSecondary: 'rgba(251, 113, 133, 0.28)',
    icon: 'trophy-outline',
  },
  promotion: {
    stopsSets: [
      ['#2E1065', '#581C87', '#831843'],
      ['#3B0764', '#6B21A8', '#9D174D'],
    ],
    orbPrimary: 'rgba(244, 114, 182, 0.34)',
    orbSecondary: 'rgba(192, 132, 252, 0.28)',
    icon: 'sparkles-outline',
  },
  life: {
    stopsSets: [
      ['#1F2937', '#3F6212', '#115E59'],
      ['#292524', '#57534E', '#0F766E'],
    ],
    orbPrimary: 'rgba(163, 230, 53, 0.28)',
    orbSecondary: 'rgba(94, 234, 212, 0.24)',
    icon: 'Sunny-outline' as IoniconName,
  },
  'photo-share': {
    stopsSets: [
      ['#1F1638', '#4C1D95', '#0E7490'],
      ['#1E1B4B', '#701A75', '#155E75'],
    ],
    orbPrimary: 'rgba(232, 121, 249, 0.34)',
    orbSecondary: 'rgba(56, 189, 248, 0.28)',
    icon: 'camera-outline',
  },
  expose: {
    stopsSets: [
      ['#3B0D11', '#7F1D1D', '#450A0A'],
      ['#2A0A12', '#881337', '#7C2D12'],
    ],
    orbPrimary: 'rgba(248, 113, 113, 0.34)',
    orbSecondary: 'rgba(251, 146, 60, 0.24)',
    icon: 'warning-outline',
  },
  inside: {
    stopsSets: [
      ['#111827', '#1F2937', '#334155'],
      ['#0F172A', '#312E81', '#1E293B'],
    ],
    orbPrimary: 'rgba(148, 163, 184, 0.30)',
    orbSecondary: 'rgba(129, 140, 248, 0.24)',
    icon: 'lock-closed-outline',
  },
  sandbox: {
    stopsSets: [
      ['#1E293B', '#334155', '#475569'],
      ['#18181B', '#27272A', '#3F3F46'],
    ],
    orbPrimary: 'rgba(148, 163, 184, 0.30)',
    orbSecondary: 'rgba(56, 189, 248, 0.22)',
    icon: 'cube-outline',
  },
};

// Fix case-sensitive icon name for `life`
BOARD_PALETTES.life.icon = 'sunny-outline';

const ANGLES = [128, 142, 155, 118] as const;

export function getHotTopicPosterTheme(topic: TopicSummary): HotTopicPosterTheme {
  const rawSlug = (topic.node?.name ?? 'daily').toLowerCase();
  const palette = BOARD_PALETTES[rawSlug] ?? BOARD_PALETTES.daily;
  const hash = Math.abs(Number(topic.id) || 0);
  const stops = palette.stopsSets[hash % 2];
  const angle = ANGLES[hash % ANGLES.length];
  const orbVariant = ((hash >> 1) % 4) as 0 | 1 | 2 | 3;

  return {
    gradientCss: `linear-gradient(${angle}deg, ${stops[0]} 0%, ${stops[1]} 52%, ${stops[2]} 100%)`,
    baseColor: stops[0],
    orbPrimaryColor: palette.orbPrimary,
    orbSecondaryColor: palette.orbSecondary,
    orbVariant,
    watermarkIcon: palette.icon,
  };
}

function normalizeCandidateImageUrl(raw: string): string | null {
  let trimmed = raw.trim().replace(/^<|>$/g, '');
  if (!trimmed) return null;

  // Strip optional Markdown image title: `https://.../a.png "title"`
  const whitespaceIdx = trimmed.search(/\s+/);
  if (whitespaceIdx > 0) {
    trimmed = trimmed.slice(0, whitespaceIdx);
  }

  if (trimmed.startsWith('//')) {
    trimmed = `https:${trimmed}`;
  } else if (trimmed.startsWith('/')) {
    trimmed = `${DEFAULT_API_HOST}${trimmed}`;
  }

  if (Platform.OS === 'ios') {
    if (!/^https:\/\//i.test(trimmed)) return null;
  } else if (!/^https?:\/\//i.test(trimmed)) {
    return null;
  }

  return trimmed;
}

function isSuitableCoverImageUrl(url: string): boolean {
  if (!url || isNodeSeekStickerUrl(url)) return false;

  const lower = url.toLowerCase();
  // Exclude avatars, vector benchmark charts, tiny status shields, favicons & emojis
  if (
    lower.includes('/avatar/') ||
    lower.includes('/static/image/') ||
    lower.includes('report.check.place') ||
    lower.includes('img.shields.io') ||
    lower.includes('badgen.net') ||
    lower.includes('visitor-badge') ||
    lower.includes('twemoji') ||
    lower.includes('favicon') ||
    /\.svg(?:[?#]|$)/i.test(lower) ||
    /\.ico(?:[?#]|$)/i.test(lower)
  ) {
    return false;
  }

  return true;
}

/**
 * 从帖子正文（Markdown 或已渲染 HTML）提取第一张适合作为「今日热议」封面的真实配图。
 * 自动过滤 NodeSeek 表情包、头像、SVG 跑分表及微型徽章。
 */
export function extractCoverImageFromTopicDetail(
  detail?: Pick<TopicDetail, 'content' | 'contentRendered'> | null,
): string | null {
  if (!detail) return null;

  if (detail.content) {
    // Strip fenced code blocks before scanning Markdown images
    const strippedMd = detail.content.replace(/```[\s\S]*?```|~~~[\s\S]*?~~~/g, '');
    const mdImgRegex = /!\[[^\]]*]\(([^)\n]+)\)/g;
    let match: RegExpExecArray | null;
    while ((match = mdImgRegex.exec(strippedMd)) !== null) {
      const normalized = normalizeCandidateImageUrl(match[1]);
      if (normalized && isSuitableCoverImageUrl(normalized)) {
        return normalized;
      }
    }
  }

  if (detail.contentRendered) {
    const htmlImgRegex = /<img\b[^>]*\bsrc\s*=\s*(?:"([^"]+)"|'([^']+)')[^>]*>/gi;
    let match: RegExpExecArray | null;
    while ((match = htmlImgRegex.exec(detail.contentRendered)) !== null) {
      const rawSrc = match[1] ?? match[2] ?? '';
      const normalized = normalizeCandidateImageUrl(rawSrc);
      if (normalized && isSuitableCoverImageUrl(normalized)) {
        return normalized;
      }
    }
  }

  return null;
}

const COVER_CACHE_TTL_MS = 20 * 60 * 1000;
const coverMemoryCache = new Map<number, { uri: string | null; expiresAt: number }>();
const inflightCoverLookups = new Map<number, Promise<string | null>>();

function getCachedCover(topicId: number): { hit: boolean; uri: string | null } {
  const entry = coverMemoryCache.get(topicId);
  if (!entry) return { hit: false, uri: null };
  if (entry.expiresAt < Date.now()) {
    coverMemoryCache.delete(topicId);
    return { hit: false, uri: null };
  }
  return { hit: true, uri: entry.uri };
}

function setCachedCover(topicId: number, uri: string | null) {
  coverMemoryCache.set(topicId, {
    uri,
    expiresAt: Date.now() + COVER_CACHE_TTL_MS,
  });
}

/**
 * 为「今日热议」列表异步提取各热帖的首张正文配图（带内存缓存 + 并发节流 + 详情页缓存预热）。
 */
export function useHotTopicCovers(
  hotTopics: readonly TopicSummary[],
  enabled: boolean,
): Record<number, string | undefined> {
  const queryClient = useQueryClient();
  const [version, setVersion] = useState(0);

  const topicIdsKey = useMemo(
    () => (enabled ? hotTopics.map((t) => t.id).join(',') : ''),
    [enabled, hotTopics],
  );

  useEffect(() => {
    if (!enabled || hotTopics.length === 0) return;

    let cancelled = false;
    const queue: number[] = [];

    for (const item of hotTopics) {
      const cached = getCachedCover(item.id);
      if (cached.hit) continue;

      // Check if TopicSummary itself (e.g. from RSS) or React Query cache already has content
      if (item.content || item.contentRendered) {
        setCachedCover(item.id, extractCoverImageFromTopicDetail(item));
        continue;
      }

      const cachedDetail = queryClient.getQueryData<TopicDetail>(queryKeys.topic(item.id));
      if (cachedDetail) {
        setCachedCover(item.id, extractCoverImageFromTopicDetail(cachedDetail));
        continue;
      }

      queue.push(item.id);
    }

    if (queue.length === 0) {
      setVersion((v) => v + 1);
      return;
    }

    const fetchOne = async (topicId: number): Promise<void> => {
      let lookup = inflightCoverLookups.get(topicId);
      if (!lookup) {
        const createdLookup: Promise<string | null> = topics
          .get(topicId)
          .then((detail) => {
            queryClient.setQueryData(queryKeys.topic(topicId), detail);
            const cover = extractCoverImageFromTopicDetail(detail);
            setCachedCover(topicId, cover);
            return cover;
          })
          .catch(() => {
            // Short negative cache (2 min) on network/rate-limit failure so we don't hammer NodeSeek
            coverMemoryCache.set(topicId, {
              uri: null,
              expiresAt: Date.now() + 2 * 60 * 1000,
            });
            return null;
          })
          .finally(() => {
            inflightCoverLookups.delete(topicId);
          });
        inflightCoverLookups.set(topicId, createdLookup);
        lookup = createdLookup;
      }

      const found = await lookup;
      if (!cancelled && found) {
        setVersion((v) => v + 1);
      }
    };

    // Gentle 2-worker pool so we never spike requests
    const CONCURRENCY = 2;
    let cursor = 0;
    const runWorker = async () => {
      while (!cancelled && cursor < queue.length) {
        const nextId = queue[cursor];
        cursor += 1;
        await fetchOne(nextId);
      }
    };

    const workers = Array.from({ length: Math.min(CONCURRENCY, queue.length) }, () => runWorker());
    void Promise.all(workers);

    return () => {
      cancelled = true;
    };
  }, [enabled, hotTopics, queryClient, topicIdsKey]);

  return useMemo(() => {
    void version;
    if (!enabled) return {};
    const result: Record<number, string | undefined> = {};
    for (const item of hotTopics) {
      const cached = getCachedCover(item.id);
      if (cached.hit && cached.uri) {
        result[item.id] = cached.uri;
      }
    }
    return result;
  }, [enabled, hotTopics, version]);
}
