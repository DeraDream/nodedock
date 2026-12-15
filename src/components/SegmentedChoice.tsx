import { Host, Picker, Text } from '@expo/ui/swift-ui';
import { pickerStyle, tag } from '@expo/ui/swift-ui/modifiers';
import * as Haptics from 'expo-haptics';
import React from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { FilterPills, type FilterPillOption } from '@/components/FilterPills';
import { spacing } from '@/theme/tokens';

/** 分段选择：iOS 用系统分段控件（SwiftUI Picker segmented），其他平台用胶囊按钮。 */
export function SegmentedChoice({
  options,
  selectedKey,
  onSelect,
}: {
  options: FilterPillOption[];
  selectedKey: string;
  onSelect: (key: string) => void;
}) {
  if (Platform.OS !== 'ios') {
    return <FilterPills options={options} selectedKey={selectedKey} onSelect={onSelect} />;
  }
  return (
    <View style={styles.wrap}>
      <Host matchContents={{ vertical: true }} style={styles.host}>
        <Picker
          selection={selectedKey}
          onSelectionChange={(next: string) => {
            void Haptics.selectionAsync();
            onSelect(next);
          }}
          modifiers={[pickerStyle('segmented')]}
        >
          {options.map((option) => (
            <Text key={option.key} modifiers={[tag(option.key)]}>
              {option.label}
            </Text>
          ))}
        </Picker>
      </Host>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  host: {
    width: '100%',
  },
});
