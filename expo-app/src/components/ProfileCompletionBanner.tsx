import React, { useMemo, useState } from "react";
import { View, Text, Pressable } from "react-native";
import { useRouter } from "expo-router";
import { Sparkles, ChevronRight, X } from "lucide-react-native";
import type { SessionUser } from "../types";

export function ProfileCompletionBanner({
  user,
  compact = false,
}: {
  user: SessionUser | null;
  compact?: boolean;
}) {
  const router = useRouter();
  const [dismissed, setDismissed] = useState(false);

  const missingInfo = useMemo(() => {
    if (!user) return { missingSteps: 0, percent: 100, nextHint: "" };
    const checks = [
      { done: Boolean(user.bio && user.bio.trim().length >= 8), label: "Kendinden kısaca bahset" },
      { done: Boolean(user.looking_for && user.zodiac_sign), label: "Ne aradığını & burcunu seç" },
      {
        done: Boolean(
          user.alcohol_habit || user.smoking_habit || user.education_level || user.personality_type
        ),
        label: "Yaşam tarzı detaylarını ekle",
      },
      {
        done: Boolean(
          (user.spotify_username && user.spotify_username.trim().length > 0) ||
            (user.music_genres && user.music_genres.length > 0)
        ),
        label: "Spotify hesabını bağla",
      },
    ];
    const doneCount = checks.filter((c) => c.done).length;
    const missingSteps = checks.length - doneCount;
    const firstMissing = checks.find((c) => !c.done)?.label || "";
    const percent = Math.round(((doneCount + 2) / (checks.length + 2)) * 100);
    return { missingSteps, percent, nextHint: firstMissing };
  }, [user]);

  if (!user || dismissed || missingInfo.missingSteps === 0) return null;

  return (
    <Pressable
      onPress={() => router.push("/settings" as any)}
      className={`rounded-2xl border border-pink-500/40 bg-zinc-900/95 active:opacity-90 ${
        compact ? "px-3.5 py-2.5" : "p-4"
      }`}
      style={{
        shadowColor: "#FF007F",
        shadowOpacity: 0.18,
        shadowRadius: 12,
        elevation: 4,
      }}
    >
      <View className="flex-row items-center gap-3">
        <View className="h-10 w-10 rounded-xl bg-pink-600/20 border border-pink-500/40 items-center justify-center">
          <Sparkles size={18} color="#f472b6" />
        </View>
        <View className="flex-1 min-w-0">
          <View className="flex-row items-center gap-2">
            <Text className="text-xs font-black text-white" numberOfLines={1}>
              Profilini {missingInfo.missingSteps} adımda tamamla ✨
            </Text>
            <View className="rounded-full bg-pink-600/25 px-2 py-0.5">
              <Text className="text-[10px] font-black text-pink-300">%{missingInfo.percent}</Text>
            </View>
          </View>
          <Text className="text-[11px] text-zinc-400 mt-0.5" numberOfLines={1}>
            Sıradaki: {missingInfo.nextHint} — daha iyi eşleşmeler al
          </Text>
        </View>
        <ChevronRight size={16} color="#f472b6" />
        <Pressable
          hitSlop={8}
          onPress={(e) => {
            e.stopPropagation();
            setDismissed(true);
          }}
          className="h-7 w-7 rounded-full bg-zinc-800/80 items-center justify-center"
        >
          <X size={13} color="#a1a1aa" />
        </Pressable>
      </View>

      {!compact ? (
        <View className="mt-3 h-1.5 w-full rounded-full bg-zinc-800 overflow-hidden">
          <View
            style={{ width: `${missingInfo.percent}%`, backgroundColor: "#FF007F" }}
            className="h-full rounded-full"
          />
        </View>
      ) : null}
    </Pressable>
  );
}
