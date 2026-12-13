import React, { useEffect, useRef } from "react";
import { Animated, View, type ViewStyle } from "react-native";

export function SkeletonBox({
  width,
  height,
  borderRadius = 12,
  style,
}: {
  width?: number | `${number}%`;
  height: number;
  borderRadius?: number;
  style?: ViewStyle;
}) {
  const opacity = useRef(new Animated.Value(0.35)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, {
          toValue: 0.72,
          duration: 750,
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: 0.35,
          duration: 750,
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [opacity]);

  return (
    <Animated.View
      style={[
        {
          width: width ?? "100%",
          height,
          borderRadius,
          backgroundColor: "#27272a",
          opacity,
        },
        style,
      ]}
    />
  );
}

export function ProfileCardSkeleton() {
  return (
    <View className="flex-1 rounded-3xl border border-zinc-800/80 bg-zinc-900/70 p-4 gap-4">
      <SkeletonBox height={420} borderRadius={20} />
      <View className="gap-2.5 px-1">
        <SkeletonBox width="55%" height={24} borderRadius={8} />
        <SkeletonBox width="38%" height={14} borderRadius={6} />
        <SkeletonBox width="92%" height={14} borderRadius={6} />
      </View>
      <View className="flex-row gap-2 px-1">
        <SkeletonBox width={84} height={30} borderRadius={99} />
        <SkeletonBox width={96} height={30} borderRadius={99} />
        <SkeletonBox width={72} height={30} borderRadius={99} />
      </View>
    </View>
  );
}

export function ListRowSkeleton({ count = 5 }: { count?: number }) {
  return (
    <View className="px-4 gap-3">
      {Array.from({ length: count }).map((_, idx) => (
        <View
          key={idx}
          className="flex-row items-center gap-3.5 rounded-2xl border border-zinc-900 bg-zinc-900/50 p-3.5"
        >
          <SkeletonBox width={50} height={50} borderRadius={25} />
          <View className="flex-1 gap-2">
            <SkeletonBox width="45%" height={15} borderRadius={6} />
            <SkeletonBox width="78%" height={12} borderRadius={6} />
          </View>
          <SkeletonBox width={42} height={12} borderRadius={6} />
        </View>
      ))}
    </View>
  );
}
