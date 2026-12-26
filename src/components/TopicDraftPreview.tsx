import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AvatarImage } from '@/components/AvatarImage';
import { RichContent } from '@/components/RichContent';
import { UserMetaBadges } from '@/components/UserMetaBadges';
import { styles } from '@/components/topic-detail/styles';
import { useAuth } from '@/store/AuthProvider';
import { useAppTheme } from '@/theme/ThemeProvider';
import { spacing } from '@/theme/tokens';

interface TopicDraftPreviewProps {
  title: string;
  content: string;
  nodeTitle: string;
  syntax: 'default' | 'markdown';
}

export function TopicDraftPreview({ title, content, nodeTitle, syntax }: TopicDraftPreviewProps) {
  const { colors, typography, viewMode } = useAppTheme();
  const { webSession } = useAuth();
  const insets = useSafeAreaInsets();
  const isCard = viewMode === 'card';
  const heading = title.trim();

  return (
    <ScrollView
      accessibilityViewIsModal
      style={[StyleSheet.absoluteFill, { backgroundColor: isCard ? colors.canvas : colors.card }]}
      contentContainerStyle={{ paddingBottom: insets.bottom + spacing.xl }}
    >
      <View
        style={[
          styles.topicHeader,
          isCard ? styles.topicCard : styles.classicTopicHeader,
          { backgroundColor: colors.card },
        ]}
      >
        <View style={styles.authorRow}>
          <AvatarImage
            uri={webSession?.avatar}
            style={[styles.avatar, { backgroundColor: colors.surface2 }]}
          />
          <View style={styles.authorMeta}>
            <View style={styles.authorNameRow}>
              <Text style={[typography.username, { color: colors.textPrimary }]}>
                {webSession?.username ?? '我'}
              </Text>
              <UserMetaBadges username={webSession?.username} fetchEnabled={false} />
            </View>
          </View>
          <View style={[styles.nodePill, { backgroundColor: colors.surface2 }]}>
            <Text style={[typography.nodePill, { color: colors.textPrimary }]}>{nodeTitle}</Text>
          </View>
        </View>
        <Text
          selectable
          style={[
            typography.largeTitle,
            styles.title,
            { color: heading ? colors.textPrimary : colors.textTertiary },
          ]}
        >
          {heading || '尚未填写标题'}
        </Text>
        {!content.trim() ? (
          <Text style={[typography.body, { color: colors.textTertiary }]}>暂无正文</Text>
        ) : syntax === 'markdown' ? (
          <RichContent content={content} preview />
        ) : (
          <Text selectable style={[typography.body, { color: colors.textPrimary }]}>
            {content}
          </Text>
        )}
      </View>
    </ScrollView>
  );
}
