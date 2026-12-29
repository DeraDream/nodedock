import * as Haptics from 'expo-haptics';
import React, { useMemo } from 'react';
import { StyleSheet, Text, View, type LayoutChangeEvent, type TextStyle } from 'react-native';
import { EnrichedMarkdownText, type TextContextMenuItem } from 'react-native-enriched-markdown';

import { searchSelectedText } from '@/utils/selectionSearch';

const MENU: TextContextMenuItem[] = [
  {
    text: '搜索',
    icon: 'magnifyingglass',
    onPress: ({ text }) => {
      void Haptics.selectionAsync();
      searchSelectedText(text);
    },
  },
];

/** Keep the original RN title visible; the transparent text layer only handles selection. */
export function SelectableTopicTitle({
  text,
  style,
  onLayout,
}: {
  text: string;
  style: TextStyle[];
  onLayout?: (event: LayoutChangeEvent) => void;
}) {
  const flat = StyleSheet.flatten(style) ?? {};
  // Encode each codepoint so title punctuation cannot be interpreted as Markdown.
  const markdown = useMemo(
    () => Array.from(text, (character) => `&#${character.codePointAt(0)};`).join(''),
    [text],
  );
  const markdownStyle = useMemo(
    () => ({
      paragraph: {
        fontSize: flat.fontSize,
        fontWeight: flat.fontWeight == null ? undefined : String(flat.fontWeight),
        fontFamily: flat.fontFamily,
        lineHeight: flat.lineHeight,
        color: 'rgba(0,0,0,0)',
        marginTop: 0,
        marginBottom: 0,
      },
    }),
    [flat.fontSize, flat.fontWeight, flat.fontFamily, flat.lineHeight],
  );

  return (
    <View>
      <Text onLayout={onLayout} style={style} accessibilityElementsHidden>
        {text}
      </Text>
      <View style={StyleSheet.absoluteFill}>
        <EnrichedMarkdownText
          markdown={markdown}
          markdownStyle={markdownStyle}
          selectable
          allowTrailingMargin={false}
          contextMenuItems={MENU}
        />
      </View>
    </View>
  );
}
