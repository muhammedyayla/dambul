import React, { useEffect } from "react";
import { View, Text } from "react-native";
import { Tabs } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { Globe, Layers, MessageCircle, Bell, Sparkles } from "lucide-react-native";
import { useI18n } from "../../src/i18n";
import { useUser } from "../../src/context/UserContext";

function AnimatedTabIcon({
  focused,
  accentColor = "#FF007F",
  children,
}: {
  focused: boolean;
  accentColor?: string;
  children: React.ReactNode;
}) {
  const scale = useSharedValue(focused ? 1.1 : 0.96);
  const opacity = useSharedValue(focused ? 1 : 0.78);
  const liftY = useSharedValue(focused ? -1.5 : 0);
  const dotScale = useSharedValue(focused ? 1 : 0);

  useEffect(() => {
    scale.value = withSpring(focused ? 1.12 : 0.96, {
      damping: 14,
      stiffness: 240,
    });
    opacity.value = withTiming(focused ? 1 : 0.76, { duration: 180 });
    liftY.value = withSpring(focused ? -1.5 : 0, {
      damping: 15,
      stiffness: 240,
    });
    dotScale.value = withSpring(focused ? 1 : 0, {
      damping: 14,
      stiffness: 260,
    });
  }, [focused, scale, opacity, liftY, dotScale]);

  const iconStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateY: liftY.value }, { scale: scale.value }],
  }));

  const dotStyle = useAnimatedStyle(() => ({
    opacity: dotScale.value,
    transform: [{ scale: dotScale.value }],
  }));

  return (
    <View style={{ alignItems: "center", justifyContent: "center" }}>
      <Animated.View style={iconStyle}>{children}</Animated.View>
      <Animated.View
        pointerEvents="none"
        style={[
          {
            width: 4,
            height: 4,
            borderRadius: 2,
            backgroundColor: accentColor,
            marginTop: 2,
          },
          dotStyle,
        ]}
      />
    </View>
  );
}

function AnimatedPulseTabIcon({
  focused,
  size,
}: {
  focused: boolean;
  size: number;
}) {
  const breathe = useSharedValue(0);
  const focusScale = useSharedValue(focused ? 1.08 : 1);

  useEffect(() => {
    breathe.value = 0;
    breathe.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 1350, easing: Easing.inOut(Easing.sin) }),
        withTiming(0, { duration: 1350, easing: Easing.inOut(Easing.sin) })
      ),
      -1,
      false
    );
    return () => cancelAnimation(breathe);
  }, [breathe]);

  useEffect(() => {
    focusScale.value = withSpring(focused ? 1.09 : 1, {
      damping: 13,
      stiffness: 240,
    });
  }, [focused, focusScale]);

  const auraStyle = useAnimatedStyle(() => ({
    opacity: focused ? 0.34 + breathe.value * 0.32 : 0.14 + breathe.value * 0.2,
    transform: [{ scale: 0.96 + breathe.value * 0.24 }],
  }));

  const buttonStyle = useAnimatedStyle(() => ({
    transform: [{ scale: focusScale.value }],
  }));

  return (
    <View
      style={{
        width: 42,
        height: 42,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Animated.View
        pointerEvents="none"
        style={[
          {
            position: "absolute",
            width: 40,
            height: 40,
            borderRadius: 20,
            backgroundColor: "#FF007F",
          },
          auraStyle,
        ]}
      />
      <Animated.View
        style={[
          {
            width: 34,
            height: 34,
            borderRadius: 17,
            backgroundColor: focused ? "#FF007F" : "rgba(255,0,127,0.18)",
            alignItems: "center",
            justifyContent: "center",
            borderWidth: 1.5,
            borderColor: focused ? "#ff85c0" : "rgba(255,0,127,0.5)",
            shadowColor: "#FF007F",
            shadowOpacity: focused ? 0.6 : 0.25,
            shadowRadius: 10,
            elevation: focused ? 6 : 2,
          },
          buttonStyle,
        ]}
      >
        <Sparkles size={size - 5} color={focused ? "#ffffff" : "#f472b6"} />
      </Animated.View>
    </View>
  );
}

function AnimatedUnreadBadge({ count }: { count: number }) {
  const pop = useSharedValue(count > 0 ? 1 : 0);

  useEffect(() => {
    if (count > 0) {
      pop.value = withSequence(
        withSpring(1.24, { damping: 10, stiffness: 320 }),
        withSpring(1, { damping: 14, stiffness: 260 })
      );
    } else {
      pop.value = withTiming(0, { duration: 160 });
    }
  }, [count, pop]);

  const badgeStyle = useAnimatedStyle(() => ({
    opacity: pop.value > 0.05 ? 1 : 0,
    transform: [{ scale: pop.value }],
  }));

  if (count <= 0) return null;

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        {
          position: "absolute",
          top: -6,
          right: -12,
          minWidth: 18,
          height: 18,
          borderRadius: 9,
          backgroundColor: "#FF007F",
          paddingHorizontal: 4,
          alignItems: "center",
          justifyContent: "center",
          borderWidth: 1.5,
          borderColor: "#09090b",
          shadowColor: "#FF007F",
          shadowOpacity: 0.7,
          shadowRadius: 6,
          elevation: 4,
        },
        badgeStyle,
      ]}
    >
      <Text style={{ color: "#ffffff", fontSize: 9, fontWeight: "900" }}>
        +{count > 99 ? "99" : count}
      </Text>
    </Animated.View>
  );
}

export default function TabLayout() {
  const insets = useSafeAreaInsets();
  const { t } = useI18n();
  const { unreadChatCount } = useUser();
  const bottomPad = Math.max(insets.bottom, 8);

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarShowLabel: true,
        tabBarLabelStyle: { fontSize: 10, fontWeight: "700", marginBottom: 2 },
        tabBarActiveTintColor: "#ffffff",
        tabBarInactiveTintColor: "#71717a",
        tabBarStyle: {
          backgroundColor: "#09090b",
          borderTopColor: "#27272a",
          borderTopWidth: 1,
          height: 60 + bottomPad,
          paddingTop: 6,
          paddingBottom: bottomPad,
        },
      }}
    >
      <Tabs.Screen
        name="map"
        options={{
          title: t("tabs.map"),
          tabBarIcon: ({ color, size, focused }) => (
            <AnimatedTabIcon focused={focused} accentColor="#38bdf8">
              <Globe size={size - 3} color={color} />
            </AnimatedTabIcon>
          ),
        }}
      />

      <Tabs.Screen
        name="swipe"
        options={{
          title: t("tabs.swipe"),
          tabBarIcon: ({ color, size, focused }) => (
            <AnimatedTabIcon focused={focused} accentColor="#FF007F">
              <Layers size={size - 3} color={color} />
            </AnimatedTabIcon>
          ),
        }}
      />

      <Tabs.Screen
        name="pulse"
        options={{
          title: "Pulse",
          tabBarIcon: ({ focused, size }) => (
            <AnimatedPulseTabIcon focused={focused} size={size} />
          ),
        }}
      />

      <Tabs.Screen
        name="chat"
        options={{
          title: t("tabs.chat"),
          tabBarIcon: ({ color, size, focused }) => (
            <AnimatedTabIcon focused={focused} accentColor="#a78bfa">
              <View style={{ position: "relative" }}>
                <MessageCircle size={size - 3} color={color} />
                <AnimatedUnreadBadge count={unreadChatCount} />
              </View>
            </AnimatedTabIcon>
          ),
        }}
      />

      <Tabs.Screen
        name="notifications"
        options={{
          title: t("tabs.notifications"),
          tabBarIcon: ({ color, size, focused }) => (
            <AnimatedTabIcon focused={focused} accentColor="#fbbf24">
              <Bell size={size - 3} color={color} />
            </AnimatedTabIcon>
          ),
        }}
      />

      <Tabs.Screen
        name="vibe"
        options={{
          href: null,
        }}
      />
    </Tabs>
  );
}
