import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { RichContent } from '@/components/RichContent';
import { signatureToMarkdown } from '@/components/rich-content/signature';
import { useDevicePrefs } from '@/store/devicePrefs';
import { useAppTheme } from '@/theme/ThemeProvider';
import { spacing } from '@/theme/tokens';

export function UserSignature({ signature }: { signature?: string | null }) {
  const { showUserSignatures } = useDevicePrefs();
  const { colors } = useAppTheme();
  const markdown = useMemo(() => signatureToMarkdown(signature), [signature]);
  if (!showUserSignatures || !markdown) return null;

  return (
    <View style={[styles.signature, { borderTopColor: colors.divider }]}>
      <RichContent content={markdown} variant="signature" />
    </View>
  );
}

const styles = StyleSheet.create({
  signature: {
    borderTopWidth: StyleSheet.hairlineWidth,
    marginTop: spacing.sm,
    paddingTop: spacing.xs,
  },
});
