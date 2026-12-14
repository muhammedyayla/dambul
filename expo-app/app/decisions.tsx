import React, { useCallback, useEffect, useState } from "react";
import {
  View,
  Text,
  FlatList,
  Pressable,
  Image,
  ActivityIndicator,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import {
  ChevronLeft,
  Heart,
  X,
  RotateCcw,
  BadgeCheck,
  MessageCircle,
  History,
} from "lucide-react-native";
import { apiGet, apiPatch } from "../src/api";
import { useUser } from "../src/context/UserContext";
import { useI18n } from "../src/i18n";
import { optimizeImageUrl } from "../src/lib/imageUrl";
import { formatRelativeTime } from "../src/lib/time";
import { ListRowSkeleton } from "../src/components/Skeleton";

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
      <View className="flex-row items-center gap-3 px-4 py-3 border-b border-zinc-900">
        <Pressable
          onPress={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)/swipe"))}
          className="h-10 w-10 items-center justify-center rounded-full bg-zinc-900 active:bg-zinc-800"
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
            <Pressable
              key={tabItem.key}
              onPress={() => setFilter(tabItem.key)}
              className={`rounded-full px-3.5 py-1.5 border ${
                active
                  ? "bg-[#FF007F] border-[#FF007F]"
                  : "bg-zinc-900 border-zinc-800"
              }`}
            >
              <Text className={`text-xs font-bold ${active ? "text-white" : "text-zinc-400"}`}>
                {tabItem.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {loading ? (
        <View className="pt-4">
          <ListRowSkeleton count={6} />
        </View>
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(item) => item.target_user_id}
          contentContainerStyle={{ padding: 14, paddingBottom: 40, gap: 10 }}
          ListEmptyComponent={
            <View className="py-24 items-center px-6">
              <View className="h-16 w-16 rounded-full bg-zinc-900 border border-zinc-800 items-center justify-center mb-3">
                <History size={28} color="#a78bfa" />
              </View>
              <Text className="text-white text-base font-black text-center">
                {t("decisions.empty")}
              </Text>
              <Text className="text-zinc-500 text-xs mt-1 text-center max-w-xs">
                {t("decisions.emptySub")}
              </Text>
            </View>
          }
          renderItem={({ item }) => {
            const av = optimizeImageUrl(item.avatar_url, "avatar");
            const isBusy = busyId === item.target_user_id;
            return (
              <View className="rounded-2xl border border-zinc-800/80 bg-zinc-900/70 p-3.5 gap-3">
                <Pressable
                  onPress={() => router.push(`/profile/${item.target_user_id}` as any)}
                  className="flex-row items-center gap-3"
                >
                  {av ? (
                    <Image source={{ uri: av }} style={{ width: 52, height: 52 }} className="rounded-full bg-zinc-800" resizeMode="cover" />
                  ) : (
                    <View style={{ width: 52, height: 52 }} className="rounded-full bg-zinc-800 items-center justify-center">
                      <Text className="text-base font-bold text-white">
                        {item.name.slice(0, 1)}
                      </Text>
                    </View>
                  )}

                  <View style={{ flex: 1, minWidth: 0 }}>
                    <View className="flex-row items-center gap-1.5 flex-wrap">
                      <Text className="text-sm font-black text-white" numberOfLines={1}>
                        {item.name}
                        {item.age ? `, ${item.age}` : ""}
                      </Text>
                      {item.is_verified ? <BadgeCheck size={14} color="#38bdf8" /> : null}
                      <View
                        className={`rounded-full px-2 py-0.5 ${
                          item.matched
                            ? "bg-pink-500/20"
                            : item.type === "like"
                              ? "bg-emerald-500/20"
                              : "bg-zinc-800"
                        }`}
                      >
                        <Text
                          className={`text-[10px] font-black ${
                            item.matched
                              ? "text-pink-300"
                              : item.type === "like"
                                ? "text-emerald-300"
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
                  </View>
                </Pressable>

                {/* Tek Dokunuşla Karar Değiştirme */}
                <View className="flex-row items-center gap-2 flex-wrap">
                  {isBusy ? (
                    <ActivityIndicator size="small" color="#FF007F" />
                  ) : (
                    <>
                      {item.type === "pass" ? (
                        <Pressable
                          onPress={() => void changeDecision(item, "like")}
                          className="flex-1 min-w-[100px] h-9 flex-row items-center justify-center gap-1.5 rounded-xl bg-[#FF007F] active:opacity-90"
                        >
                          <Heart size={13} color="#ffffff" fill="#ffffff" />
                          <Text className="text-xs font-black text-white">
                            {t("decisions.switchToLike")}
                          </Text>
                        </Pressable>
                      ) : (
                        <Pressable
                          onPress={() => void changeDecision(item, "pass")}
                          className="flex-1 min-w-[100px] h-9 flex-row items-center justify-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-950/30 active:bg-rose-950/60"
                        >
                          <X size={13} color="#fb7185" strokeWidth={2.5} />
                          <Text className="text-xs font-bold text-rose-300">
                            {t("decisions.switchToPass")}
                          </Text>
                        </Pressable>
                      )}

                      {item.matched && item.thread_id ? (
                        <Pressable
                          onPress={() => router.push(`/chat/${item.thread_id}` as any)}
                          className="h-9 px-3 flex-row items-center justify-center gap-1.5 rounded-xl bg-violet-600 active:bg-violet-700"
                        >
                          <MessageCircle size={13} color="#ffffff" />
                          <Text className="text-xs font-bold text-white">{t("tabs.chat")}</Text>
                        </Pressable>
                      ) : null}

                      <Pressable
                        onPress={() => void changeDecision(item, "reset")}
                        className="h-9 px-3 flex-row items-center justify-center gap-1 rounded-xl border border-zinc-800 bg-zinc-950 active:bg-zinc-800"
                      >
                        <RotateCcw size={12} color="#a1a1aa" />
                        <Text className="text-xs font-semibold text-zinc-300">
                          {t("decisions.reset")}
                        </Text>
                      </Pressable>
                    </>
                  )}
                </View>
              </View>
            );
          }}
        />
      )}
    </SafeAreaView>
  );
}
