import React, { useCallback, useEffect, useState } from "react";
import { View, Text, Pressable } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { ChevronLeft, BadgeCheck, RefreshCw } from "lucide-react-native";
import { apiGet, apiPost } from "../../src/api";
import { useUser } from "../../src/context/UserContext";
import { useI18n } from "../../src/i18n";
import { ProfileDetailView, ProfileDetailUser } from "../../src/components/ProfileDetailView";
import { AppLoader } from "../../src/components/AppLoader";

export default function ProfileScreen() {
  const { userId } = useLocalSearchParams<{ userId?: string }>();
  const router = useRouter();
  const { user: currentUser, refreshUser, showToast } = useUser();
  const { t } = useI18n();
  const [profile, setProfile] = useState<ProfileDetailUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [currentVote, setCurrentVote] = useState<"like" | "pass" | null>(null);

  const loadProfile = useCallback(async () => {
    if (!userId) {
      setLoading(false);
      setErrorMsg("Geçersiz profil bağlantısı.");
      return;
    }

    // Kendi profiliyse gecikmesiz doğrudan Profil Ayarları ekranına yönlendir
    if (userId === "me" || (currentUser?.id && currentUser.id === userId)) {
      router.replace("/settings" as any);
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    try {
      const me = currentUser || (await refreshUser({ silent: true }));
      if (me && me.id === userId) {
        router.replace("/settings" as any);
        return;
      }

      const prof = await apiGet<ProfileDetailUser>(`/api/users/${userId}`);
      setProfile(prof);
      setCurrentVote(prof.existing_vote || null);
      void apiPost("/api/profile-views", { viewed_id: userId }).catch(() => undefined);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Profil yüklenemedi.");
    } finally {
      setLoading(false);
    }
  }, [userId, currentUser, refreshUser, router]);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  const handleReVote = async (type: "like" | "pass") => {
    if (!profile) return;
    try {
      const res = await apiPost<{ matched?: boolean; thread_id?: string | null }>("/api/likes", {
        to_user: profile.id,
        type,
      });
      setCurrentVote(type);
      if (type === "like") {
        if (res.matched && res.thread_id) {
          showToast(t("swipe.newMatch", { name: profile.name }), "success");
          router.push(`/chat/${res.thread_id}` as any);
        } else {
          showToast(`${profile.name} · ${t("swipe.liked")}`, "success");
        }
      } else {
        showToast(`${profile.name} · ${t("swipe.passed")}`, "info");
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : t("common.error"), "error");
    }
  };

  if (loading) {
    return (
      <SafeAreaView edges={["top"]} className="flex-1 bg-zinc-950 px-3 pt-3">
        <View className="flex-row items-center justify-between px-1 pb-3">
          <Pressable
            onPress={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)/map"))}
            className="h-10 w-10 items-center justify-center rounded-full bg-zinc-900"
          >
            <ChevronLeft size={22} color="#ffffff" />
          </Pressable>
          <Text className="text-sm font-bold text-zinc-400">{t("profile.loading")}</Text>
          <View className="w-10" />
        </View>
        <View className="flex-1 items-center justify-center">
          <AppLoader size="lg" />
        </View>
      </SafeAreaView>
    );
  }

  if (!profile) {
    return (
      <SafeAreaView className="flex-1 bg-zinc-950 items-center justify-center p-6">
        <Text className="text-white text-lg font-black">{t("profile.notFound")}</Text>
        <Text className="text-zinc-400 text-sm text-center mt-2 max-w-xs">
          {errorMsg || t("profile.notFound")}
        </Text>
        <View className="flex-row gap-3 mt-6">
          <Pressable
            onPress={() => void loadProfile()}
            className="flex-row items-center gap-2 rounded-2xl bg-violet-600 px-5 py-3 active:bg-violet-700"
          >
            <RefreshCw size={16} color="#ffffff" />
            <Text className="text-white text-xs font-bold">{t("common.retry")}</Text>
          </Pressable>
          <Pressable
            onPress={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)/map"))}
            className="rounded-2xl bg-zinc-800 px-5 py-3 active:bg-zinc-700"
          >
            <Text className="text-white text-xs font-bold">{t("common.back")}</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: "#09090b" }}>
      <View className="flex-row items-center justify-between px-4 py-3 border-b border-zinc-900 bg-zinc-950">
        <Pressable
          onPress={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)/map"))}
          className="h-10 w-10 items-center justify-center rounded-full bg-zinc-900 active:bg-zinc-800"
        >
          <ChevronLeft size={22} color="#ffffff" />
        </Pressable>
        <View className="flex-row items-center gap-1.5">
          <Text className="text-base font-black text-white">{profile.name}</Text>
          {profile.is_verified ? <BadgeCheck size={17} color="#38bdf8" /> : null}
        </View>
        <View className="w-10" />
      </View>

      <ProfileDetailView
        user={profile}
        existingVote={currentVote}
        onReVote={handleReVote}
        onBlockSuccess={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)/map"))}
        onReportSuccess={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)/map"))}
        contentPaddingBottom={40}
      />
    </SafeAreaView>
  );
}
