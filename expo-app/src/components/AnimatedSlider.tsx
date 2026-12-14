import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Animated,
  PanResponder,
  View,
  type LayoutChangeEvent,
} from "react-native";

export type AnimatedSliderProps = {
  value: number;
  min: number;
  max: number;
  step?: number;
  accentColor?: string;
  trackBg?: string;
  height?: number;
  thumbSize?: number;
  onChange: (value: number) => void;
  onSlidingStart?: () => void;
  onSlidingComplete?: (value: number) => void;
};

export function AnimatedSlider({
  value,
  min,
  max,
  step = 1,
  accentColor = "#FF007F",
  trackBg = "#27272a",
  height = 8,
  thumbSize = 26,
  onChange,
  onSlidingStart,
  onSlidingComplete,
}: AnimatedSliderProps) {
  const [trackWidth, setTrackWidth] = useState(0);
  const trackWidthRef = useRef(0);
  const trackPageXRef = useRef(0);
  const containerRef = useRef<any>(null);

  const clampedValue = Math.max(min, Math.min(max, value));
  const ratio = max > min ? (clampedValue - min) / (max - min) : 0;

  const animRatio = useRef(new Animated.Value(ratio)).current;
  const thumbScale = useRef(new Animated.Value(1)).current;
  const isDraggingRef = useRef(false);

  const onChangeRef = useRef(onChange);
  const onStartRef = useRef(onSlidingStart);
  const onCompleteRef = useRef(onSlidingComplete);
  onChangeRef.current = onChange;
  onStartRef.current = onSlidingStart;
  onCompleteRef.current = onSlidingComplete;

  useEffect(() => {
    if (!isDraggingRef.current) {
      Animated.spring(animRatio, {
        toValue: ratio,
        useNativeDriver: false,
        tension: 180,
        friction: 20,
      }).start();
    }
  }, [ratio, animRatio]);

  const computeValueFromX = useCallback(
    (localX: number) => {
      const w = trackWidthRef.current;
      if (w <= 0) return clampedValue;
      const r = Math.max(0, Math.min(1, localX / w));
      const raw = min + r * (max - min);
      const stepped = Math.round((raw - min) / step) * step + min;
      return Math.max(min, Math.min(max, Number(stepped.toFixed(4))));
    },
    [min, max, step, clampedValue]
  );

  const computeRef = useRef(computeValueFromX);
  computeRef.current = computeValueFromX;

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (evt) => {
        isDraggingRef.current = true;
        onStartRef.current?.();
        Animated.spring(thumbScale, {
          toValue: 1.26,
          useNativeDriver: false,
          tension: 220,
          friction: 14,
        }).start();

        const locationX = evt.nativeEvent.locationX;
        const nextVal = computeRef.current(locationX);
        const nextRatio = max > min ? (nextVal - min) / (max - min) : 0;
        animRatio.setValue(nextRatio);
        onChangeRef.current(nextVal);

        // Measure pageX so move gestures track accurately even outside initial touch point
        containerRef.current?.measure((_x: number, _y: number, w: number, _h: number, pageX: number) => {
          if (w > 0) trackWidthRef.current = w;
          if (Number.isFinite(pageX)) trackPageXRef.current = pageX;
        });
      },
      onPanResponderMove: (evt, gestureState) => {
        const w = trackWidthRef.current;
        if (w <= 0) return;
        let localX = evt.nativeEvent.locationX;
        if (trackPageXRef.current > 0 && Number.isFinite(gestureState.moveX)) {
          localX = gestureState.moveX - trackPageXRef.current;
        }
        const nextVal = computeRef.current(localX);
        const nextRatio = max > min ? (nextVal - min) / (max - min) : 0;
        animRatio.setValue(nextRatio);
        onChangeRef.current(nextVal);
      },
      onPanResponderRelease: (_evt, gestureState) => {
        isDraggingRef.current = false;
        Animated.spring(thumbScale, {
          toValue: 1,
          useNativeDriver: false,
          tension: 190,
          friction: 16,
        }).start();
        if (trackPageXRef.current > 0 && Number.isFinite(gestureState.moveX) && gestureState.moveX > 0) {
          const finalVal = computeRef.current(gestureState.moveX - trackPageXRef.current);
          onCompleteRef.current?.(finalVal);
        } else {
          onCompleteRef.current?.(clampedValue);
        }
      },
      onPanResponderTerminate: () => {
        isDraggingRef.current = false;
        Animated.spring(thumbScale, {
          toValue: 1,
          useNativeDriver: false,
          tension: 190,
          friction: 16,
        }).start();
      },
    })
  ).current;

  const handleLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    trackWidthRef.current = w;
    setTrackWidth(w);
    containerRef.current?.measure((_x: number, _y: number, width: number, _h: number, pageX: number) => {
      if (width > 0) trackWidthRef.current = width;
      if (Number.isFinite(pageX)) trackPageXRef.current = pageX;
    });
  };

  const fillWidth = animRatio.interpolate({
    inputRange: [0, 1],
    outputRange: ["0%", "100%"],
  });

  const thumbLeft = animRatio.interpolate({
    inputRange: [0, 1],
    outputRange: [0, Math.max(0, trackWidth - thumbSize)],
  });

  return (
    <View
      ref={containerRef}
      onLayout={handleLayout}
      {...panResponder.panHandlers}
      style={{
        height: Math.max(thumbSize + 14, 40),
        justifyContent: "center",
        cursor: "pointer" as any,
      }}
    >
      {/* Background Track */}
      <View
        pointerEvents="none"
        style={{
          height,
          borderRadius: height / 2,
          backgroundColor: trackBg,
          overflow: "hidden",
        }}
      >
        {/* Active Filled Track */}
        <Animated.View
          style={{
            height: "100%",
            width: fillWidth,
            borderRadius: height / 2,
            backgroundColor: accentColor,
          }}
        />
      </View>

      {/* Center subtle tick */}
      <View
        pointerEvents="none"
        style={{
          position: "absolute",
          left: "50%",
          width: 2,
          height: height + 6,
          marginLeft: -1,
          borderRadius: 1,
          backgroundColor: "rgba(255,255,255,0.18)",
        }}
      />

      {/* Glowing Animated Thumb */}
      <Animated.View
        pointerEvents="none"
        style={{
          position: "absolute",
          left: thumbLeft,
          width: thumbSize,
          height: thumbSize,
          borderRadius: thumbSize / 2,
          backgroundColor: "#ffffff",
          borderWidth: 3.5,
          borderColor: accentColor,
          shadowColor: accentColor,
          shadowOffset: { width: 0, height: 2 },
          shadowOpacity: 0.65,
          shadowRadius: 8,
          elevation: 6,
          transform: [{ scale: thumbScale }],
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <View
          style={{
            width: 6,
            height: 6,
            borderRadius: 3,
            backgroundColor: accentColor,
          }}
        />
      </Animated.View>
    </View>
  );
}
