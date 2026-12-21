import React from 'react';
import { StyleSheet, Text } from 'react-native';
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  type SharedValue,
} from 'react-native-reanimated';

export interface ProfileNavTitleProps {
  title: string;
  progress: SharedValue<number>;
  color?: string;
}

export function ProfileNavTitle({ title, progress, color = '#FFFFFF' }: ProfileNavTitleProps) {
  const animatedStyle = useAnimatedStyle(() => {
    const p = progress.value;
    return {
      opacity: interpolate(p, [0.56, 0.88], [0, 1], Extrapolation.CLAMP),
      transform: [
        {
          translateY: interpolate(p, [0.56, 0.88], [6, 0], Extrapolation.CLAMP),
        },
      ],
    };
  });

  return (
    <Animated.View pointerEvents="none" style={[styles.wrap, animatedStyle]}>
      <Text style={[styles.title, { color }]} numberOfLines={1} allowFontScaling={false}>
        {title}
      </Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    maxWidth: 200,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 17,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
});
