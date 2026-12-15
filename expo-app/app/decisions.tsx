import React, { useCallback, useEffect, useState } from "react";
import {
  View,
  Text,
  FlatList,
  Pressable,
  Image,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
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
  ChevronLeft,
  Heart,
  X,
  RotateCcw,
  BadgeCheck,
  MessageCircle,
  History,
  Sparkles,
} from "lucide-react-native";
import { apiGet, apiPatch } from "../src/api";
import { useUser } from "../src/context/UserContext";
import { useI18n } from "../src/i18n";
import { translateProfileOption } from "../src/i18n/profileOptionTranslations";
import { optimizeImageUrl } from "../src/lib/imageUrl";
import { formatRelativeTime } from "../src/lib/time";
import { AppLoader } from "../src/components/AppLoader";

type DecisionRow = {
  target_user_id: string;
  type: "like" | "pass";
  created_at: string;
  name: string;
  city: string | null;
  age: number | null;
  avatar_url: string | null;
  is_verified: boolean;
  live_vibe: string | null;
  matched: boolean;
  thread_id: string | null;
};

type DecisionFilter = "all" | "like" | "pass" | "matched";

function SpringPill({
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
          scale.value = withSpring(0.95, { damping: 16, stiffness: 320 });
        }}
        onPressOut={() => {
          scale.value = withSpring(1, { damping: 14, stiffness: 260 });
        }}
        className={className}
      >
        {children}
      </Pressable>
    </Animated.View>
  );
}

function AnimatedEmptyDecisions({
  title,
  subtitle,
}: {
  title: string;
  subtitle: string;
}) {
  const breathe = useSharedValue(0);

  useEffect(() => {
    breathe.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 1500, easing: Easing.inOut(Easing.sin) }),
        withTiming(0, { duration: 1500, easing: Easing.inOut(Easing.sin) })
      ),
      -1,
      false
    );
    return () => cancelAnimation(breathe);
  }, [breathe]);

  const haloStyle = useAnimatedStyle(() => ({
    opacity: 0.2 + breathe.value * 0.26,
    transform: [{ scale: 0.94 + breathe.value * 0.16 }],
  }));

  return (
    <Animated.View entering={FadeInDown.duration(380)} className="py-24 items-center px-6">
      <View
        style={{ width: 92, height: 92, alignItems: "center", justifyContent: "center" }}
        className="mb-3"
      >
        <Animated.View
          pointerEvents="none"
          style={[
            {
              position: "absolute",
              width: 92,
              height: 92,
              borderRadius: 46,
              backgroundColor: "rgba(167, 139, 250, 0.18)",
              borderWidth: 1,
              borderColor: "rgba(167, 139, 250, 0.35)",
            },
            haloStyle,
          ]}
        />
        <View className="h-16 w-16 rounded-full bg-zinc-900 border border-violet-500/40 items-center justify-center">
          <History size={28} color="#a78bfa" />
        </View>
      </View>
      <Text className="text-white text-base font-black text-center">{title}</Text>
      <Text className="text-zinc-400 text-xs mt-1.5 text-center max-w-xs leading-5">
        {subtitle}
      </Text>
    </Animated.View>
  );
}

export default function DecisionsHistoryScreen() {
  const router = useRouter();
  const { showToast } = useUser();
  const { t, lang } = useI18n();

  const [filter, setFilter] = useState<DecisionFilter>("all");
  const [rows, setRows] = useState<DecisionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadDecisions = useCallback(
    async (nextFilter: DecisionFilter = filter) => {
      setLoading(true);
      try {
        const list = await apiGet<DecisionRow[]>(`/api/decisions?filter=${nextFilter}`);
        setRows(list);
      } catch (err) {
        showToast(err instanceof Error ? err.message : "Error", "error");
      } finally {
        setLoading(false);
      }
    },
    [filter, showToast]
  );

  useEffect(() => {
    void loadDecisions(filter);
  }, [filter, loadDecisions]);

  const changeDecision = async (item: DecisionRow, nextType: "like" | "pass" | "reset") => {
    setBusyId(item.target_user_id);
    try {
      const res = await apiPatch<{
        ok: boolean;
        type: "like" | "pass" | "reset";
        matched: boolean;
        thread_id: string | null;
      }>(`/api/decisions/${item.target_user_id}`, { type: nextType });

      if (nextType === "reset") {
        setRows((prev) => prev.filter((r) => r.target_user_id !== item.target_user_id));
        showToast(t("decisions.resetDone"), "info");
      } else {
        setRows((prev) =>
          prev
            .map((r) =>
              r.target_user_id === item.target_user_id
                ? {
                    ...r,
                    type: nextType,
                    matched: res.matched,
                    thread_id: res.thread_id || r.thread_id,
                    created_at: new Date().toISOString(),
                  }
                : r
            )
            .filter((r) => {
              if (filter === "like") return r.type === "like";
              if (filter === "pass") return r.type === "pass";
              if (filter === "matched") return r.matched;
              return true;
            })
        );
        if (nextType === "like" && res.matched) {
          showToast(t("swipe.newMatch", { name: item.name }), "success");
        } else {
          showToast(t("decisions.updated"), "success");
        }
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Error", "error");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: "#09090b" }}>
      {/* Header */}
      <Animated.View
        entering={FadeInDown.duration(300)}
        className="flex-row items-center justify-between gap-3 px-4 py-3 border-b border-zinc-900"
      >
        <View className="flex-row items-center gap-3 flex-1 min-w-0">
          <Pressable
            onPress={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)/swipe"))}
            className="h-10 w-10 items-center justify-center rounded-full bg-zinc-900 border border-zinc-800 active:bg-zinc-800"
          >
            <ChevronLeft size={22} color="#ffffff" />
          </Pressable>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text className="text-lg font-black text-white" numberOfLines={1}>
              {t("decisions.title")}
            </Text>
            <Text className="text-xs text-zinc-400" numberOfLines={1}>
              {t("decisions.subtitle")}
            </Text>
          </View>
        </View>
        {rows.length > 0 ? (
          <View className="rounded-full bg-pink-500/15 border border-pink-500/40 px-2.5 py-1">
            <Text className="text-[11px] font-black text-pink-200">{rows.length}</Text>
          </View>
        ) : null}
      </Animated.View>

      {/* Filter Tabs */}
      <View className="flex-row gap-2 px-4 py-3 flex-wrap border-b border-zinc-900/70">
        {(
          [
            { key: "all", label: t("decisions.tabAll") },
            { key: "like", label: t("decisions.tabLikes") },
            { key: "pass", label: t("decisions.tabPasses") },
            { key: "matched", label: t("decisions.tabMatches") },
          ] as const
        ).map((tabItem) => {
          const active = filter === tabItem.key;
          return (
            <SpringPill
              key={tabItem.key}
              onPress={() => setFilter(tabItem.key)}
              style={
                active
                  ? {
                      shadowColor: "#FF007F",
                      shadowOpacity: 0.35,
                      shadowRadius: 8,
                      elevation: 4,
                    }
                  : undefined
              }
              className={`rounded-full px-3.5 py-2 border ${
                active
                  ? "bg-[#FF007F] border-pink-400"
                  : "bg-zinc-900 border-zinc-800"
              }`}
            >
              <Text className={`text-xs font-black ${active ? "text-white" : "text-zinc-400"}`}>
                {tabItem.label}
              </Text>
            </SpringPill>
          );
        })}
      </View>

      {loading ? (
        <View className="flex-1 items-center justify-center">
          <AppLoader size="lg" accentColor="#FF007F" />
        </View>
      ) : (
        <FlatList
          style={{ flex: 1 }}
          data={rows}
          keyExtractor={(item) => item.target_user_id}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ padding: 14, paddingBottom: 40, gap: 11 }}
          ListEmptyComponent={
            <AnimatedEmptyDecisions
              title={t("decisions.empty")}
              subtitle={t("decisions.emptySub")}
            />
          }
          renderItem={({ item, index }) => {
            const av = optimizeImageUrl(item.avatar_url, "avatar");
            const isBusy = busyId === item.target_user_id;
            const ringColor = item.matched
              ? "#FF007F"
              : item.type === "like"
                ? "#34d399"
                : "#52525b";

            return (
              <Animated.View
                entering={FadeInDown.delay(Math.min(index, 8) * 45).duration(340)}
                style={
                  item.matched
                    ? {
                        shadowColor: "#FF007F",
                        shadowOpacity: 0.14,
                        shadowRadius: 12,
                        elevation: 3,
                      }
                    : undefined
                }
                className={`rounded-2xl border p-3.5 gap-3 ${
                  item.matched
                    ? "border-pink-500/40 bg-pink-950/15"
                    : "border-zinc-800/85 bg-zinc-900/75"
                }`}
              >
                <Pressable
                  onPress={() => router.push(`/profile/${item.target_user_id}` as any)}
                  className="flex-row items-center gap-3 active:opacity-85"
                >
                  <View
                    style={{
                      width: 56,
                      height: 56,
                      borderRadius: 28,
                      padding: 2,
                      borderWidth: 2,
                      borderColor: ringColor,
                      backgroundColor: "#09090b",
                    }}
                  >
                    {av ? (
                      <Image
                        source={{ uri: av }}
                        style={{ width: "100%", height: "100%", borderRadius: 26 }}
                        resizeMode="cover"
                      />
                    ) : (
                      <View className="w-full h-full rounded-full bg-zinc-800 items-center justify-center">
                        <Text className="text-base font-black text-white">
                          {item.name.slice(0, 1)}
                        </Text>
                      </View>
                    )}
                  </View>

                  <View style={{ flex: 1, minWidth: 0 }}>
                    <View className="flex-row items-center gap-1.5 flex-wrap">
                      <Text className="text-sm font-black text-white" numberOfLines={1}>
                        {item.name}
                        {item.age ? `, ${item.age}` : ""}
                      </Text>
                      {item.is_verified ? <BadgeCheck size={14} color="#38bdf8" /> : null}
                      <View
                        className={`rounded-full px-2 py-0.5 border ${
                          item.matched
                            ? "bg-pink-500/20 border-pink-400/45"
                            : item.type === "like"
                              ? "bg-emerald-500/20 border-emerald-400/45"
                              : "bg-zinc-800 border-zinc-700"
                        }`}
                      >
                        <Text
                          className={`text-[10px] font-black ${
                            item.matched
                              ? "text-pink-200"
                              : item.type === "like"
                                ? "text-emerald-200"
                                : "text-zinc-400"
                          }`}
                        >
                          {item.matched
                            ? t("decisions.matchedBadge")
                            : item.type === "like"
                              ? t("decisions.likedBadge")
                              : t("decisions.passedBadge")}
                        </Text>
                      </View>
                    </View>
                    <Text className="text-xs text-zinc-400 mt-0.5" numberOfLines={1}>
                      {item.city || "İstanbul"} · {formatRelativeTime(item.created_at, lang)}
                    </Text>
                    {item.live_vibe ? (
                      <View className="flex-row items-center gap-1 mt-1">
                        <Sparkles size={10} color="#f472b6" />
                        <Text className="text-[11px] font-semibold text-pink-200/90" numberOfLines={1}>
                          {translateProfileOption(item.live_vibe, lang)}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                </Pressable>

                {/* Tek Dokunuşla Karar Değiştirme */}
                <View className="flex-row items-center gap-2 flex-wrap">
                  {isBusy ? (
                    <View className="py-1 px-2">
                      <AppLoader size="xs" accentColor="#FF007F" />
                    </View>
                  ) : (
                    <>
                      {item.type === "pass" ? (
                        <SpringPill
                          onPress={() => void changeDecision(item, "like")}
                          style={{ flex: 1, minWidth: 108 }}
                          className="h-10 flex-row items-center justify-center gap-1.5 rounded-xl bg-[#FF007F]"
                        >
                          <Heart size={13} color="#ffffff" fill="#ffffff" />
                          <Text className="text-xs font-black text-white">
                            {t("decisions.switchToLike")}
                          </Text>
                        </SpringPill>
                      ) : (
                        <SpringPill
                          onPress={() => void changeDecision(item, "pass")}
                          style={{ flex: 1, minWidth: 108 }}
                          className="h-10 flex-row items-center justify-center gap-1.5 rounded-xl border border-rose-500/45 bg-rose-950/35"
                        >
                          <X size={13} color="#fb7185" strokeWidth={2.5} />
                          <Text className="text-xs font-bold text-rose-200">
                            {t("decisions.switchToPass")}
                          </Text>
                        </SpringPill>
                      )}

                      {item.matched && item.thread_id ? (
                        <SpringPill
                          onPress={() => router.push(`/chat/${item.thread_id}` as any)}
                          className="h-10 px-3.5 flex-row items-center justify-center gap-1.5 rounded-xl bg-violet-600"
                        >
                          <MessageCircle size={13} color="#ffffff" />
                          <Text className="text-xs font-black text-white">{t("tabs.chat")}</Text>
                        </SpringPill>
                      ) : null}

                      <SpringPill
                        onPress={() => void changeDecision(item, "reset")}
                        className="h-10 px-3 flex-row items-center justify-center gap-1 rounded-xl border border-zinc-800 bg-zinc-950"
                      >
                        <RotateCcw size={12} color="#a1a1aa" />
                        <Text className="text-xs font-semibold text-zinc-300">
                          {t("decisions.reset")}
                        </Text>
                      </SpringPill>
                    </>
                  )}
                </View>
              </Animated.View>
            );
          }}
        />
      )}
    </SafeAreaView>
  );
}
