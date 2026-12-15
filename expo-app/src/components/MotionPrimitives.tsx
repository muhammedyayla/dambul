import React, { useEffect } from "react";
import {
  Platform,
  Pressable,
  View,
  type Insets,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import * as Haptics from "expo-haptics";
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";

export type SpringPressableProps = {
  children: React.ReactNode;
  onPress?: () => void;
  onLongPress?: () => void;
  disabled?: boolean;
  scaleTo?: number;
  activeOpacity?: number;
  haptic?: boolean | "light" | "medium";
  className?: string;
  style?: StyleProp<ViewStyle>;
  containerStyle?: StyleProp<ViewStyle>;
  hitSlop?: number | Insets;
  accessibilityLabel?: string;
};

/**
 * Tactile spring-scale button primitive compatible with iOS, Android, and Web.
 */
export function SpringPressable({
  children,
  onPress,
  onLongPress,
  disabled = false,
  scaleTo = 0.94,
  activeOpacity = 0.9,
  haptic = false,
  className,
  style,
  containerStyle,
  hitSlop,
  accessibilityLabel,
}: SpringPressableProps) {
  const scale = useSharedValue(1);
  const opacity = useSharedValue(1);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
    opacity: opacity.value,
  }));

  const handlePressIn = () => {
    if (disabled) return;
    scale.value = withSpring(scaleTo, { damping: 16, stiffness: 380, mass: 0.55 });
    opacity.value = withTiming(activeOpacity, { duration: 85 });
  };

  const handlePressOut = () => {
    scale.value = withSpring(1, { damping: 14, stiffness: 280, mass: 0.6 });
    opacity.value = withTiming(1, { duration: 130 });
  };

  const handlePress = () => {
    if (disabled) return;
    if (haptic && Platform.OS !== "web") {
      const impact =
        haptic === "medium"
          ? Haptics.ImpactFeedbackStyle.Medium
          : Haptics.ImpactFeedbackStyle.Light;
      Haptics.impactAsync(impact).catch(() => undefined);
    }
    onPress?.();
  };

  const hasFlexOne = typeof className === "string" && /\bflex-1\b/.test(className);

  return (
    <Animated.View
      style={[
        hasFlexOne ? { flex: 1 } : undefined,
        containerStyle,
        animatedStyle,
      ]}
    >
      <Pressable
        onPress={handlePress}
        onLongPress={disabled ? undefined : onLongPress}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        disabled={disabled}
        hitSlop={hitSlop}
        accessibilityLabel={accessibilityLabel}
        className={className}
        style={style}
      >
        {children}
      </Pressable>
    </Animated.View>
  );
}

export type FadeSlideInProps = {
  children: React.ReactNode;
  delay?: number;
  duration?: number;
  distance?: number;
  direction?: "up" | "down" | "left" | "right" | "none";
  triggerKey?: string | number;
  style?: StyleProp<ViewStyle>;
  className?: string;
};

/**
 * Smooth entrance fade + directional slide + subtle scale settle.
 * Uses pure shared values so it runs consistently on iOS, Android, and Web.
 */
export function FadeSlideIn({
  children,
  delay = 0,
  duration = 320,
  distance = 14,
  direction = "up",
  triggerKey,
  style,
  className,
}: FadeSlideInProps) {
  const progress = useSharedValue(0);

  useEffect(() => {
    cancelAnimation(progress);
    progress.value = 0;
    const anim = withTiming(1, {
      duration,
      easing: Easing.out(Easing.cubic),
    });
    progress.value = delay > 0 ? withDelay(delay, anim) : anim;

    return () => {
      cancelAnimation(progress);
    };
  }, [delay, duration, triggerKey, progress]);

  const animatedStyle = useAnimatedStyle(() => {
    const remaining = 1 - progress.value;
    const tx =
      direction === "left"
        ? distance * remaining
        : direction === "right"
          ? -distance * remaining
          : 0;
    const ty =
      direction === "up"
        ? distance * remaining
        : direction === "down"
          ? -distance * remaining
          : 0;

    return {
      opacity: progress.value,
      transform: [
        { translateX: tx },
        { translateY: ty },
        { scale: 0.985 + 0.015 * progress.value },
      ],
    };
  });

  if (className) {
    return (
      <Animated.View style={[animatedStyle, style]}>
        <View className={className}>{children}</View>
      </Animated.View>
    );
  }

  return <Animated.View style={[animatedStyle, style]}>{children}</Animated.View>;
}

export type GlowPulseBadgeProps = {
  children: React.ReactNode;
  color?: string;
  backgroundColor?: string;
  borderColor?: string;
  pulse?: boolean;
  showDot?: boolean;
  style?: StyleProp<ViewStyle>;
};

/**
 * Glowing pill badge with optional animated pulse aura and live indicator dot.
 */
export function GlowPulseBadge({
  children,
  color = "#FF007F",
  backgroundColor,
  borderColor,
  pulse = true,
  showDot = false,
  style,
}: GlowPulseBadgeProps) {
  const breath = useSharedValue(0);

  useEffect(() => {
    cancelAnimation(breath);
    if (!pulse) {
      breath.value = 0;
      return;
    }
    breath.value = 0;
    breath.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 1150, easing: Easing.inOut(Easing.sin) }),
        withTiming(0, { duration: 1150, easing: Easing.inOut(Easing.sin) })
      ),
      -1,
      false
    );
    return () => {
      cancelAnimation(breath);
    };
  }, [pulse, breath]);

  const haloStyle = useAnimatedStyle(() => ({
    opacity: 0.16 + 0.28 * breath.value,
    transform: [{ scale: 1 + 0.04 * breath.value }],
  }));

  const dotRingStyle = useAnimatedStyle(() => ({
    opacity: 0.7 - 0.55 * breath.value,
    transform: [{ scale: 0.9 + 0.95 * breath.value }],
  }));

  return (
    <View style={[{ position: "relative", alignSelf: "flex-start" }, style]}>
      {pulse ? (
        <Animated.View
          pointerEvents="none"
          style={[
            {
              position: "absolute",
              top: -2,
              left: -2,
              right: -2,
              bottom: -2,
              borderRadius: 999,
              borderWidth: 1,
              borderColor: color,
              backgroundColor: `${color}16`,
            },
            haloStyle,
          ]}
        />
      ) : null}

      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 6,
          paddingHorizontal: 10,
          paddingVertical: 5,
          borderRadius: 999,
          borderWidth: 1,
          borderColor: borderColor ?? `${color}88`,
          backgroundColor: backgroundColor ?? `${color}22`,
        }}
      >
        {showDot ? (
          <View style={{ width: 8, height: 8, alignItems: "center", justifyContent: "center" }}>
            {pulse ? (
              <Animated.View
                pointerEvents="none"
                style={[
                  {
                    position: "absolute",
                    width: 8,
                    height: 8,
                    borderRadius: 999,
                    backgroundColor: color,
                  },
                  dotRingStyle,
                ]}
              />
            ) : null}
            <View
              style={{
                width: 6,
                height: 6,
                borderRadius: 999,
                backgroundColor: color,
              }}
            />
          </View>
        ) : null}
        {children}
      </View>
    </View>
  );
}

export type AnimatedProgressBarProps = {
  value: number; // 0..max
  max?: number;
  height?: number;
  color?: string;
  trackColor?: string;
  delay?: number;
  duration?: number;
  style?: StyleProp<ViewStyle>;
};

/**
 * Smooth Reanimated horizontal progress bar with glossy inner highlight.
 */
export function AnimatedProgressBar({
  value,
  max = 100,
  height = 7,
  color = "#FF007F",
  trackColor = "rgba(255, 255, 255, 0.08)",
  delay = 0,
  duration = 520,
  style,
}: AnimatedProgressBarProps) {
  const clampedPct = Math.max(0, Math.min(100, max > 0 ? (value / max) * 100 : 0));
  const fillPct = useSharedValue(0);

  useEffect(() => {
    cancelAnimation(fillPct);
    const anim = withTiming(clampedPct, {
      duration,
      easing: Easing.out(Easing.cubic),
    });
    fillPct.value = delay > 0 ? withDelay(delay, anim) : anim;
    return () => {
      cancelAnimation(fillPct);
    };
  }, [clampedPct, delay, duration, fillPct]);

  const fillStyle = useAnimatedStyle(() => ({
    width: `${fillPct.value}%`,
  }));

  const radius = Math.ceil(height / 2);

  return (
    <View
      style={[
        {
          width: "100%",
          height,
          borderRadius: radius,
          backgroundColor: trackColor,
          overflow: "hidden",
        },
        style,
      ]}
    >
      <Animated.View
        style={[
          {
            height: "100%",
            borderRadius: radius,
            backgroundColor: color,
            overflow: "hidden",
          },
          fillStyle,
        ]}
      >
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            height: Math.max(1.5, height * 0.35),
            backgroundColor: "rgba(255, 255, 255, 0.28)",
          }}
        />
      </Animated.View>
    </View>
  );
}
