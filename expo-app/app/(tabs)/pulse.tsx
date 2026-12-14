import React, { useCallback, useState } from "react";
import {
  View,
  Text,
  ScrollView,
  Pressable,
  Image,
  ActivityIndicator,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter, useFocusEffect } from "expo-router";
import {
  Sparkles,
  Footprints,
  Music2,
  Ticket,
  EyeOff,
  Zap,
  ChevronRight,
  MessageCircle,
  BadgeCheck,
  MapPin,
  ShieldCheck,
} from "lucide-react-native";
import { apiGet, apiPost } from "../../src/api";
import { useUser } from "../../src/context/UserContext";
import { useI18n } from "../../src/i18n";
import { optimizeImageUrl } from "../../src/lib/imageUrl";
import { ProfileCompletionBanner } from "../../src/components/ProfileCompletionBanner";

type PulseSummary = {
  crossingsPeople: number;
  crossingsMoments: number;
  musicMatchesCount: number;
  scratchReady: boolean;
  scratchAction: string | null;
  freeNowCount: number;
  blindUsersCount: number;
};

type FreeNowUser = {
  id: string;
  name: string;
  age: number | null;
  city: string | null;
  distance_km: number | null;
  is_verified: boolean;
  avatar_url: string | null;
  free_now_until: string;
  free_now_activity: string;
};

const FREE_ACTIVITIES = [
  "☕ Kahve & Sohbet",
  "🌊 Sahil Yürüyüşü",
  "🎶 Canlı Müzik",
  "🍽️ Akşam Yemeği",
  "🎨 Sergi / Kitapçı",
];

export default function PulseHubScreen() {
  const router = useRouter();
  const { user, setUser, showToast } = useUser();
  const { lang } = useI18n();
  const isTr = lang === "tr";

  const [summary, setSummary] = useState<PulseSummary | null>(null);
  const [freeUsers, setFreeUsers] = useState<FreeNowUser[]>([]);
  const [selectedActivity, setSelectedActivity] = useState(FREE_ACTIVITIES[0]);
  const [togglingFree, setTogglingFree] = useState(false);

  const isFreeNowActive = Boolean(
    user?.free_now_until && new Date(user.free_now_until).getTime() > Date.now()
  );

  const loadData = useCallback(async () => {
    try {
      const [sum, freeList] = await Promise.all([
        apiGet<PulseSummary>("/api/pulse/summary"),
        apiGet<FreeNowUser[]>("/api/free-now"),
      ]);
      setSummary(sum);
      setFreeUsers(freeList);
    } catch {
      /* ignore */
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadData();
    }, [loadData])
  );

  const toggleFreeNow = async () => {
    if (togglingFree) return;
    setTogglingFree(true);
    try {
      const res = await apiPost<{
        ok: boolean;
        free_now_until: string | null;
        free_now_activity: string | null;
      }>("/api/free-now", {
        active: !isFreeNowActive,
        activity: selectedActivity,
      });
      if (user) {
        setUser({
          ...user,
          free_now_until: res.free_now_until,
          free_now_activity: res.free_now_activity,
        });
      }
      showToast(
        res.free_now_until
          ? isTr
            ? "⚡ 2 saat boyunca 'Şu An Müsait' modundasın!"
            : "⚡ You're live in 'Free Now' mode for 2 hours!"
          : isTr
            ? "Müsaitlik modu kapatıldı."
            : "Free Now mode turned off.",
        "success"
      );
      void loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Error", "error");
    } finally {
      setTogglingFree(false);
    }
  };

  const startQuickChat = async (targetId: string) => {
    try {
      const r = await apiPost<{ thread_id: string }>("/api/chat/threads", {
        other_user_id: targetId,
      });
      if (r.thread_id) router.push(`/chat/${r.thread_id}` as any);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Error", "error");
    }
  };

  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: "#09090b" }}>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 36, gap: 16 }}>
        {/* Header */}
        <View className="flex-row items-center justify-between gap-2">
          <View className="flex-1 min-w-0">
            <View className="flex-row items-center gap-2">
              <Sparkles size={20} color="#FF007F" />
              <Text className="text-2xl font-black text-white">
                {isTr ? "Dambull Özel" : "Dambull Pulse"}
              </Text>
            </View>
            <Text className="text-xs text-zinc-400 mt-0.5">
              {isTr
                ? "Sıradan kaydırmanın ötesinde — gerçek tesadüfler & anlık eşleşmeler"
                : "Beyond endless swiping — real-life crossings, music & mystery matches"}
            </Text>
          </View>
          {user?.role === "admin" ? (
            <Pressable
              onPress={() => router.push("/admin" as any)}
              className="flex-row items-center gap-1.5 rounded-full border border-violet-400/70 bg-violet-950/90 px-3 py-2 active:bg-violet-900"
            >
              <ShieldCheck size={15} color="#c4b5fd" />
              <Text className="text-xs font-black text-violet-100">Admin</Text>
            </Pressable>
          ) : null}
        </View>

        {/* Profilini Tamamla Banner */}
        <ProfileCompletionBanner user={user} />

        {/* 1) GÜNLÜK KAZI KAZAN HERO KARTI */}
        <Pressable
          onPress={() => router.push("/scratch" as any)}
          className="rounded-3xl border border-amber-400/50 bg-amber-950/25 p-5 active:opacity-90"
        >
          <View className="flex-row items-center justify-between mb-2">
            <View className="flex-row items-center gap-2">
              <View className="h-11 w-11 rounded-2xl bg-amber-500/20 border border-amber-400/50 items-center justify-center">
                <Ticket size={22} color="#fcd34d" />
              </View>
              <View>
                <Text className="text-base font-black text-white">
                  {isTr ? "🎟️ Günlük Kazı Kazan" : "🎟️ Daily Scratch & Match"}
                </Text>
                <Text className="text-xs text-amber-200/80">
                  {isTr
                    ? "Kazı, gizemli kişiyi gör, istersen anında mesaj yaz!"
                    : "Scratch to reveal today's match & message instantly!"}
                </Text>
              </View>
            </View>
            <ChevronRight size={20} color="#fcd34d" />
          </View>
          <View className="flex-row items-center gap-2 mt-2">
            <View
              className={`rounded-full px-3 py-1 ${
                summary?.scratchReady
                  ? "bg-amber-400"
                  : "bg-zinc-900 border border-zinc-700"
              }`}
            >
              <Text
                className={`text-[11px] font-black ${
                  summary?.scratchReady ? "text-zinc-950" : "text-zinc-300"
                }`}
              >
                {summary?.scratchReady
                  ? isTr
                    ? "✨ Bugünkü Kartın Hazır — Hemen Kazı!"
                    : "✨ Today's Card Ready — Scratch Now!"
                  : isTr
                    ? "Bugünkü Kart Açıldı · Detayı Gör"
                    : "Today's Card Revealed · View"}
              </Text>
            </View>
          </View>
        </Pressable>

        {/* 2) 3 ÖZGÜN ÖZELLİK KARTI */}
        <View className="gap-3">
          {/* Kesişen Yollar */}
          <Pressable
            onPress={() => router.push("/crossings" as any)}
            className="flex-row items-center justify-between rounded-2xl border border-pink-500/40 bg-zinc-900/85 p-4 active:bg-zinc-900"
          >
            <View className="flex-row items-center gap-3.5 flex-1 pr-2">
              <View className="h-12 w-12 rounded-2xl bg-pink-500/15 border border-pink-500/35 items-center justify-center">
                <Footprints size={22} color="#FF007F" />
              </View>
              <View className="flex-1">
                <View className="flex-row items-center gap-2 flex-wrap">
                  <Text className="text-sm font-black text-white">
                    {isTr ? "🧭 Kesişen Yollar" : "🧭 Crossed Paths"}
                  </Text>
                  {(summary?.crossingsMoments || 0) > 0 ? (
                    <View className="rounded-full bg-pink-500/20 px-2 py-0.5">
                      <Text className="text-[10px] font-black text-pink-300">
                        {summary?.crossingsPeople} {isTr ? "kişi" : "people"} ·{" "}
                        {summary?.crossingsMoments}x
                      </Text>
                    </View>
                  ) : null}
                </View>
                <Text className="text-xs text-zinc-400 mt-0.5">
                  {isTr
                    ? "Gerçek hayatta aynı yerlerden geçtiğin ve kaç kez kesiştiğin kişiler"
                    : "See who you crossed paths with in real life & exact spots"}
                </Text>
              </View>
            </View>
            <ChevronRight size={18} color="#f472b6" />
          </Pressable>

          {/* Spotify & Müzik Ruh İkizi */}
          <Pressable
            onPress={() => router.push("/music-match" as any)}
            className="flex-row items-center justify-between rounded-2xl border border-emerald-500/40 bg-zinc-900/85 p-4 active:bg-zinc-900"
          >
            <View className="flex-row items-center gap-3.5 flex-1 pr-2">
              <View className="h-12 w-12 rounded-2xl bg-emerald-500/15 border border-emerald-500/35 items-center justify-center">
                <Music2 size={22} color="#1DB954" />
              </View>
              <View className="flex-1">
                <View className="flex-row items-center gap-2 flex-wrap">
                  <Text className="text-sm font-black text-white">
                    {isTr ? "🎵 Spotify & Müzikle Eşleş" : "🎵 Spotify & Music Match"}
                  </Text>
                  {(summary?.musicMatchesCount || 0) > 0 ? (
                    <View className="rounded-full bg-emerald-500/20 px-2 py-0.5">
                      <Text className="text-[10px] font-black text-emerald-300">
                        {summary?.musicMatchesCount} {isTr ? "profil" : "profiles"}
                      </Text>
                    </View>
                  ) : null}
                </View>
                <Text className="text-xs text-zinc-400 mt-0.5">
                  {isTr
                    ? "Spotify kullanıcı adını ve favori şarkını ekle, aynı frekanstakilerle eşleş"
                    : "Add your Spotify username & song on repeat to match by music taste"}
                </Text>
              </View>
            </View>
            <ChevronRight size={18} color="#34d399" />
          </Pressable>

          {/* Kör Vibe (Önce Kişilik) */}
          <Pressable
            onPress={() => router.push("/blind-vibe" as any)}
            className="flex-row items-center justify-between rounded-2xl border border-violet-500/40 bg-zinc-900/85 p-4 active:bg-zinc-900"
          >
            <View className="flex-row items-center gap-3.5 flex-1 pr-2">
              <View className="h-12 w-12 rounded-2xl bg-violet-500/15 border border-violet-500/35 items-center justify-center">
                <EyeOff size={22} color="#c4b5fd" />
              </View>
              <View className="flex-1">
                <View className="flex-row items-center gap-2 flex-wrap">
                  <Text className="text-sm font-black text-white">
                    {isTr ? "🎭 Kör Vibe (Önce Kişilik)" : "🎭 Blind Vibe (Personality First)"}
                  </Text>
                  {(summary?.blindUsersCount || 0) > 0 ? (
                    <View className="rounded-full bg-violet-500/20 px-2 py-0.5">
                      <Text className="text-[10px] font-black text-violet-300">
                        {summary?.blindUsersCount} {isTr ? "cevap" : "answers"}
                      </Text>
                    </View>
                  ) : null}
                </View>
                <Text className="text-xs text-zinc-400 mt-0.5">
                  {isTr
                    ? "Fotoğraflar gizli! Önce cevaplarına ve zihnine vurul, sonra fotoğrafı aç"
                    : "Photos blurred! Fall for their answers first, unlock photos on match"}
                </Text>
              </View>
            </View>
            <ChevronRight size={18} color="#c4b5fd" />
          </Pressable>
        </View>

        {/* 3) ŞU AN MÜSAİTİM (2 SAATLİK SPONTANE BULUŞMA MODU) */}
        <View className="rounded-3xl border border-zinc-800 bg-zinc-900/75 p-4 gap-3">
          <View className="flex-row items-center justify-between">
            <View className="flex-row items-center gap-2 flex-1 pr-2">
              <Zap size={18} color="#38bdf8" />
              <View className="flex-1">
                <Text className="text-sm font-black text-white">
                  {isTr ? "⚡ Şu An Müsaitim (2 Saat)" : "⚡ Free Right Now (2h Live)"}
                </Text>
                <Text className="text-[11px] text-zinc-400">
                  {isTr
                    ? "Haftalarca yazışmak yerine şimdi kahve/yürüyüş için müsait olanlar"
                    : "Skip 3 weeks of texting — meet people genuinely free right now"}
                </Text>
              </View>
            </View>
            <Pressable
              onPress={() => void toggleFreeNow()}
              disabled={togglingFree}
              className={`px-3.5 py-2 rounded-full border ${
                isFreeNowActive
                  ? "bg-sky-500 border-sky-400"
                  : "bg-zinc-950 border-sky-500/50"
              }`}
            >
              {togglingFree ? (
                <ActivityIndicator size="small" color="#ffffff" />
              ) : (
                <Text
                  className={`text-xs font-black ${
                    isFreeNowActive ? "text-zinc-950" : "text-sky-300"
                  }`}
                >
                  {isFreeNowActive
                    ? isTr
                      ? "Aktif ✓"
                      : "Live ✓"
                    : isTr
                      ? "Modu Aç"
                      : "Go Live"}
                </Text>
              )}
            </Pressable>
          </View>

          {!isFreeNowActive ? (
            <View className="flex-row flex-wrap gap-1.5">
              {FREE_ACTIVITIES.map((act) => {
                const active = selectedActivity === act;
                return (
                  <Pressable
                    key={act}
                    onPress={() => setSelectedActivity(act)}
                    className={`rounded-full px-3 py-1.5 border ${
                      active
                        ? "border-sky-400 bg-sky-500/20"
                        : "border-zinc-800 bg-zinc-950"
                    }`}
                  >
                    <Text
                      className={`text-[11px] font-bold ${
                        active ? "text-sky-200" : "text-zinc-400"
                      }`}
                    >
                      {act}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          ) : (
            <View className="rounded-xl bg-sky-500/15 border border-sky-500/35 px-3 py-2">
              <Text className="text-xs font-bold text-sky-200">
                ⚡ {user?.free_now_activity || selectedActivity} ·{" "}
                {isTr ? "2 saat boyunca canlısın" : "Visible for 2 hours"}
              </Text>
            </View>
          )}

          {/* Şu An Müsait Olan Kişiler */}
          {freeUsers.length > 0 ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 10, paddingTop: 4 }}
            >
              {freeUsers.map((fu) => {
                const av = optimizeImageUrl(fu.avatar_url, "card");
                return (
                  <Pressable
                    key={fu.id}
                    onPress={() => router.push(`/profile/${fu.id}` as any)}
                    className="w-40 rounded-2xl border border-zinc-800 bg-zinc-950 overflow-hidden"
                  >
                    <View className="h-32 w-full bg-zinc-800 relative">
                      {av ? (
                        <Image source={{ uri: av }} className="w-full h-full" resizeMode="cover" />
                      ) : null}
                      <View className="absolute top-2 left-2 rounded-full bg-sky-500 px-2 py-0.5">
                        <Text className="text-[9px] font-black text-zinc-950">⚡ CANLI</Text>
                      </View>
                    </View>
                    <View className="p-2.5 gap-1">
                      <View className="flex-row items-center gap-1">
                        <Text className="text-xs font-black text-white flex-shrink" numberOfLines={1}>
                          {fu.name}
                          {fu.age ? `, ${fu.age}` : ""}
                        </Text>
                        {fu.is_verified ? <BadgeCheck size={12} color="#38bdf8" /> : null}
                      </View>
                      <Text className="text-[10px] font-semibold text-sky-300" numberOfLines={1}>
                        {fu.free_now_activity}
                      </Text>
                      <View className="flex-row items-center gap-1">
                        <MapPin size={10} color="#71717a" />
                        <Text className="text-[10px] text-zinc-500" numberOfLines={1}>
                          {fu.city || "İstanbul"}
                        </Text>
                      </View>
                      <Pressable
                        onPress={(e) => {
                          e.stopPropagation();
                          void startQuickChat(fu.id);
                        }}
                        className="mt-1 h-8 flex-row items-center justify-center gap-1 rounded-xl bg-sky-500/20 border border-sky-500/40"
                      >
                        <MessageCircle size={12} color="#7dd3fc" />
                        <Text className="text-[10px] font-black text-sky-200">
                          {isTr ? "Buluşalım" : "Meet Up"}
                        </Text>
                      </Pressable>
                    </View>
                  </Pressable>
                );
              })}
            </ScrollView>
          ) : null}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
