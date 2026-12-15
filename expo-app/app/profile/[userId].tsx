import React, { useCallback, useEffect, useMemo, useState } from "react";
import { View, Text, Image } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { ChevronLeft, BadgeCheck, RefreshCw, Sparkles } from "lucide-react-native";
import { apiGet, apiPost } from "../../src/api";
import { useUser } from "../../src/context/UserContext";
import { useI18n } from "../../src/i18n";
import { optimizeImageUrl } from "../../src/lib/imageUrl";
import { computeVibeCompatibility } from "../../src/lib/vibeCompatibility";
import { ProfileDetailView, ProfileDetailUser } from "../../src/components/ProfileDetailView";
import { AppLoader } from "../../src/components/AppLoader";
import { FadeSlideIn, SpringPressable } from "../../src/components/MotionPrimitives";

export default function ProfileScreen() {
  const { userId } = useLocalSearchParams<{ userId?: string }>();
  const router = useRouter();
  const { user: currentUser, refreshUser, showToast } = useUser();
  const { t, lang } = useI18n();
  const [profile, setProfile] = useState<ProfileDetailUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [currentVote, setCurrentVote] = useState<"like" | "pass" | null>(null);

  const handleGoBack = useCallback(() => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/(tabs)/map" as any);
    }
  }, [router]);

  const loadProfile = useCallback(async () => {
    if (!userId) {
      setLoading(false);
      setErrorMsg(lang === "tr" ? "Geçersiz profil bağlantısı." : "Invalid profile link.");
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
      setErrorMsg(
        err instanceof Error
          ? err.message
          : lang === "tr"
            ? "Profil yüklenemedi."
            : "Could not load profile."
      );
    } finally {
      setLoading(false);
    }
  }, [userId, currentUser, refreshUser, router, lang]);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  const compatibility = useMemo(
    () => (profile ? computeVibeCompatibility(currentUser, profile) : null),
    [currentUser, profile]
  );

  const headerAvatarUri = useMemo(() => {
    if (!profile) return null;
    const raw = profile.photos?.[0] || profile.first_photo || profile.avatar_url;
    return optimizeImageUrl(raw, "avatar") || raw || null;
  }, [profile]);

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
      <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: "#09090b" }}>
        <View className="flex-row items-center justify-between px-4 py-3 border-b border-zinc-900">
          <SpringPressable
            onPress={handleGoBack}
            haptic="light"
            className="h-10 w-10 items-center justify-center rounded-full border border-zinc-800 bg-zinc-900"
          >
            <ChevronLeft size={21} color="#ffffff" />
          </SpringPressable>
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
      <SafeAreaView
        edges={["top"]}
        style={{
          flex: 1,
          backgroundColor: "#09090b",
          alignItems: "center",
          justifyContent: "center",
          padding: 24,
        }}
      >
        <FadeSlideIn duration={280} className="items-center">
          <Text className="text-white text-lg font-black text-center">{t("profile.notFound")}</Text>
          <Text className="text-zinc-400 text-sm text-center mt-2 max-w-xs leading-5">
            {errorMsg || t("profile.notFound")}
          </Text>
          <View className="flex-row gap-3 mt-6">
            <SpringPressable
              onPress={() => void loadProfile()}
              haptic="light"
              className="flex-row items-center gap-2 rounded-2xl bg-[#FF007F] px-5 py-3"
            >
              <RefreshCw size={15} color="#ffffff" />
              <Text className="text-white text-xs font-black">{t("common.retry")}</Text>
            </SpringPressable>
            <SpringPressable
              onPress={handleGoBack}
              haptic="light"
              className="rounded-2xl border border-zinc-800 bg-zinc-900 px-5 py-3"
            >
              <Text className="text-zinc-200 text-xs font-bold">{t("common.back")}</Text>
            </SpringPressable>
          </View>
        </FadeSlideIn>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: "#09090b" }}>
      {/* Polished Profile Header */}
      <View
        className="flex-row items-center justify-between px-3.5 py-2.5 border-b border-zinc-900"
        style={{ backgroundColor: "#09090b" }}
      >
        <SpringPressable
          onPress={handleGoBack}
          haptic="light"
          hitSlop={8}
          className="h-10 w-10 items-center justify-center rounded-full border border-zinc-800 bg-zinc-900"
        >
          <ChevronLeft size={21} color="#ffffff" />
        </SpringPressable>

        <View className="flex-1 flex-row items-center justify-center gap-2 px-2">
          {headerAvatarUri ? (
            <Image
              source={{ uri: headerAvatarUri }}
              style={{
                width: 30,
                height: 30,
                borderRadius: 999,
                borderWidth: 1.5,
                borderColor: "rgba(255, 0, 127, 0.7)",
              }}
            />
          ) : null}
          <View style={{ maxWidth: 180 }}>
            <View className="flex-row items-center gap-1">
              <Text className="text-sm font-black text-white" numberOfLines={1}>
                {profile.name}
                {profile.age != null ? `, ${profile.age}` : ""}
              </Text>
              {profile.is_verified ? <BadgeCheck size={15} color="#38bdf8" /> : null}
            </View>
            {profile.city ? (
              <Text className="text-[10px] font-semibold text-zinc-400" numberOfLines={1}>
                {profile.city}
              </Text>
            ) : null}
          </View>
        </View>

        {compatibility ? (
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 4,
              paddingHorizontal: 9,
              paddingVertical: 5,
              borderRadius: 999,
              borderWidth: 1,
              borderColor: "rgba(167, 139, 250, 0.48)",
              backgroundColor: "rgba(139, 92, 246, 0.16)",
            }}
          >
            <Sparkles size={11} color="#ddd6fe" />
            <Text style={{ fontSize: 11, fontWeight: "900", color: "#ede9fe" }}>
              %{compatibility.score}
            </Text>
          </View>
        ) : (
          <View className="w-10" />
        )}
      </View>

      {/* Scrollable Profile Detail Body */}
      <View style={{ flex: 1 }}>
        <ProfileDetailView
          user={profile}
          existingVote={currentVote}
          onReVote={handleReVote}
          onBlockSuccess={handleGoBack}
          onReportSuccess={handleGoBack}
          contentPaddingBottom={44}
        />
      </View>
    </SafeAreaView>
  );
}
