import React, { useEffect } from "react";
import { Image, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import Svg, { Circle, Defs, LinearGradient, Stop } from "react-native-svg";

const APP_ICON = require("../../assets/icon.png");

export type AppLoaderSize = "xs" | "sm" | "md" | "lg" | "xl" | number;

const SIZE_MAP: Record<Exclude<AppLoaderSize, number>, number> = {
  xs: 20,
  sm: 32,
  md: 54,
  lg: 78,
  xl: 94,
};

export type AppLoaderProps = {
  size?: AppLoaderSize;
  fullScreen?: boolean;
  overlay?: boolean;
  label?: string;
  subtitle?: string;
  accentColor?: string;
  style?: StyleProp<ViewStyle>;
};

export function AppLoader({
  size = "md",
  fullScreen = false,
  overlay = false,
  label,
  subtitle,
  accentColor = "#FF007F",
  style,
}: AppLoaderProps) {
  const iconPx = typeof size === "number" ? size : SIZE_MAP[size];
  const isCompact = iconPx <= 28;
  const ringPadding = isCompact ? 6 : Math.max(16, Math.round(iconPx * 0.28));
  const ringBox = iconPx + ringPadding;
  const strokeWidth = isCompact ? 2 : Math.max(2.2, Math.min(3.2, iconPx * 0.036));
  const radius = (ringBox - strokeWidth * 2) / 2;
  const circumference = 2 * Math.PI * radius;

  const spin = useSharedValue(0);
  const breathe = useSharedValue(0);

  useEffect(() => {
    spin.value = 0;
    spin.value = withRepeat(
      withTiming(360, {
        duration: isCompact ? 1050 : 1750,
        easing: Easing.linear,
      }),
      -1,
      false
    );

    breathe.value = 0;
    breathe.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 1050, easing: Easing.inOut(Easing.sin) }),
        withTiming(0, { duration: 1050, easing: Easing.inOut(Easing.sin) })
      ),
      -1,
      false
    );

    return () => {
      cancelAnimation(spin);
      cancelAnimation(breathe);
    };
  }, [isCompact, spin, breathe]);

  const spinnerStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${spin.value}deg` }],
  }));

  const iconPulseStyle = useAnimatedStyle(() => {
    const minS = isCompact ? 0.94 : 0.96;
    const maxS = isCompact ? 1.03 : 1.055;
    return {
      transform: [{ scale: minS + (maxS - minS) * breathe.value }],
    };
  });

  const auraStyle = useAnimatedStyle(() => ({
    opacity: 0.2 + 0.42 * breathe.value,
    transform: [{ scale: 0.92 + 0.22 * breathe.value }],
  }));

  const iconRadius = isCompact ? iconPx / 2 : Math.round(iconPx * 0.27);
  const gradId = `appLoaderGrad_${iconPx}`;

  const core = (
    <View style={[styles.centerWrap, !fullScreen && !overlay && style]}>
      <View style={{ width: ringBox, height: ringBox, alignItems: "center", justifyContent: "center" }}>
        {/* Yumuşak nefes alan neon parıltı halesi */}
        {!isCompact ? (
          <Animated.View
            pointerEvents="none"
            style={[
              {
                position: "absolute",
                width: ringBox + 10,
                height: ringBox + 10,
                borderRadius: (ringBox + 10) / 2,
                backgroundColor: `${accentColor}26`,
                borderWidth: 1,
                borderColor: `${accentColor}44`,
              },
              auraStyle,
            ]}
          />
        ) : null}

        {/* İkon etrafında dönen ince neon halka */}
        <Animated.View
          pointerEvents="none"
          style={[
            {
              position: "absolute",
              width: ringBox,
              height: ringBox,
              alignItems: "center",
              justifyContent: "center",
            },
            spinnerStyle,
          ]}
        >
          <Svg width={ringBox} height={ringBox} viewBox={`0 0 ${ringBox} ${ringBox}`}>
            <Defs>
              <LinearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
                <Stop offset="0%" stopColor={accentColor} stopOpacity="1" />
                <Stop offset="55%" stopColor="#a78bfa" stopOpacity="0.85" />
                <Stop offset="100%" stopColor="#38bdf8" stopOpacity="0.1" />
              </LinearGradient>
            </Defs>
            {/* İnce arka iz halkası */}
            <Circle
              cx={ringBox / 2}
              cy={ringBox / 2}
              r={radius}
              stroke="rgba(255,255,255,0.1)"
              strokeWidth={strokeWidth}
              fill="none"
            />
            {/* Dönen neon yay */}
            <Circle
              cx={ringBox / 2}
              cy={ringBox / 2}
              r={radius}
              stroke={`url(#${gradId})`}
              strokeWidth={strokeWidth}
              strokeLinecap="round"
              strokeDasharray={`${(circumference * 0.68).toFixed(1)} ${(circumference * 0.32).toFixed(1)}`}
              fill="none"
            />
          </Svg>
        </Animated.View>

        {/* Nefes alan uygulama ikonu */}
        <Animated.View
          style={[
            {
              width: iconPx,
              height: iconPx,
              borderRadius: iconRadius,
              overflow: "hidden",
              borderWidth: isCompact ? 1 : 1.5,
              borderColor: `${accentColor}66`,
              backgroundColor: "#111116",
            },
            iconPulseStyle,
          ]}
        >
          <Image
            source={APP_ICON}
            style={{ width: "100%", height: "100%" }}
            resizeMode="cover"
          />
        </Animated.View>
      </View>

      {label ? (
        <Text
          style={{
            marginTop: isCompact ? 6 : 16,
            fontSize: iconPx >= 72 ? 16 : 14,
            fontWeight: "900",
            color: "#ffffff",
            letterSpacing: 0.4,
            textAlign: "center",
          }}
        >
          {label}
        </Text>
      ) : null}

      {subtitle ? (
        <Text
          style={{
            marginTop: 5,
            fontSize: 12,
            color: "#a1a1aa",
            textAlign: "center",
            maxWidth: 260,
            lineHeight: 18,
          }}
        >
          {subtitle}
        </Text>
      ) : null}
    </View>
  );

  if (overlay) {
    return (
      <View style={[styles.overlay, style]} pointerEvents="auto">
        {core}
      </View>
    );
  }

  if (fullScreen) {
    return <View style={[styles.fullScreen, style]}>{core}</View>;
  }

  return core;
}

export function AppFullScreenLoader(props: Omit<AppLoaderProps, "fullScreen">) {
  return <AppLoader fullScreen size={props.size ?? "lg"} {...props} />;
}

const styles = StyleSheet.create({
  centerWrap: {
    alignItems: "center",
    justifyContent: "center",
  },
  fullScreen: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#09090b",
    paddingHorizontal: 24,
  },
  overlay: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(9, 9, 11, 0.88)",
    zIndex: 50,
    paddingHorizontal: 24,
  },
});
