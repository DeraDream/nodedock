import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { describeRuling, type RulingAction, type RulingRecord } from '@/api/rulings';
import { openRichContentLink } from '@/components/rich-content/linkHandler';
import { useOpenTopic } from '@/hooks/useOpenTopic';
import { useAppTheme } from '@/theme/ThemeProvider';
import { radius, spacing, typography } from '@/theme/tokens';

function formatTime(value: string): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return value;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function ReasonText({ text, label = '原因' }: { text: string; label?: string }) {
  const [expanded, setExpanded] = useState(false);
  const [truncated, setTruncated] = useState(false);
  const { colors } = useAppTheme();
  const parts = text.split(/(https?:\/\/[^\s<>"“”]+)/g);
  return (
    <View>
      <Text
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={[typography.metadata, styles.reason, styles.reasonMeasure]}
        onTextLayout={(event) => setTruncated(event.nativeEvent.lines.length > 2)}
      >
        {label}：{text}
      </Text>
      <Text
        style={[typography.metadata, styles.reason, { color: colors.textSecondary }]}
        numberOfLines={expanded ? undefined : 2}
      >
        <Text style={{ color: colors.textTertiary }}>{label}：</Text>
        {parts.map((part, index) =>
          /^https?:\/\//.test(part)
            ? (() => {
                const match = /^(.*?)([.,!?;:，。；！？）】]*)$/.exec(part);
                const url = match?.[1] ?? part;
                const suffix = match?.[2] ?? '';
                return (
                  <Text key={index}>
                    <Text style={{ color: colors.link }} onPress={() => openRichContentLink(url)}>
                      {url}
                    </Text>
                    {suffix}
                  </Text>
                );
              })()
            : part,
        )}
      </Text>
      {truncated ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => setExpanded((previous) => !previous)}
          hitSlop={6}
        >
          <Text style={[typography.metadata, { color: colors.link }]}>
            {expanded ? '收起' : '展开'}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function RulingRow({
  item,
  suppliedDetails,
}: {
  item: RulingRecord;
  suppliedDetails?: { actions: RulingAction[]; reason: string; extra: string | null };
}) {
  const { colors, viewMode } = useAppTheme();
  const openTopic = useOpenTopic();
  const parsedDetails = useMemo(() => describeRuling(item.request), [item.request]);
  const details = suppliedDetails ?? parsedDetails;
  const hasPost = Number.isSafeInteger(item.post_id) && item.post_id > 0;
  const hasFloor = Number.isSafeInteger(item.floor_index) && item.floor_index > 0;
  const openMember = (username: string, uid: number) => {
    if (username.trim())
      router.push({
        pathname: '/member/[username]',
        params: { username, ...(uid > 0 ? { uid: String(uid) } : {}) },
      });
  };
  return (
    <View
      style={[
        styles.row,
        viewMode === 'card' ? styles.card : styles.classic,
        { backgroundColor: colors.card, borderColor: colors.divider },
      ]}
    >
      <View style={styles.top}>
        <Text
          style={[typography.body, styles.target, { color: colors.textPrimary }]}
          numberOfLines={2}
        >
          <Text
            accessibilityRole="link"
            style={[styles.link, { color: colors.link }]}
            onPress={() => openMember(item.target_member_name, item.target_member_id)}
          >
            @{item.target_member_name}
          </Text>
          {hasPost ? (
            <>
              {' '}
              的{' '}
              <Text
                accessibilityRole="link"
                style={[styles.link, { color: colors.link }]}
                onPress={() => openTopic(item.post_id, { floor: hasFloor ? item.floor_index : 0 })}
              >
                {hasFloor ? `评论 #${item.floor_index}` : '帖子'}
              </Text>
            </>
          ) : null}
        </Text>
        <Text style={[typography.metadata, { color: colors.textTertiary }]}>#{item.id}</Text>
      </View>
      {details.actions.length ? (
        <View style={styles.actions}>
          {details.actions.map((action, index) => {
            const color =
              action.kind === 'negative'
                ? colors.alert
                : action.kind === 'positive'
                  ? colors.brand
                  : colors.textSecondary;
            return (
              <View
                key={index}
                style={[
                  styles.actionPill,
                  { backgroundColor: action.kind === 'neutral' ? colors.surface2 : `${color}18` },
                ]}
              >
                <Text style={[typography.metadata, styles.actionText, { color }]}>
                  {action.text}
                </Text>
              </View>
            );
          })}
        </View>
      ) : null}
      {details.reason ? <ReasonText key={item.id} text={details.reason} /> : null}
      {details.extra ? (
        <ReasonText key={`extra-${item.id}`} label="其他字段" text={details.extra} />
      ) : null}
      {!details.actions.length && !details.reason && !details.extra ? (
        <Text style={[typography.metadata, { color: colors.textTertiary }]}>无可显示的动作</Text>
      ) : null}
      <Text style={[typography.metadata, styles.footer, { color: colors.textTertiary }]}>
        管理员{' '}
        <Text
          accessibilityRole="link"
          style={[styles.link, { color: colors.link }]}
          onPress={() => openMember(item.admin_member_name, item.admin_member_id)}
        >
          {item.admin_member_name}
        </Text>{' '}
        · {formatTime(item.created_at)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { gap: 7, paddingHorizontal: 12, paddingVertical: 11 },
  card: {
    marginHorizontal: spacing.md,
    marginVertical: 4,
    borderRadius: radius.card,
    borderWidth: StyleSheet.hairlineWidth,
  },
  classic: { borderBottomWidth: StyleSheet.hairlineWidth },
  top: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  target: { flex: 1, fontWeight: '600' },
  link: { fontWeight: '600' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  actionPill: { borderRadius: 6, paddingHorizontal: 7, paddingVertical: 3, maxWidth: '100%' },
  actionText: { fontWeight: '600' },
  footer: { marginTop: 1 },
  reason: { lineHeight: 19 },
  reasonMeasure: { position: 'absolute', width: '100%', opacity: 0 },
});
