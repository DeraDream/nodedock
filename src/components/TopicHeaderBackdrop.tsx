import { BlurView } from 'expo-blur';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';

export interface TopicHeaderBackdropProps {
  visibility: SharedValue<number>;
  isDark: boolean;
  surfaceColor: string;
  height: number;
}

export function TopicHeaderBackdrop({
  visibility,
  isDark,
  surfaceColor,
  height,
}: TopicHeaderBackdropProps) {
  const animatedStyle = useAnimatedStyle(() => ({ opacity: visibility.get() }));

  return (
    <Animated.View pointerEvents="none" style={[styles.container, { height }, animatedStyle]}>
      <BlurView
        tint={isDark ? 'systemThinMaterialDark' : 'systemThinMaterialLight'}
        intensity={50}
        style={StyleSheet.absoluteFill}
      />
      <View style={[StyleSheet.absoluteFill, { backgroundColor: surfaceColor, opacity: 0.15 }]} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    overflow: 'hidden',
  },
});
