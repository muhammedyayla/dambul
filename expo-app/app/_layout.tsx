import "../global.css";
import "../src/lib/backgroundLocation";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { ErrorBoundary } from "../src/components/ErrorBoundary";
import { I18nProvider } from "../src/i18n";
import { UserProvider } from "../src/context/UserContext";

export const unstable_settings = {
  anchor: "(tabs)",
};

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: "#09090b" }}>
      <SafeAreaProvider>
        <ErrorBoundary>
          <I18nProvider>
            <UserProvider>
              <StatusBar style="light" />
              <Stack
                screenOptions={{
                  headerShown: false,
                  contentStyle: { backgroundColor: "#09090b" },
                  animation: "fade",
                }}
              >
                <Stack.Screen name="index" />
                <Stack.Screen name="login" />
                <Stack.Screen name="auth" />
                <Stack.Screen name="onboarding" />
                <Stack.Screen name="gender" />
                <Stack.Screen name="(tabs)" />
                <Stack.Screen name="chat/[threadId]" />
                <Stack.Screen name="vibe/[postId]" />
                <Stack.Screen name="profile/[userId]" />
                <Stack.Screen name="settings" />
                <Stack.Screen name="decisions" />
                <Stack.Screen name="crossings" />
                <Stack.Screen name="scratch" />
                <Stack.Screen name="blind-vibe" />
                <Stack.Screen name="admin" />
              </Stack>
            </UserProvider>
          </I18nProvider>
        </ErrorBoundary>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
