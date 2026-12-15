import React, { useCallback, useEffect, useState } from "react";
import {
  View,
  Text,
  ScrollView,
  Pressable,
  Image,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter, useFocusEffect } from "expo-router";
import Animated, {
  Easing,
  FadeInDown,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import {
  Sparkles,
  Footprints,
  Ticket,
  EyeOff,
  Zap,
  ChevronRight,
  MessageCircle,
  BadgeCheck,
  MapPin,
  ShieldCheck,
  CalendarHeart,
} from "lucide-react-native";
import { AppLoader } from "../../src/components/AppLoader";
import { apiGet, apiPost } from "../../src/api";
import { useUser } from "../../src/context/UserContext";
import { useI18n } from "../../src/i18n";
import { optimizeImageUrl } from "../../src/lib/imageUrl";
import { ProfileCompletionBanner } from "../../src/components/ProfileCompletionBanner";

type PulseSummary = {
  crossingsPeople: number;
  crossingsMoments: number;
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

function LivePulseDot({ color = "#38bdf8", size = 8 }: { color?: string; size?: number }) {
  const pulse = useSharedValue(0);

  useEffect(() => {
    pulse.value = 0;
    pulse.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 1100, easing: Easing.out(Easing.quad) }),
        withTiming(0, { duration: 0 })
      ),
      -1,
      false
    );
    return () => cancelAnimation(pulse);
  }, [pulse]);

  const ringStyle = useAnimatedStyle(() => ({
    opacity: 0.75 * (1 - pulse.value),
    transform: [{ scale: 1 + pulse.value * 1.45 }],
  }));

  return (
    <View
      style={{
        width: size + 6,
        height: size + 6,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Animated.View
        pointerEvents="none"
        style={[
          {
            position: "absolute",
            width: size,
            height: size,
            borderRadius: size / 2,
            backgroundColor: color,
          },
          ringStyle,
        ]}
      />
      <View
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: color,
        }}
      />
    </View>
  );
}

function ScaleCard({
  onPress,
  disabled,
  className,
  style,
  children,
}: {
  onPress: () => void;
  disabled?: boolean;
  className?: string;
  style?: any;
  children: React.ReactNode;
}) {
  const scale = useSharedValue(1);
  const animStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return (
    <Animated.View style={[animStyle, style]}>
      <Pressable
        onPress={onPress}
        disabled={disabled}
        onPressIn={() => {
          scale.value = withSpring(0.975, { damping: 16, stiffness: 300 });
        }}
        onPressOut={() => {
          scale.value = withSpring(1, { damping: 14, stiffness: 250 });
        }}
        className={className}
      >
        {children}
      </Pressable>
    </Animated.View>
  );
}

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
      <ScrollView
        style={{ flex: 1 }}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ padding: 16, paddingBottom: 38, gap: 15 }}
      >
        {/* Header */}
        <Animated.View
          entering={FadeInDown.duration(360)}
          className="flex-row items-center justify-between gap-2"
        >
          <View className="flex-1 min-w-0">
            <View className="flex-row items-center gap-2">
              <View className="h-8 w-8 rounded-xl bg-pink-500/20 border border-pink-500/45 items-center justify-center">
                <Sparkles size={17} color="#FF007F" />
              </View>
              <Text className="text-2xl font-black text-white">
                {isTr ? "Dambull Özel" : "Dambull Pulse"}
              </Text>
            </View>
            <Text className="text-xs text-zinc-400 mt-1">
              {isTr
                ? "Sıradan kaydırmanın ötesinde — gerçek tesadüfler & anlık eşleşmeler"
                : "Beyond endless swiping — real-life crossings & mystery matches"}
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
        </Animated.View>

        {/* Profilini Tamamla Banner */}
        <ProfileCompletionBanner user={user} />

        {/* 1) GÜNLÜK KAZI KAZAN HERO KARTI */}
        <Animated.View entering={FadeInDown.delay(60).duration(400)}>
          <ScaleCard
            onPress={() => router.push("/scratch" as any)}
            style={{
              shadowColor: "#fbbf24",
              shadowOpacity: summary?.scratchReady ? 0.28 : 0.12,
              shadowRadius: 18,
              elevation: 6,
            }}
            className="rounded-3xl border border-amber-400/55 bg-amber-950/25 p-5"
          >
            <View className="flex-row items-center justify-between mb-2.5">
              <View className="flex-row items-center gap-3 flex-1 pr-2">
                <View className="h-12 w-12 rounded-2xl bg-amber-500/20 border border-amber-300/60 items-center justify-center">
                  <Ticket size={23} color="#fde047" />
                </View>
                <View className="flex-1 min-w-0">
                  <Text className="text-base font-black text-white">
                    {isTr ? "🎟️ Günlük Kazı Kazan" : "🎟️ Daily Scratch & Match"}
                  </Text>
                  <Text className="text-xs text-amber-200/85 mt-0.5">
                    {isTr
                      ? "Altın folyoyu kazı, altındaki gerçek fotoğrafı keşfet & mesaj yaz!"
                      : "Scratch the gold foil to uncover the real photo & chat instantly!"}
                  </Text>
                </View>
              </View>
              <View className="h-8 w-8 rounded-full bg-amber-400/15 border border-amber-400/35 items-center justify-center">
                <ChevronRight size={18} color="#fde047" />
              </View>
            </View>
            <View className="flex-row items-center gap-2 mt-1.5">
              <View
                className={`flex-row items-center gap-1.5 rounded-full px-3.5 py-1.5 ${
                  summary?.scratchReady
                    ? "bg-amber-400"
                    : "bg-zinc-900 border border-zinc-700"
                }`}
              >
                {summary?.scratchReady ? <LivePulseDot color="#451a03" size={6} /> : null}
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
          </ScaleCard>
        </Animated.View>

        {/* 2) YENİ SOHBET İÇİ ÖZELLİKLER TEASER BANNER (KIVILCIM DÜELLOSU & BULUŞMA PLANLAYICI) */}
        <Animated.View entering={FadeInDown.delay(120).duration(400)}>
          <ScaleCard
            onPress={() => router.push("/(tabs)/chat" as any)}
            style={{
              shadowColor: "#FF007F",
              shadowOpacity: 0.22,
              shadowRadius: 16,
              elevation: 5,
            }}
            className="rounded-3xl border border-pink-500/45 bg-zinc-900/90 p-4 gap-3"
          >
            <View className="flex-row items-center justify-between gap-2">
              <View className="flex-row items-center gap-1.5 rounded-full bg-pink-500/20 border border-pink-400/45 px-2.5 py-1">
                <LivePulseDot color="#FF007F" size={6} />
                <Text className="text-[10px] font-black uppercase tracking-wider text-pink-200">
                  {isTr ? "YENİ · SOHBETLERİNDE AKTİF" : "NEW · LIVE IN YOUR CHATS"}
                </Text>
              </View>
              <View className="flex-row items-center gap-1">
                <Text className="text-[11px] font-black text-violet-300">
                  {isTr ? "Sohbetlere Git" : "Open Chats"}
                </Text>
                <ChevronRight size={15} color="#c4b5fd" />
              </View>
            </View>

            <View className="flex-row items-center gap-3">
              <View className="h-12 w-12 rounded-2xl bg-violet-600/20 border border-violet-400/50 items-center justify-center">
                <CalendarHeart size={22} color="#f472b6" />
              </View>
              <View className="flex-1 min-w-0">
                <Text className="text-sm font-black text-white">
                  {isTr
                    ? "⚡ Kıvılcım Düellosu & 📅 Buluşma Planlayıcı"
                    : "⚡ Spark Sync & 📅 Date Blueprint"}
                </Text>
                <Text className="text-xs text-zinc-400 mt-0.5 leading-4">
                  {isTr
                    ? "Aktif sohbetlerinde 3 turluk gizli uyum oyunu oyna ve tek dokunuşla güvenli buluşma kartı gönder!"
                    : "Play the 3-round blind chemistry duel & send 1-tap safe date invites inside active chats!"}
                </Text>
              </View>
            </View>

            <View className="flex-row flex-wrap gap-2">
              <View className="flex-row items-center gap-1 rounded-full bg-violet-500/15 border border-violet-400/35 px-2.5 py-1">
                <Zap size={11} color="#c4b5fd" />
                <Text className="text-[10px] font-bold text-violet-200">
                  {isTr ? "3 Turlu Gizli Uyum Skoru" : "3-Round Blind Sync Score"}
                </Text>
              </View>
              <View className="flex-row items-center gap-1 rounded-full bg-sky-500/15 border border-sky-400/35 px-2.5 py-1">
                <MessageCircle size={11} color="#7dd3fc" />
                <Text className="text-[10px] font-bold text-sky-200">
                  {isTr ? "Güvenli Buluşma Kartları" : "Safe First-Date Cards"}
                </Text>
              </View>
            </View>
          </ScaleCard>
        </Animated.View>

        {/* 3) 2 ÖZGÜN KEŞİF KARTI */}
        <View className="gap-3">
          {/* Kesişen Yollar */}
          <Animated.View entering={FadeInDown.delay(180).duration(400)}>
            <ScaleCard
              onPress={() => router.push("/crossings" as any)}
              style={{
                shadowColor: "#FF007F",
                shadowOpacity: 0.14,
                shadowRadius: 12,
                elevation: 3,
              }}
              className="flex-row items-center justify-between rounded-2xl border border-pink-500/40 bg-zinc-900/85 p-4"
            >
              <View className="flex-row items-center gap-3.5 flex-1 pr-2">
                <View className="h-12 w-12 rounded-2xl bg-pink-500/15 border border-pink-500/40 items-center justify-center">
                  <Footprints size={22} color="#FF007F" />
                </View>
                <View className="flex-1">
                  <View className="flex-row items-center gap-2 flex-wrap">
                    <Text className="text-sm font-black text-white">
                      {isTr ? "🧭 Kesişen Yollar" : "🧭 Crossed Paths"}
                    </Text>
                    {(summary?.crossingsMoments || 0) > 0 ? (
                      <View className="rounded-full bg-pink-500/20 border border-pink-500/35 px-2 py-0.5">
                        <Text className="text-[10px] font-black text-pink-200">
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
            </ScaleCard>
          </Animated.View>

          {/* Kör Vibe (Önce Kişilik) */}
          <Animated.View entering={FadeInDown.delay(240).duration(400)}>
            <ScaleCard
              onPress={() => router.push("/blind-vibe" as any)}
              style={{
                shadowColor: "#a78bfa",
                shadowOpacity: 0.14,
                shadowRadius: 12,
                elevation: 3,
              }}
              className="flex-row items-center justify-between rounded-2xl border border-violet-500/40 bg-zinc-900/85 p-4"
            >
              <View className="flex-row items-center gap-3.5 flex-1 pr-2">
                <View className="h-12 w-12 rounded-2xl bg-violet-500/15 border border-violet-500/40 items-center justify-center">
                  <EyeOff size={22} color="#c4b5fd" />
                </View>
                <View className="flex-1">
                  <View className="flex-row items-center gap-2 flex-wrap">
                    <Text className="text-sm font-black text-white">
                      {isTr ? "🎭 Kör Vibe (Önce Kişilik)" : "🎭 Blind Vibe (Personality First)"}
                    </Text>
                    {(summary?.blindUsersCount || 0) > 0 ? (
                      <View className="rounded-full bg-violet-500/20 border border-violet-400/35 px-2 py-0.5">
                        <Text className="text-[10px] font-black text-violet-200">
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
            </ScaleCard>
          </Animated.View>
        </View>

        {/* 4) ŞU AN MÜSAİTİM (2 SAATLİK SPONTANE BULUŞMA MODU) */}
        <Animated.View
          entering={FadeInDown.delay(300).duration(420)}
          style={{
            shadowColor: "#38bdf8",
            shadowOpacity: isFreeNowActive ? 0.22 : 0.1,
            shadowRadius: 16,
            elevation: 4,
          }}
          className={`rounded-3xl border p-4 gap-3 ${
            isFreeNowActive
              ? "border-sky-400/55 bg-sky-950/20"
              : "border-sky-500/25 bg-zinc-900/80"
          }`}
        >
          <View className="flex-row items-center justify-between">
            <View className="flex-row items-center gap-2.5 flex-1 pr-2">
              <View className="h-10 w-10 rounded-2xl bg-sky-500/15 border border-sky-400/40 items-center justify-center">
                <Zap size={18} color="#38bdf8" />
              </View>
              <View className="flex-1 min-w-0">
                <View className="flex-row items-center gap-1.5 flex-wrap">
                  <LivePulseDot color={isFreeNowActive ? "#34d399" : "#38bdf8"} size={7} />
                  <Text className="text-sm font-black text-white">
                    {isTr ? "Şu An Müsaitim (2 Saat)" : "Free Right Now (2h Live)"}
                  </Text>
                  {(summary?.freeNowCount || 0) > 0 ? (
                    <View className="rounded-full bg-sky-500/20 border border-sky-400/40 px-2 py-0.5">
                      <Text className="text-[10px] font-black text-sky-200">
                        {summary?.freeNowCount} {isTr ? "canlı" : "live"}
                      </Text>
                    </View>
                  ) : null}
                </View>
                <Text className="text-[11px] text-zinc-400 mt-0.5">
                  {isTr
                    ? "Haftalarca yazışmak yerine şimdi kahve/yürüyüş için müsait olanlar"
                    : "Skip 3 weeks of texting — meet people genuinely free right now"}
                </Text>
              </View>
            </View>
            <ScaleCard
              onPress={() => void toggleFreeNow()}
              disabled={togglingFree}
              className={`px-3.5 py-2 rounded-full border ${
                isFreeNowActive
                  ? "bg-sky-400 border-sky-300"
                  : "bg-zinc-950 border-sky-500/55"
              }`}
            >
              {togglingFree ? (
                <AppLoader size="xs" accentColor="#38bdf8" />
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
            </ScaleCard>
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
            <View className="flex-row items-center gap-2 rounded-2xl bg-sky-500/15 border border-sky-400/40 px-3.5 py-2.5">
              <LivePulseDot color="#34d399" size={7} />
              <Text className="text-xs font-bold text-sky-100 flex-1">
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
                  <ScaleCard
                    key={fu.id}
                    onPress={() => router.push(`/profile/${fu.id}` as any)}
                    className="w-40 rounded-2xl border border-sky-500/30 bg-zinc-950 overflow-hidden"
                  >
                    <View className="h-32 w-full bg-zinc-800 relative">
                      {av ? (
                        <Image
                          source={{ uri: av }}
                          style={{ width: "100%", height: "100%" }}
                          resizeMode="cover"
                        />
                      ) : null}
                      <View className="absolute top-2 left-2 flex-row items-center gap-1 rounded-full bg-zinc-950/85 border border-sky-400/60 px-2 py-0.5">
                        <LivePulseDot color="#38bdf8" size={5} />
                        <Text className="text-[9px] font-black text-sky-200">
                          {isTr ? "CANLI" : "LIVE"}
                        </Text>
                      </View>
                    </View>
                    <View className="p-2.5 gap-1">
                      <View className="flex-row items-center gap-1">
                        <Text
                          className="text-xs font-black text-white flex-shrink"
                          numberOfLines={1}
                        >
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
                        className="mt-1 h-8 flex-row items-center justify-center gap-1 rounded-xl bg-sky-500/20 border border-sky-400/45 active:bg-sky-500/35"
                      >
                        <MessageCircle size={12} color="#7dd3fc" />
                        <Text className="text-[10px] font-black text-sky-200">
                          {isTr ? "Buluşalım" : "Meet Up"}
                        </Text>
                      </Pressable>
                    </View>
                  </ScaleCard>
                );
              })}
            </ScrollView>
          ) : null}
        </Animated.View>
      </ScrollView>
    </SafeAreaView>
  );
}
