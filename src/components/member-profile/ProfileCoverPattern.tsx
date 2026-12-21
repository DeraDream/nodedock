import Ionicons from '@react-native-vector-icons/ionicons';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import React from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { DrumstickIcon } from '@/components/DrumstickIcon';

interface PatternGlyph {
  /** Horizontal offset in pt relative to horizontal center (50%) */
  dx: number;
  /** Vertical offset in pt relative to avatar center */
  dy: number;
  size: number;
  opacity: number;
  rotateDeg: string;
  sfSymbol?: SFSymbol;
  ionicon?: React.ComponentProps<typeof Ionicons>['name'];
  drumstick?: boolean;
}

/**
 * Concentric elliptical background pattern inspired by Telegram iOS profile covers,
 * using NodeSeek geek & community motifs (servers, terminals, CPUs, clouds, drumsticks, sparkles).
 * Inner ring is brighter and larger; middle and outer rings fade progressively toward the edges.
 */
const PATTERN_GLYPHS: readonly PatternGlyph[] = [
  // Inner ring (6 items — closest to the 84pt avatar, clearest)
  {
    dx: -76,
    dy: -24,
    size: 19,
    opacity: 0.24,
    rotateDeg: '-12deg',
    sfSymbol: 'terminal.fill',
    ionicon: 'terminal',
  },
  {
    dx: 76,
    dy: -24,
    size: 19,
    opacity: 0.24,
    rotateDeg: '12deg',
    sfSymbol: 'server.rack',
    ionicon: 'server',
  },
  {
    dx: -84,
    dy: 22,
    size: 18,
    opacity: 0.22,
    rotateDeg: '10deg',
    drumstick: true,
  },
  {
    dx: 84,
    dy: 22,
    size: 18,
    opacity: 0.22,
    rotateDeg: '-10deg',
    sfSymbol: 'sparkles',
    ionicon: 'sparkles',
  },
  {
    dx: -44,
    dy: -56,
    size: 16,
    opacity: 0.2,
    rotateDeg: '-8deg',
    sfSymbol: 'bolt.fill',
    ionicon: 'flash',
  },
  {
    dx: 44,
    dy: -56,
    size: 16,
    opacity: 0.2,
    rotateDeg: '8deg',
    sfSymbol: 'cpu',
    ionicon: 'hardware-chip',
  },

  // Middle ring (6 items — medium size & opacity)
  {
    dx: -124,
    dy: -48,
    size: 16,
    opacity: 0.15,
    rotateDeg: '14deg',
    sfSymbol: 'icloud.fill',
    ionicon: 'cloud',
  },
  {
    dx: 124,
    dy: -48,
    size: 16,
    opacity: 0.15,
    rotateDeg: '-14deg',
    sfSymbol: 'network',
    ionicon: 'globe-outline',
  },
  {
    dx: -134,
    dy: 4,
    size: 16,
    opacity: 0.15,
    rotateDeg: '-10deg',
    sfSymbol: 'chevron.left.forwardslash.chevron.right',
    ionicon: 'code-slash',
  },
  {
    dx: 134,
    dy: 4,
    size: 16,
    opacity: 0.15,
    rotateDeg: '10deg',
    drumstick: true,
  },
  {
    dx: -112,
    dy: 52,
    size: 15,
    opacity: 0.13,
    rotateDeg: '8deg',
    sfSymbol: 'lock.shield.fill',
    ionicon: 'shield-checkmark',
  },
  {
    dx: 112,
    dy: 52,
    size: 15,
    opacity: 0.13,
    rotateDeg: '-8deg',
    sfSymbol: 'antenna.radiowaves.left.and.right',
    ionicon: 'radio-outline',
  },

  // Outer ring (6 items — subtle ambient edge fade)
  {
    dx: 0,
    dy: -68,
    size: 14,
    opacity: 0.12,
    rotateDeg: '0deg',
    sfSymbol: 'sparkles',
    ionicon: 'sparkles',
  },
  {
    dx: -92,
    dy: -76,
    size: 13.5,
    opacity: 0.09,
    rotateDeg: '-16deg',
    sfSymbol: 'cpu',
    ionicon: 'hardware-chip',
  },
  {
    dx: 92,
    dy: -76,
    size: 13.5,
    opacity: 0.09,
    rotateDeg: '16deg',
    sfSymbol: 'bolt.fill',
    ionicon: 'flash',
  },
  {
    dx: -168,
    dy: -24,
    size: 13.5,
    opacity: 0.08,
    rotateDeg: '-12deg',
    sfSymbol: 'server.rack',
    ionicon: 'server',
  },
  {
    dx: 168,
    dy: -24,
    size: 13.5,
    opacity: 0.08,
    rotateDeg: '12deg',
    sfSymbol: 'terminal.fill',
    ionicon: 'terminal',
  },
  {
    dx: -164,
    dy: 36,
    size: 13,
    opacity: 0.07,
    rotateDeg: '15deg',
    sfSymbol: 'icloud.fill',
    ionicon: 'cloud',
  },
  {
    dx: 164,
    dy: 36,
    size: 13,
    opacity: 0.07,
    rotateDeg: '-15deg',
    sfSymbol: 'sparkles',
    ionicon: 'sparkles',
  },
];

export interface ProfileCoverPatternProps {
  /** Y coordinate in pt of the avatar center from the top of the cover card */
  avatarCenterY: number;
}

export const ProfileCoverPattern = React.memo(function ProfileCoverPattern({
  avatarCenterY,
}: ProfileCoverPatternProps) {
  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={StyleSheet.absoluteFill}
    >
      {PATTERN_GLYPHS.map((glyph, idx) => {
        const half = glyph.size / 2;
        return (
          <View
            key={idx}
            style={[
              styles.glyphSlot,
              {
                top: avatarCenterY + glyph.dy - half,
                marginLeft: glyph.dx - half,
                width: glyph.size,
                height: glyph.size,
                opacity: glyph.opacity,
                transform: [{ rotate: glyph.rotateDeg }],
              },
            ]}
          >
            {glyph.drumstick ? (
              <DrumstickIcon size={glyph.size} color="#FFFFFF" />
            ) : Platform.OS === 'ios' && glyph.sfSymbol ? (
              <SymbolView name={glyph.sfSymbol} size={glyph.size} tintColor="#FFFFFF" />
            ) : (
              <Ionicons name={glyph.ionicon ?? 'sparkles'} size={glyph.size} color="#FFFFFF" />
            )}
          </View>
        );
      })}
    </View>
  );
});

const styles = StyleSheet.create({
  glyphSlot: {
    position: 'absolute',
    left: '50%',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
