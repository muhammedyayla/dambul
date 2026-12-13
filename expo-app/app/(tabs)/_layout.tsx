import React from "react";
import { View, Text } from "react-native";
import { Tabs } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Globe, Layers, MessageCircle, Bell, Sparkles } from "lucide-react-native";
import { useI18n } from "../../src/i18n";
import { useUser } from "../../src/context/UserContext";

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
          height: 58 + bottomPad,
          paddingTop: 6,
          paddingBottom: bottomPad,
        },
      }}
    >
      <Tabs.Screen
        name="map"
        options={{
          title: t("tabs.map"),
          tabBarIcon: ({ color, size }) => <Globe size={size - 3} color={color} />,
        }}
      />

      <Tabs.Screen
        name="swipe"
        options={{
          title: t("tabs.swipe"),
          tabBarIcon: ({ color, size }) => <Layers size={size - 3} color={color} />,
        }}
      />

      <Tabs.Screen
        name="pulse"
        options={{
          title: "Pulse",
          tabBarIcon: ({ focused, size }) => (
            <View
              style={{
                width: 34,
                height: 34,
                borderRadius: 17,
                backgroundColor: focused ? "#FF007F" : "rgba(255,0,127,0.16)",
                alignItems: "center",
                justifyContent: "center",
                borderWidth: 1,
                borderColor: focused ? "#ff66b2" : "rgba(255,0,127,0.4)",
              }}
            >
              <Sparkles size={size - 5} color={focused ? "#ffffff" : "#f472b6"} />
            </View>
          ),
        }}
      />

      <Tabs.Screen
        name="chat"
        options={{
          title: t("tabs.chat"),
          tabBarIcon: ({ color, size }) => (
            <View style={{ position: "relative" }}>
              <MessageCircle size={size - 3} color={color} />
              {unreadChatCount > 0 ? (
                <View
                  style={{
                    position: "absolute",
                    top: -5,
                    right: -11,
                    minWidth: 18,
                    height: 18,
                    borderRadius: 9,
                    backgroundColor: "#FF007F",
                    paddingHorizontal: 4,
                    alignItems: "center",
                    justifyContent: "center",
                    borderWidth: 1.5,
                    borderColor: "#09090b",
                  }}
                >
                  <Text style={{ color: "#ffffff", fontSize: 9, fontWeight: "900" }}>
                    +{unreadChatCount > 99 ? "99" : unreadChatCount}
                  </Text>
                </View>
              ) : null}
            </View>
          ),
        }}
      />

      <Tabs.Screen
        name="notifications"
        options={{
          title: t("tabs.notifications"),
          tabBarIcon: ({ color, size }) => <Bell size={size - 3} color={color} />,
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
