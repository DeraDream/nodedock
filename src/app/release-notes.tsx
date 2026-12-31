import Ionicons from '@react-native-vector-icons/ionicons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { router, usePreventRemove } from 'expo-router';
import React, { useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import releaseNotes from '@/data/release-notes.generated.json';
import { STORAGE_KEYS } from '@/store/storage';
import { useAppTheme } from '@/theme/ThemeProvider';
import { radius, spacing } from '@/theme/tokens';
import { parseReleaseNotes, releaseNotesForVersion } from '@/utils/releaseNotes';
import { toastError } from '@/utils/toast';

const RELEASES = parseReleaseNotes(releaseNotes);

export default function ReleaseNotesScreen() {
  const { colors, typography } = useAppTheme();
  const insets = useSafeAreaInsets();
  const version = Constants.expoConfig?.version ?? '';
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const disableClosePrevention = usePreventRemove(true, () => {});
  const entries = useMemo(() => releaseNotesForVersion(RELEASES, version), [version]);
  const current = entries.find((entry) => entry.version === version);
  const history = entries.filter((entry) => entry.version !== version);

  const dismiss = async () => {
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    try {
      await AsyncStorage.setItem(`${STORAGE_KEYS.RELEASE_NOTES_SEEN_VERSION}:${version}`, '1');
    } catch {
      toastError('无法保存阅读状态', '下次启动时可能再次显示更新说明');
    }
    disableClosePrevention();
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };

  return (
    <View style={[styles.screen, { backgroundColor: colors.card, paddingBottom: insets.bottom }]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator
        indicatorStyle={colors.isDark ? 'white' : 'black'}
      >
        <View style={styles.hero}>
          <View style={[styles.heroIcon, { backgroundColor: colors.surface2 }]}>
            <Ionicons name="sparkles-outline" size={23} color={colors.brand} />
          </View>
          <View style={styles.heroText}>
            <Text style={[typography.metadata, styles.eyebrow, { color: colors.textTertiary }]}>
              NODEDOCK · 版本更新
            </Text>
            <Text
              accessibilityRole="header"
              style={[typography.largeTitle, styles.heading, { color: colors.textPrimary }]}
            >
              本次更新
            </Text>
          </View>
          <View style={[styles.versionBadge, { backgroundColor: colors.surface2 }]}>
            <Text
              style={[
                typography.metadata,
                styles.versionBadgeText,
                { color: colors.textSecondary },
              ]}
            >
              v{version}
            </Text>
          </View>
        </View>
        <View style={[styles.heroDivider, { backgroundColor: colors.divider }]} />
        {current ? (
          <ReleaseVersion version={current} current />
        ) : (
          <Text style={[typography.body, { color: colors.textSecondary }]}>
            当前版本暂无更新说明。
          </Text>
        )}
        {history.length > 0 ? (
          <View style={[styles.history, { borderTopColor: colors.divider }]}>
            <View style={styles.historyHeader}>
              <Text
                accessibilityRole="header"
                style={[typography.navTitle, styles.historyHeading, { color: colors.textPrimary }]}
              >
                历史版本
              </Text>
              <Text style={[typography.metadata, { color: colors.textTertiary }]}>往期更新</Text>
            </View>
            {history.map((entry, index) => (
              <ReleaseVersion key={entry.version} version={entry} separated={index > 0} />
            ))}
          </View>
        ) : null}
      </ScrollView>
      <View style={[styles.footer, { borderTopColor: colors.divider }]}>
        <Pressable
          accessibilityRole="button"
          onPress={() => void dismiss()}
          disabled={saving}
          style={({ pressed }) => [
            styles.button,
            { backgroundColor: colors.brand, opacity: pressed || saving ? 0.8 : 1 },
          ]}
        >
          <Text style={[typography.button, styles.buttonText]}>知道了</Text>
        </Pressable>
      </View>
    </View>
  );
}

function ReleaseVersion({
  version,
  current = false,
  separated = false,
}: {
  version: (typeof RELEASES)[number];
  current?: boolean;
  separated?: boolean;
}) {
  const { colors, typography, fontScale } = useAppTheme();
  return (
    <View
      style={[
        styles.version,
        separated && {
          borderTopWidth: StyleSheet.hairlineWidth,
          borderTopColor: colors.divider,
          paddingTop: spacing.xl,
        },
      ]}
    >
      {!current ? (
        <Text
          accessibilityRole="header"
          style={[typography.metadata, styles.versionText, { color: colors.textSecondary }]}
        >
          v{version.version}
        </Text>
      ) : null}
      {version.sections.map((section, sectionIndex) => (
        <View key={`${section.title}-${sectionIndex}`} style={styles.section}>
          <Text
            accessibilityRole="header"
            style={[typography.metadata, styles.sectionTitle, { color: colors.brand }]}
          >
            {section.title}
          </Text>
          {section.items.map((item, index) => (
            <View key={`${index}-${item.title}`} style={styles.item}>
              <View style={[styles.itemIcon, { backgroundColor: colors.surface2 }]}>
                <Ionicons
                  name={
                    section.title.startsWith('修复')
                      ? 'construct-outline'
                      : section.title.startsWith('新增')
                        ? 'sparkles-outline'
                        : 'list-outline'
                  }
                  size={16}
                  color={colors.brand}
                />
              </View>
              <View style={styles.itemBody}>
                {item.title ? (
                  <Text style={[typography.body, styles.itemTitle, { color: colors.textPrimary }]}>
                    {item.title}
                  </Text>
                ) : null}
                {item.description ? (
                  <Text
                    style={[
                      typography.body,
                      {
                        fontSize: 14 * fontScale,
                        lineHeight: 21 * fontScale,
                        color: item.title ? colors.textSecondary : colors.textPrimary,
                      },
                    ]}
                  >
                    {item.description}
                  </Text>
                ) : null}
              </View>
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  scroll: { paddingHorizontal: spacing.xl, paddingTop: spacing.xxl, paddingBottom: spacing.xl },
  hero: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  heroIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroText: { flex: 1, gap: 2 },
  eyebrow: { fontWeight: '600' },
  heading: { fontWeight: '700' },
  versionBadge: { borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 5 },
  versionBadgeText: { fontWeight: '600', fontVariant: ['tabular-nums'] },
  heroDivider: {
    height: StyleSheet.hairlineWidth,
    marginTop: spacing.xl,
    marginBottom: spacing.xl,
  },
  version: { gap: spacing.lg, paddingBottom: spacing.xl },
  versionText: { fontWeight: '700', fontVariant: ['tabular-nums'] },
  section: { gap: spacing.lg },
  sectionTitle: { fontWeight: '700' },
  item: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  itemIcon: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemBody: { flex: 1, gap: 3, paddingTop: 3 },
  itemTitle: { fontWeight: '600' },
  history: {
    borderTopWidth: StyleSheet.hairlineWidth,
    marginTop: spacing.sm,
    paddingTop: spacing.xl,
  },
  historyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    marginBottom: spacing.xl,
  },
  historyHeading: { fontWeight: '700' },
  footer: {
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  button: {
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
    padding: spacing.sm,
  },
  buttonText: { color: '#FFFFFF', fontWeight: '600' },
});
