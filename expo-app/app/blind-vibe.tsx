import React, { useCallback, useEffect, useState } from "react";
import {
  View,
  Text,
  FlatList,
  Pressable,
  Image,
  TextInput,
  ActivityIndicator,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import {
  ChevronLeft,
  EyeOff,
  Unlock,
  Send,
  Sparkles,
  BadgeCheck,
} from "lucide-react-native";
import { apiGet, apiPost } from "../src/api";
import { useUser } from "../src/context/UserContext";
import { useI18n } from "../src/i18n";
import { ListRowSkeleton } from "../src/components/Skeleton";

type PromptDef = {
  key: string;
  title_tr: string;
  title_en: string;
  emoji: string;
};

type BlindCard = {
  id: string;
  user_id: string;
  prompt_key: string;
  answer_text: string;
  updated_at: string;
  age: number | null;
  city: string;
  zodiac_sign: string | null;
  live_vibe: string | null;
  is_verified: boolean;
  is_unlocked: boolean;
  display_name: string;
  avatar_url: string | null;
};

type BlindPayload = {
  prompts: PromptDef[];
  myAnswers: Record<string, string>;
  cards: BlindCard[];
};

export default function BlindVibeScreen() {
  const router = useRouter();
  const { showToast } = useUser();
  const { lang } = useI18n();
  const isTr = lang === "tr";

  const [activePrompt, setActivePrompt] = useState("first_date_vibe");
  const [prompts, setPrompts] = useState<PromptDef[]>([]);
  const [cards, setCards] = useState<BlindCard[]>([]);
  const [myAnswers, setMyAnswers] = useState<Record<string, string>>({});
  const [draftAnswer, setDraftAnswer] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [unlockingId, setUnlockingId] = useState<string | null>(null);

  const load = useCallback(
    async (promptKey = activePrompt) => {
      setLoading(true);
      try {
        const res = await apiGet<BlindPayload>(`/api/blind-vibe?prompt=${encodeURIComponent(promptKey)}`);
        setPrompts(res.prompts || []);
        setCards(res.cards || []);
        setMyAnswers(res.myAnswers || {});
        setDraftAnswer(res.myAnswers?.[promptKey] || "");
      } catch (err) {
        showToast(err instanceof Error ? err.message : "Error", "error");
      } finally {
        setLoading(false);
      }
    },
    [activePrompt, showToast]
  );

  useEffect(() => {
    void load(activePrompt);
  }, [activePrompt, load]);

  const saveAnswer = async () => {
    const clean = draftAnswer.trim();
    if (clean.length < 5) {
      showToast(isTr ? "En az 5 karakter yazmalısın." : "Write at least 5 characters.", "error");
      return;
    }
    setSaving(true);
    try {
      await apiPost("/api/blind-vibe/answer", {
        prompt_key: activePrompt,
        answer_text: clean,
      });
      setMyAnswers((prev) => ({ ...prev, [activePrompt]: clean }));
      showToast(isTr ? "🎭 Kör Vibe cevabın yayınlandı!" : "🎭 Your blind answer is live!", "success");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Error", "error");
    } finally {
      setSaving(false);
    }
  };

  const handleUnlock = async (card: BlindCard) => {
    if (unlockingId) return;
    setUnlockingId(card.user_id);
    try {
      const res = await apiPost<{ ok: boolean; thread_id: string | null }>(
        "/api/blind-vibe/unlock",
        {
          target_user_id: card.user_id,
          quoted_answer: card.answer_text,
        }
      );
      if (res.thread_id) {
        showToast(
          isTr ? "🔓 Fotoğraf açıldı & sohbet başladı!" : "🔓 Profile unlocked & chat started!",
          "success"
        );
        router.push(`/chat/${res.thread_id}` as any);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Error", "error");
    } finally {
      setUnlockingId(null);
    }
  };

  const currentPromptObj = prompts.find((p) => p.key === activePrompt);

  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: "#09090b" }}>
      {/* Header */}
      <View className="flex-row items-center gap-2.5 px-4 py-3 border-b border-zinc-900">
        <Pressable
          onPress={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)/pulse" as any))}
          className="h-10 w-10 items-center justify-center rounded-full bg-zinc-900"
        >
          <ChevronLeft size={22} color="#ffffff" />
        </Pressable>
        <View className="flex-1">
          <Text className="text-lg font-black text-white">
            {isTr ? "🎭 Kör Vibe (Önce Kişilik)" : "🎭 Blind Vibe (Personality First)"}
          </Text>
          <Text className="text-xs text-zinc-400">
            {isTr
              ? "Fotoğraflar gizli! Cevabına vurulduğun kişinin kilidini aç"
              : "Photos stay blurred until you vibe with their answer"}
          </Text>
        </View>
      </View>

      {/* Soru Sekmeleri */}
      <View className="flex-row gap-2 px-4 py-3 border-b border-zinc-900">
        {prompts.map((p) => {
          const active = p.key === activePrompt;
          return (
            <Pressable
              key={p.key}
              onPress={() => setActivePrompt(p.key)}
              className={`flex-1 flex-row items-center justify-center gap-1 py-2 rounded-xl border ${
                active
                  ? "bg-violet-600/25 border-violet-400"
                  : "bg-zinc-900 border-zinc-800"
              }`}
            >
              <Text style={{ fontSize: 14 }}>{p.emoji}</Text>
              <Text
                className={`text-[11px] font-bold ${active ? "text-violet-200" : "text-zinc-400"}`}
                numberOfLines={1}
              >
                {p.key === "first_date_vibe"
                  ? isTr
                    ? "İlk Buluşma"
                    : "First Date"
                  : p.key === "late_night_2am"
                    ? isTr
                      ? "Gece 02:00"
                      : "2 AM"
                    : "Green Flag"}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* Kendi Cevabın Kutusu */}
      {currentPromptObj ? (
        <View className="mx-4 mt-3 rounded-2xl border border-violet-500/35 bg-violet-950/20 p-3.5 gap-2">
          <Text className="text-xs font-black text-violet-200">
            {currentPromptObj.emoji}{" "}
            {isTr ? currentPromptObj.title_tr : currentPromptObj.title_en}
          </Text>
          <View className="flex-row items-center gap-2">
            <TextInput
              value={draftAnswer}
              onChangeText={setDraftAnswer}
              placeholder={
                isTr ? "Kendi samimi cevabını yaz..." : "Share your honest answer..."
              }
              placeholderTextColor="#71717a"
              maxLength={260}
              className="flex-1 h-10 rounded-xl border border-zinc-800 bg-zinc-950 px-3 text-xs text-white"
            />
            <Pressable
              onPress={() => void saveAnswer()}
              disabled={saving}
              className="h-10 px-3.5 items-center justify-center rounded-xl bg-violet-600"
            >
              {saving ? (
                <ActivityIndicator size="small" color="#ffffff" />
              ) : (
                <Send size={14} color="#ffffff" />
              )}
            </Pressable>
          </View>
          {myAnswers[activePrompt] ? (
            <Text className="text-[10px] text-emerald-300 font-semibold">
              ✓ {isTr ? "Cevabın yayında" : "Your answer is live"}
            </Text>
          ) : null}
        </View>
      ) : null}

      {loading ? (
        <View className="pt-4">
          <ListRowSkeleton count={4} />
        </View>
      ) : (
        <FlatList
          data={cards}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{ padding: 14, paddingBottom: 40, gap: 12 }}
          renderItem={({ item }) => (
            <View className="rounded-3xl border border-zinc-800 bg-zinc-900/85 p-4 gap-3">
              <View className="flex-row items-center gap-3">
                <View className="h-13 w-13 rounded-2xl overflow-hidden bg-zinc-800 relative items-center justify-center">
                  {item.avatar_url ? (
                    <Image
                      source={{ uri: item.avatar_url }}
                      blurRadius={item.is_unlocked ? 0 : 22}
                      className="h-full w-full"
                      resizeMode="cover"
                    />
                  ) : null}
                  {!item.is_unlocked ? (
                    <View className="absolute inset-0 bg-black/35 items-center justify-center">
                      <EyeOff size={16} color="#ffffff" />
                    </View>
                  ) : null}
                </View>

                <View className="flex-1">
                  <View className="flex-row items-center gap-1.5">
                    <Text className="text-sm font-black text-white">
                      {item.display_name}
                      {item.age ? `, ${item.age}` : ""}
                    </Text>
                    {item.is_verified ? <BadgeCheck size={13} color="#38bdf8" /> : null}
                  </View>
                  <Text className="text-[11px] text-zinc-400">
                    {item.city}
                    {item.zodiac_sign ? ` · ${item.zodiac_sign}` : ""}
                  </Text>
                </View>

                <View className="rounded-full bg-violet-500/15 border border-violet-500/35 px-2.5 py-1">
                  <Sparkles size={13} color="#c4b5fd" />
                </View>
              </View>

              <View className="rounded-2xl bg-zinc-950 border border-zinc-800/80 p-3.5">
                <Text className="text-sm text-zinc-100 leading-relaxed font-medium">
                  “{item.answer_text}”
                </Text>
              </View>

              <Pressable
                onPress={() => void handleUnlock(item)}
                disabled={unlockingId === item.user_id}
                className="h-11 flex-row items-center justify-center gap-2 rounded-xl bg-violet-600 active:bg-violet-700"
              >
                {unlockingId === item.user_id ? (
                  <ActivityIndicator size="small" color="#ffffff" />
                ) : (
                  <>
                    <Unlock size={15} color="#ffffff" />
                    <Text className="text-xs font-black text-white">
                      {item.is_unlocked
                        ? isTr
                          ? "Sohbete Git"
                          : "Open Chat"
                        : isTr
                          ? "🎭 Fotoğrafı Aç & Cevaba Yanıt Ver"
                          : "🎭 Unlock Photo & Reply to Answer"}
                    </Text>
                  </>
                )}
              </Pressable>
            </View>
          )}
        />
      )}
    </SafeAreaView>
  );
}
