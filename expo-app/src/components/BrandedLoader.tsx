import React, { useEffect, useRef } from "react";
import { View, Text, Image, Animated, Easing, Platform } from "react-native";

const APP_ICON = require("../../assets/icon.png");

type BrandedLoaderProps = {
  label?: string;
  subtitle?: string;
  size?: number;
};

export function BrandedLoader({ label, subtitle, size = 84 }: BrandedLoaderProps) {
  const pulse = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: 950,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: Platform.OS !== "web",
        }),
        Animated.timing(pulse, {
          toValue: 0,
          duration: 950,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: Platform.OS !== "web",
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  const ringScale = pulse.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.24],
  });

  const ringOpacity = pulse.interpolate({
    inputRange: [0, 1],
    outputRange: [0.55, 0.08],
  });

  return (
    <View className="flex-1 items-center justify-center bg-zinc-950 px-6">
      <View
        style={{
          width: size + 36,
          height: size + 36,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Animated.View
          style={{
            position: "absolute",
            width: size + 18,
            height: size + 18,
            borderRadius: (size + 18) / 2,
            borderWidth: 2,
            borderColor: "#FF007F",
            backgroundColor: "rgba(255, 0, 127, 0.08)",
            transform: [{ scale: ringScale }],
            opacity: ringOpacity,
          }}
        />
        <View
          style={{
            width: size,
            height: size,
            borderRadius: Math.round(size * 0.26),
            overflow: "hidden",
            borderWidth: 1.5,
            borderColor: "rgba(255, 0, 127, 0.45)",
            backgroundColor: "#111116",
          }}
        >
          <Image
            source={APP_ICON}
            style={{ width: "100%", height: "100%" }}
            resizeMode="cover"
          />
        </View>
      </View>

      {label ? (
        <Text className="mt-5 text-base font-black text-white tracking-wide text-center">
          {label}
        </Text>
      ) : null}
      {subtitle ? (
        <Text className="mt-1.5 text-xs text-zinc-400 text-center max-w-xs leading-5">
          {subtitle}
        </Text>
      ) : null}
    </View>
  );
}
