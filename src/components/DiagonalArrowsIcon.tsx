import Ionicons from '@react-native-vector-icons/ionicons';
import { SymbolView } from 'expo-symbols';
import React from 'react';
import { Platform, StyleSheet, View } from 'react-native';

/** Two diagonal arrows: outwards for expanding, inwards for collapsing. */
export function DiagonalArrowsIcon({
  direction,
  color,
  size = 19,
}: {
  direction: 'out' | 'in';
  color: string;
  size?: number;
}) {
  if (Platform.OS === 'ios') {
    return (
      <SymbolView
        name={
          direction === 'out'
            ? 'arrow.up.right.and.arrow.down.left'
            : 'arrow.down.left.and.arrow.up.right'
        }
        size={size}
        tintColor={color}
      />
    );
  }
  const arrowSize = Math.round(size * 0.65);
  return (
    <View style={{ width: size, height: size }} pointerEvents="none">
      <Ionicons
        name="arrow-forward-outline"
        size={arrowSize}
        color={color}
        style={[
          styles.upper,
          { transform: [{ rotate: direction === 'out' ? '-45deg' : '135deg' }] },
        ]}
      />
      <Ionicons
        name="arrow-forward-outline"
        size={arrowSize}
        color={color}
        style={[
          styles.lower,
          { transform: [{ rotate: direction === 'out' ? '135deg' : '-45deg' }] },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  upper: { position: 'absolute', right: 0, top: 0 },
  lower: { position: 'absolute', left: 0, bottom: 0 },
});
