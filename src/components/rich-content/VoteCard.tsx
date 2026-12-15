import Ionicons from '@react-native-vector-icons/ionicons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import React, { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { fetchVoteInfo, submitVote } from '@/api/account';
import { DEFAULT_API_HOST } from '@/api/config';
import { queryKeys } from '@/api/queryKeys';
import { useAuth } from '@/store/AuthProvider';
import { useAppTheme } from '@/theme/ThemeProvider';
import { radius, spacing } from '@/theme/tokens';
import { openExternalUrl } from '@/utils/externalLink';
import { toastError, toastSuccess } from '@/utils/toast';
import type { VoteInfo } from '@/utils/voteMarker';

interface VoteCardProps {
  voteId: number;
  topicId?: number;
}

function topicWebPath(topicId?: number): string {
  return topicId ? `/post-${topicId}-1` : '/';
}

/**
 * 帖子里的投票。能读取到投票数据时直接在 App 里投票；
 * 读取或签名失败（未登录、接口变化等）就退回「去网页参与投票」。
 */
export function VoteCard({ voteId, topicId }: VoteCardProps) {
  const { colors } = useAppTheme();
  const { hasWebSession, accountKey } = useAuth();
  const queryClient = useQueryClient();
  const refererPath = topicWebPath(topicId);
  const queryKey = [...queryKeys.all, 'vote', accountKey, voteId] as const;

  const { data, isLoading, error } = useQuery({
    queryKey,
    queryFn: () => fetchVoteInfo(voteId, refererPath),
    enabled: hasWebSession,
    retry: false,
    staleTime: 60 * 1000,
  });

  const openWeb = () => {
    void Haptics.selectionAsync();
    void openExternalUrl(`${DEFAULT_API_HOST}${refererPath}`);
  };

  if (!hasWebSession || error || (!isLoading && !data)) {
    return (
      <Pressable
        onPress={openWeb}
        accessibilityRole="button"
        style={({ pressed }) => [
          styles.card,
          styles.fallback,
          {
            backgroundColor: colors.surface2,
            borderColor: colors.divider,
            opacity: pressed ? 0.8 : 1,
          },
        ]}
      >
        <Ionicons name="stats-chart-outline" size={20} color={colors.brand} />
        <View style={styles.fallbackText}>
          <Text style={[styles.title, { color: colors.textPrimary }]}>这是一个投票</Text>
          <Text style={[styles.note, { color: colors.textSecondary }]}>
            {hasWebSession ? '暂时无法在 App 内显示，' : '登录后可在 App 内投票，'}去网页参与投票
          </Text>
        </View>
        <Ionicons name="open-outline" size={16} color={colors.textTertiary} />
      </Pressable>
    );
  }

  if (isLoading || !data) {
    return (
      <View
        style={[
          styles.card,
          styles.fallback,
          { backgroundColor: colors.surface2, borderColor: colors.divider },
        ]}
      >
        <ActivityIndicator size="small" color={colors.textSecondary} />
        <Text style={[styles.note, { color: colors.textSecondary }]}>正在加载投票…</Text>
      </View>
    );
  }

  return (
    <VoteBody
      info={data}
      onOpenWeb={openWeb}
      onSubmitted={() => void queryClient.invalidateQueries({ queryKey })}
      refererPath={refererPath}
    />
  );
}

function VoteBody({
  info,
  refererPath,
  onOpenWeb,
  onSubmitted,
}: {
  info: VoteInfo;
  refererPath: string;
  onOpenWeb: () => void;
  onSubmitted: () => void;
}) {
  const { colors } = useAppTheme();
  const [selected, setSelected] = useState<number[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const readOnly = info.locked || info.hasVoted;

  const toggle = (id: number) => {
    if (readOnly || submitting) return;
    void Haptics.selectionAsync();
    setSelected((prev) => {
      if (!info.multiple) return prev[0] === id ? [] : [id];
      return prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
    });
  };

  const handleSubmit = async () => {
    if (selected.length === 0 || submitting) return;
    setSubmitting(true);
    try {
      await submitVote(selected, refererPath);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      toastSuccess('投票成功');
      onSubmitted();
    } catch (err) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      toastError('投票失败，可以去网页投票', err instanceof Error ? err.message : undefined);
    } finally {
      setSubmitting(false);
    }
  };

  const statusText = info.locked
    ? '投票已结束'
    : info.hasVoted
      ? '你已投票'
      : info.multiple
        ? '可多选'
        : '单选';

  return (
    <View style={[styles.card, { backgroundColor: colors.surface2, borderColor: colors.divider }]}>
      <View style={styles.headerRow}>
        <Ionicons name="stats-chart" size={16} color={colors.brand} />
        <Text style={[styles.title, { color: colors.textPrimary, flex: 1 }]} numberOfLines={3}>
          {info.title || '投票'}
        </Text>
        <Text style={[styles.note, { color: colors.textTertiary }]}>{statusText}</Text>
      </View>
      {info.items.map((item) => {
        const isOn = selected.includes(item.id) || item.voted;
        const icon = info.multiple
          ? isOn
            ? 'checkbox'
            : 'square-outline'
          : isOn
            ? 'radio-button-on'
            : 'radio-button-off';
        return (
          <Pressable
            key={item.id}
            onPress={() => toggle(item.id)}
            disabled={readOnly}
            accessibilityRole={info.multiple ? 'checkbox' : 'radio'}
            accessibilityState={{ checked: isOn, disabled: readOnly }}
            style={({ pressed }) => [
              styles.item,
              { backgroundColor: colors.card, opacity: pressed ? 0.75 : 1 },
            ]}
          >
            <Ionicons name={icon} size={18} color={isOn ? colors.brand : colors.textTertiary} />
            <Text style={[styles.itemText, { color: colors.textPrimary }]}>{item.text}</Text>
            {item.count !== undefined ? (
              <Text style={[styles.note, { color: colors.textSecondary }]}>{item.count} 票</Text>
            ) : null}
          </Pressable>
        );
      })}
      <View style={styles.footer}>
        <Pressable onPress={onOpenWeb} hitSlop={8}>
          <Text style={[styles.note, { color: colors.link }]}>在网页中查看</Text>
        </Pressable>
        {!readOnly ? (
          <Pressable
            onPress={() => void handleSubmit()}
            disabled={selected.length === 0 || submitting}
            style={({ pressed }) => [
              styles.submit,
              {
                backgroundColor: selected.length === 0 ? colors.divider : colors.brand,
                opacity: pressed || submitting ? 0.75 : 1,
              },
            ]}
          >
            {submitting ? (
              <ActivityIndicator size="small" color="#fff" />
            ) : (
              <Text style={styles.submitText}>投票</Text>
            )}
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginTop: spacing.md,
    padding: spacing.md,
    borderRadius: radius.card,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    gap: spacing.sm,
  },
  fallback: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  fallbackText: {
    flex: 1,
    gap: 2,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  title: {
    fontSize: 15,
    fontWeight: '600',
  },
  note: {
    fontSize: 12.5,
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    borderRadius: radius.md,
    borderCurve: 'continuous',
  },
  itemText: {
    flex: 1,
    fontSize: 14.5,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 2,
  },
  submit: {
    minWidth: 72,
    height: 32,
    paddingHorizontal: spacing.md,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '600',
  },
});
