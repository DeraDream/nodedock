import {
  BottomSheet,
  Button,
  Group,
  Host,
  NavigationStack,
  RNHostView,
  Toolbar,
  ToolbarItem,
} from '@expo/ui/swift-ui';
import {
  navigationBarTitleDisplayMode,
  navigationTitle,
  preferredColorScheme,
  presentationDetents,
  presentationDragIndicator,
  presentationSizing,
} from '@expo/ui/swift-ui/modifiers';
import { isLiquidGlassAvailable } from 'expo-glass-effect';
import React, { useMemo } from 'react';
import { ScrollView, StyleSheet } from 'react-native';

import { RichContent } from '@/components/RichContent';
import { useAppTheme } from '@/theme/ThemeProvider';
import { spacing } from '@/theme/tokens';

import type { MemberReadmeModalProps } from './MemberReadmeModal';

export function MemberReadmeModal({ visible, readme, onClose }: MemberReadmeModalProps) {
  const { colors } = useAppTheme();
  const colorScheme = colors.isDark ? 'dark' : 'light';
  const sheetModifiers = useMemo(
    () => [
      preferredColorScheme(colorScheme),
      presentationDetents(['large']),
      presentationDragIndicator('visible'),
      presentationSizing('form'),
    ],
    [colorScheme],
  );
  const toolbarModifiers = useMemo(
    () => [navigationTitle('个人介绍'), navigationBarTitleDisplayMode('inline')],
    [],
  );

  return (
    <Host
      colorScheme={colorScheme}
      seedColor={colors.brand}
      pointerEvents="none"
      style={styles.hiddenHost}
    >
      <BottomSheet
        isPresented={visible}
        onIsPresentedChange={(presented) => {
          if (!presented) onClose();
        }}
      >
        <Group modifiers={sheetModifiers}>
          <NavigationStack>
            <Toolbar modifiers={toolbarModifiers}>
              <RNHostView>
                <ScrollView
                  style={{ flex: 1, backgroundColor: colors.canvas }}
                  contentContainerStyle={styles.content}
                >
                  <RichContent content={readme} preview />
                </ScrollView>
              </RNHostView>
              <Toolbar.Content>
                <ToolbarItem placement="topBarLeading">
                  {isLiquidGlassAvailable() ? (
                    <Button role="close" onPress={onClose} />
                  ) : (
                    <Button label="关闭" systemImage="xmark" onPress={onClose} />
                  )}
                </ToolbarItem>
              </Toolbar.Content>
            </Toolbar>
          </NavigationStack>
        </Group>
      </BottomSheet>
    </Host>
  );
}

const styles = StyleSheet.create({
  hiddenHost: { position: 'absolute', width: 0, height: 0 },
  content: { padding: spacing.lg },
});
