import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  View,
  Text,
  Pressable,
  Image,
  ActivityIndicator,
  PanResponder,
  ScrollView,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import {
  ChevronLeft,
  Ticket,
  Sparkles,
  MessageCircle,
  BadgeCheck,
  MapPin,
  Music2,
  Flame,
  X,
} from "lucide-react-native";
import { apiGet, apiPost } from "../src/api";
import { useUser } from "../src/context/UserContext";
import { useI18n } from "../src/i18n";
import { optimizeImageUrl } from "../src/lib/imageUrl";
import { computeVibeCompatibility } from "../src/lib/vibeCompatibility";

type ScratchTarget = {
  id: string;
  name: string;
  age: number | null;
  city: string | null;
  bio: string | null;
  is_verified: boolean;
  avatar_url: string | null;
  live_vibe: string | null;
  looking_for: string | null;
  favorite_song: string | null;
  spotify_username: string | null;
  lifestyle_tags: string[];
  personality_humor: number;
  personality_energy: number;
  personality_lifestyle: number;
  personality_first_step: number;
  personality_love_language: number;
  personality_weekend: number;
};

type ScratchPayload = {
  available: boolean;
  streak: number;
  scratch: {
    id: string;
    scratch_date: string;
    revealed: boolean;
    matched_action: "chat" | "skip" | null;
    thread_id: string | null;
    hint: {
      city: string;
      live_vibe: string;
      favorite_song: string | null;
    };
    target: ScratchTarget | null;
  } | null;
};

const COLS = 6;
const ROWS = 4;
const TOTAL_TILES = COLS * ROWS;

export default function DailyScratchScreen() {
  const router = useRouter();
  const { user, showToast } = useUser();
  const { lang } = useI18n();
  const isTr = lang === "tr";

  const [data, setData] = useState<ScratchPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [scratchedSet, setScratchedSet] = useState<Set<number>>(new Set());
  const [revealing, setRevealing] = useState(false);
  const [connecting, setConnecting] = useState(false);

  const cardSizeRef = useRef({ w: 320, h: 360 });
  const revealedTriggeredRef = useRef(false);

  const loadToday = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiGet<ScratchPayload>("/api/scratch/today");
      setData(res);
      if (res.scratch?.revealed) {
        revealedTriggeredRef.current = true;
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Error", "error");
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void loadToday();
  }, [loadToday]);

  const triggerReveal = useCallback(async () => {
    if (revealedTriggeredRef.current || revealing) return;
    revealedTriggeredRef.current = true;
    setRevealing(true);
    try {
      const res = await apiPost<{ ok: boolean; target: ScratchTarget | null }>(
        "/api/scratch/reveal",
        {}
      );
      setData((prev) =>
        prev && prev.scratch
          ? {
              ...prev,
              streak: (prev.streak || 0) + 1,
              scratch: {
                ...prev.scratch,
                revealed: true,
                target: res.target,
              },
            }
          : prev
      );
      showToast(isTr ? "🎉 Günlük Kazı Kazan Açıldı!" : "🎉 Mystery Match Revealed!", "success");
    } catch (err) {
      revealedTriggeredRef.current = false;
      showToast(err instanceof Error ? err.message : "Error", "error");
    } finally {
      setRevealing(false);
    }
  }, [revealing, showToast, isTr]);

  const scratchAtPoint = useCallback(
    (x: number, y: number) => {
      if (revealedTriggeredRef.current) return;
      const { w, h } = cardSizeRef.current;
      if (w <= 0 || h <= 0) return;
      const col = Math.max(0, Math.min(COLS - 1, Math.floor((x / w) * COLS)));
      const row = Math.max(0, Math.min(ROWS - 1, Math.floor((y / h) * ROWS)));
      const idx = row * COLS + col;

      setScratchedSet((prev) => {
        if (prev.has(idx)) return prev;
        const next = new Set(prev);
        next.add(idx);
        // Sürükleme kolaylığı için komşu 1 hücreyi de kazı
        if (col + 1 < COLS) next.add(row * COLS + (col + 1));
        if (next.size / TOTAL_TILES >= 0.55) {
          void triggerReveal();
        }
        return next;
      });
    },
    [triggerReveal]
  );

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: (e) => {
        scratchAtPoint(e.nativeEvent.locationX, e.nativeEvent.locationY);
      },
      onPanResponderMove: (e) => {
        scratchAtPoint(e.nativeEvent.locationX, e.nativeEvent.locationY);
      },
    })
  ).current;

  const handleConnectAndChat = async () => {
    if (connecting) return;
    if (data?.scratch?.thread_id) {
      router.push(`/chat/${data.scratch.thread_id}` as any);
      return;
    }
    setConnecting(true);
    try {
      const res = await apiPost<{ ok: boolean; thread_id: string | null }>(
        "/api/scratch/connect",
        {}
      );
      if (res.thread_id) {
        setData((prev) =>
          prev && prev.scratch
            ? {
                ...prev,
                scratch: {
                  ...prev.scratch,
                  matched_action: "chat",
                  thread_id: res.thread_id,
                },
              }
            : prev
        );
        showToast(
          isTr ? "💖 Eşleştiniz! Direkt mesaj yazabilirsin." : "💖 Matched! Start chatting now.",
          "success"
        );
        router.push(`/chat/${res.thread_id}` as any);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Error", "error");
    } finally {
      setConnecting(false);
    }
  };

  const handleSkip = async () => {
    try {
      await apiPost("/api/scratch/skip", {});
      setData((prev) =>
        prev && prev.scratch
          ? { ...prev, scratch: { ...prev.scratch, matched_action: "skip" } }
          : prev
      );
      showToast(
        isTr ? "Yarın yeni bir Kazı Kazan seni bekliyor! 🎟️" : "A new card awaits tomorrow! 🎟️",
        "info"
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Error", "error");
    }
  };

  const scratch = data?.scratch;
  const target = scratch?.target;
  const progressPct = Math.min(100, Math.round((scratchedSet.size / TOTAL_TILES) * 100));
  const compat = computeVibeCompatibility(user, target);

  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: "#09090b" }}>
      {/* Header */}
      <View className="flex-row items-center justify-between px-4 py-3 border-b border-zinc-900">
        <View className="flex-row items-center gap-2.5 flex-1 pr-2">
          <Pressable
            onPress={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)/pulse" as any))}
            className="h-10 w-10 items-center justify-center rounded-full bg-zinc-900"
          >
            <ChevronLeft size={22} color="#ffffff" />
          </Pressable>
          <View className="flex-1">
            <Text className="text-lg font-black text-white">
              {isTr ? "🎟️ Günlük Kazı Kazan" : "🎟️ Daily Scratch & Match"}
            </Text>
            <Text className="text-xs text-zinc-400">
              {isTr
                ? "Her gün 1 gizemli eşleşme · İstersen anında mesaj yaz"
                : "1 mystery match every day · Message instantly if you vibe"}
            </Text>
          </View>
        </View>
        <View className="flex-row items-center gap-1 rounded-full bg-amber-500/15 border border-amber-400/40 px-3 py-1.5">
          <Flame size={13} color="#fcd34d" />
          <Text className="text-xs font-black text-amber-200">{data?.streak ?? 0}</Text>
        </View>
      </View>

      {loading ? (
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator size="large" color="#fcd34d" />
        </View>
      ) : !scratch ? (
        <View className="flex-1 items-center justify-center px-6">
          <Ticket size={40} color="#fcd34d" />
          <Text className="text-white text-base font-black mt-3">
            {isTr ? "Bugün için eşleşme bulunamadı" : "No mystery match available today"}
          </Text>
        </View>
      ) : (
        <ScrollView contentContainerStyle={{ padding: 18, paddingBottom: 44, alignItems: "center", gap: 16 }}>
          {!scratch.revealed ? (
            <>
              {/* İpucu Şeridi */}
              <View className="w-full max-w-sm rounded-2xl border border-amber-400/30 bg-amber-950/20 p-4 gap-1.5">
                <Text className="text-[11px] font-black uppercase tracking-wider text-amber-300">
                  {isTr ? "GÜNÜN GİZEMLİ İPUÇLARI" : "TODAY'S MYSTERY HINTS"}
                </Text>
                <Text className="text-xs text-zinc-200">
                  📍 {scratch.hint.city} · {scratch.hint.live_vibe}
                </Text>
                {scratch.hint.favorite_song ? (
                  <Text className="text-xs text-emerald-300" numberOfLines={1}>
                    🎵 {scratch.hint.favorite_song}
                  </Text>
                ) : null}
              </View>

              {/* İnteraktif Kazı Kazan Kartı */}
              <View
                {...panResponder.panHandlers}
                onLayout={(e) => {
                  cardSizeRef.current = {
                    w: e.nativeEvent.layout.width,
                    h: e.nativeEvent.layout.height,
                  };
                }}
                className="w-full max-w-sm h-[370px] rounded-3xl overflow-hidden border-2 border-amber-400/70 bg-zinc-900 relative"
              >
                {/* Alt Katman */}
                <View className="absolute inset-0 items-center justify-center bg-zinc-950 p-6">
                  <Sparkles size={44} color="#FF007F" />
                  <Text className="text-lg font-black text-white mt-3 text-center">
                    {revealing
                      ? isTr
                        ? "Açılıyor..."
                        : "Revealing..."
                      : isTr
                        ? "Gizemli Eşleşmen Hazır!"
                        : "Your Mystery Match Awaits!"}
                  </Text>
                </View>

                {/* Metalik Altın/Neon Folyo Izgarası */}
                <View className="flex-1 flex-row flex-wrap">
                  {Array.from({ length: TOTAL_TILES }).map((_, idx) => {
                    const isCleared = scratchedSet.has(idx);
                    return (
                      <Pressable
                        key={idx}
                        onPress={() => {
                          const row = Math.floor(idx / COLS);
                          const col = idx % COLS;
                          scratchAtPoint(
                            ((col + 0.5) / COLS) * cardSizeRef.current.w,
                            ((row + 0.5) / ROWS) * cardSizeRef.current.h
                          );
                        }}
                        style={{
                          width: `${100 / COLS}%`,
                          height: `${100 / ROWS}%`,
                          backgroundColor: isCleared
                            ? "transparent"
                            : idx % 2 === 0
                              ? "#d97706"
                              : "#b45309",
                          borderWidth: isCleared ? 0 : 0.5,
                          borderColor: "rgba(254, 243, 199, 0.25)",
                          alignItems: "center",
                          justifyContent: "center",
                        }}
                      >
                        {!isCleared && idx === 9 ? (
                          <Text style={{ fontSize: 18 }}>✨</Text>
                        ) : !isCleared && idx === 14 ? (
                          <Text style={{ fontSize: 18 }}>💖</Text>
                        ) : null}
                      </Pressable>
                    );
                  })}
                </View>

                {/* Üst Yönerge Etiketi */}
                <View
                  pointerEvents="none"
                  className="absolute inset-x-0 bottom-5 items-center"
                >
                  <View className="rounded-full bg-black/80 border border-amber-400/50 px-4 py-2">
                    <Text className="text-xs font-black text-amber-200">
                      👆 {isTr ? `Parmağınla Kazı (%${progressPct})` : `Scratch with finger (${progressPct}%)`}
                    </Text>
                  </View>
                </View>
              </View>

              <Pressable
                onPress={() => void triggerReveal()}
                disabled={revealing}
                className="w-full max-w-sm h-12 items-center justify-center rounded-2xl border border-amber-400/45 bg-amber-500/15"
              >
                <Text className="text-xs font-black text-amber-200">
                  ✨ {isTr ? "Tek Dokunuşla Hemen Aç" : "Quick Reveal"}
                </Text>
              </Pressable>
            </>
          ) : target ? (
            /* AÇILMIŞ KAZI KAZAN EŞLEŞME KARTI */
            <View className="w-full max-w-sm rounded-3xl border border-pink-500/50 bg-zinc-900 overflow-hidden">
              <Pressable onPress={() => router.push(`/profile/${target.id}` as any)}>
                <View className="h-[340px] w-full bg-zinc-800 relative">
                  {target.avatar_url ? (
                    <Image
                      source={{ uri: optimizeImageUrl(target.avatar_url, "detail") || target.avatar_url }}
                      className="w-full h-full"
                      resizeMode="cover"
                    />
                  ) : null}
                  <View
                    className="absolute inset-x-0 bottom-0 p-4 pt-12"
                    style={{ backgroundColor: "rgba(9,9,11,0.86)" }}
                  >
                    <View className="flex-row items-center gap-1.5 flex-wrap">
                      <Text className="text-2xl font-black text-white">
                        {target.name}
                        {target.age ? `, ${target.age}` : ""}
                      </Text>
                      {target.is_verified ? <BadgeCheck size={18} color="#38bdf8" /> : null}
                    </View>
                    <View className="flex-row items-center gap-2 mt-1 flex-wrap">
                      <View className="flex-row items-center gap-1">
                        <MapPin size={13} color="#FF007F" />
                        <Text className="text-xs font-semibold text-zinc-300">
                          {target.city || "İstanbul"}
                        </Text>
                      </View>
                      <View className="rounded-full bg-violet-600/30 border border-violet-400/50 px-2.5 py-0.5">
                        <Text className="text-[11px] font-black text-violet-200">
                          %{compat.score} {isTr ? "Vibe Uyumu" : "Vibe Match"}
                        </Text>
                      </View>
                    </View>
                  </View>
                </View>
              </Pressable>

              <View className="p-4 gap-3">
                {target.bio ? (
                  <Text className="text-xs text-zinc-300 leading-5">{target.bio}</Text>
                ) : null}

                {target.favorite_song ? (
                  <View className="flex-row items-center gap-2 rounded-xl bg-zinc-950 border border-emerald-500/30 px-3 py-2">
                    <Music2 size={14} color="#1DB954" />
                    <Text className="text-xs font-semibold text-emerald-200 flex-1" numberOfLines={1}>
                      {target.favorite_song}
                    </Text>
                  </View>
                ) : null}

                {scratch.matched_action === "skip" ? (
                  <View className="rounded-2xl bg-zinc-950 border border-zinc-800 p-3.5 items-center">
                    <Text className="text-xs font-bold text-zinc-400">
                      {isTr
                        ? "Bugünkü kartı geçtin. Yarın yeni bir sürpriz seni bekliyor! 🎟️"
                        : "You skipped today's card. Come back tomorrow for a new one! 🎟️"}
                    </Text>
                  </View>
                ) : (
                  <View className="gap-2.5 pt-1">
                    <Pressable
                      onPress={() => void handleConnectAndChat()}
                      disabled={connecting}
                      className="h-13 flex-row items-center justify-center gap-2 rounded-2xl bg-[#FF007F] active:opacity-90"
                    >
                      {connecting ? (
                        <ActivityIndicator color="#ffffff" />
                      ) : (
                        <>
                          <MessageCircle size={18} color="#ffffff" />
                          <Text className="text-sm font-black text-white">
                            {scratch.thread_id
                              ? isTr
                                ? "Sohbete Devam Et"
                                : "Continue Chat"
                              : isTr
                                ? "💖 Eşleş & Direkt Mesaj Yaz"
                                : "💖 Match & Message Instantly"}
                          </Text>
                        </>
                      )}
                    </Pressable>

                    {!scratch.thread_id ? (
                      <Pressable
                        onPress={() => void handleSkip()}
                        className="h-11 flex-row items-center justify-center gap-1.5 rounded-2xl border border-zinc-800 bg-zinc-950"
                      >
                        <X size={15} color="#a1a1aa" />
                        <Text className="text-xs font-bold text-zinc-400">
                          {isTr ? "Bugünlük Geç" : "Skip Today"}
                        </Text>
                      </Pressable>
                    ) : null}
                  </View>
                )}
              </View>
            </View>
          ) : null}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}
