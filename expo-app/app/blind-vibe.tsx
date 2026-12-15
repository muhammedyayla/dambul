import React, { useCallback, useEffect, useState } from "react";
import {
  View,
  Text,
  FlatList,
  Pressable,
  Image,
  TextInput,
  ScrollView,
  useWindowDimensions,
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
  EyeOff,
  Unlock,
  Send,
  Sparkles,
  BadgeCheck,
  MessageCircle,
} from "lucide-react-native";
import { apiGet, apiPost } from "../src/api";
import { useUser } from "../src/context/UserContext";
import { useI18n } from "../src/i18n";
import { translateProfileOption } from "../src/i18n/profileOptionTranslations";
import { AppLoader } from "../src/components/AppLoader";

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

function SpringPress({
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
          scale.value = withSpring(0.96, { damping: 16, stiffness: 320 });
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

function AnimatedEmptyBlind({ title, subtitle }: { title: string; subtitle: string }) {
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
    opacity: 0.22 + breathe.value * 0.3,
    transform: [{ scale: 0.94 + breathe.value * 0.16 }],
  }));

  return (
    <Animated.View entering={FadeInDown.duration(380)} className="py-16 items-center px-6">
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
              backgroundColor: "rgba(167, 139, 250, 0.2)",
              borderWidth: 1,
              borderColor: "rgba(167, 139, 250, 0.4)",
            },
            haloStyle,
          ]}
        />
        <View className="h-16 w-16 rounded-full bg-zinc-900 border border-violet-500/45 items-center justify-center">
          <EyeOff size={28} color="#c4b5fd" />
        </View>
      </View>
      <Text className="text-white text-sm font-black text-center">{title}</Text>
      <Text className="text-zinc-400 text-xs mt-1.5 text-center max-w-xs leading-5">
        {subtitle}
      </Text>
    </Animated.View>
  );
}

export default function BlindVibeScreen() {
  const router = useRouter();
  const { width: screenWidth } = useWindowDimensions();
  const { showToast } = useUser();
  const { lang } = useI18n();
  const isTr = lang === "tr";

  const numColumns = screenWidth >= 900 ? 2 : 1;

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
        const res = await apiGet<BlindPayload>(
          `/api/blind-vibe?prompt=${encodeURIComponent(promptKey)}`
        );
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
      showToast(
        isTr ? "En az 5 karakter yazmalısın." : "Write at least 5 characters.",
        "error"
      );
      return;
    }
    setSaving(true);
    try {
      await apiPost("/api/blind-vibe/answer", {
        prompt_key: activePrompt,
        answer_text: clean,
      });
      setMyAnswers((prev) => ({ ...prev, [activePrompt]: clean }));
      showToast(
        isTr ? "🎭 Kör Vibe cevabın yayınlandı!" : "🎭 Your blind answer is live!",
        "success"
      );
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
      <Animated.View
        entering={FadeInDown.duration(300)}
        className="flex-row items-center gap-2.5 px-4 py-3 border-b border-zinc-900"
      >
        <Pressable
          onPress={() =>
            router.canGoBack() ? router.back() : router.replace("/(tabs)/pulse" as any)
          }
          className="h-10 w-10 items-center justify-center rounded-full bg-zinc-900 border border-zinc-800 active:bg-zinc-800"
        >
          <ChevronLeft size={22} color="#ffffff" />
        </Pressable>
        <View className="flex-1 min-w-0">
          <Text className="text-base font-black text-white" numberOfLines={1}>
            {isTr ? "🎭 Kör Vibe (Önce Kişilik)" : "🎭 Blind Vibe (Personality First)"}
          </Text>
          <Text className="text-[11px] text-zinc-400" numberOfLines={1}>
            {isTr
              ? "Fotoğraflar gizli! Cevabına vurulduğun kişinin kilidini aç"
              : "Photos stay blurred until you vibe with their answer"}
          </Text>
        </View>
        {cards.length > 0 ? (
          <View className="rounded-full bg-violet-500/20 border border-violet-400/40 px-2.5 py-1">
            <Text className="text-[11px] font-black text-violet-200">{cards.length}</Text>
          </View>
        ) : null}
      </Animated.View>

      {/* Soru Sekmeleri — Sabit Yükseklikli Yatay Kaydırılabilir */}
      <View style={{ height: 56, flexShrink: 0 }} className="border-b border-zinc-900 justify-center">
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ paddingHorizontal: 14, gap: 8, alignItems: "center", height: 56 }}
        >
          {prompts.map((p) => {
            const active = p.key === activePrompt;
            const shortLabel =
              p.key === "first_date_vibe"
                ? isTr
                  ? "İlk Buluşma"
                  : "First Date"
                : p.key === "late_night_2am"
                  ? isTr
                    ? "Gece 02:00"
                    : "2 AM"
                  : "Green Flag";
            return (
              <SpringPress
                key={p.key}
                onPress={() => setActivePrompt(p.key)}
                style={
                  active
                    ? {
                        shadowColor: "#a78bfa",
                        shadowOpacity: 0.3,
                        shadowRadius: 8,
                        elevation: 3,
                      }
                    : undefined
                }
                className={`h-10 flex-row items-center justify-center gap-1.5 px-4 rounded-full border ${
                  active
                    ? "bg-violet-600/30 border-violet-400"
                    : "bg-zinc-900 border-zinc-800"
                }`}
              >
                <Text style={{ fontSize: 14 }}>{p.emoji}</Text>
                <Text
                  className={`text-xs font-black ${active ? "text-violet-100" : "text-zinc-300"}`}
                  numberOfLines={1}
                >
                  {shortLabel}
                </Text>
              </SpringPress>
            );
          })}
        </ScrollView>
      </View>

      {/* Kendi Cevabın Kutusu */}
      {currentPromptObj ? (
        <Animated.View
          entering={FadeInDown.delay(60).duration(340)}
          className="mx-4 mt-3 rounded-2xl border border-violet-500/40 bg-violet-950/20 p-3.5 gap-2"
        >
          <View className="flex-row items-start justify-between gap-2">
            <Text className="text-xs font-black text-violet-100 leading-5 flex-1">
              {currentPromptObj.emoji}{" "}
              {isTr ? currentPromptObj.title_tr : currentPromptObj.title_en}
            </Text>
            <Text className="text-[10px] font-bold text-zinc-500">
              {draftAnswer.length}/260
            </Text>
          </View>
          <View className="flex-row items-center gap-2">
            <TextInput
              value={draftAnswer}
              onChangeText={setDraftAnswer}
              placeholder={
                isTr ? "Kendi samimi cevabını yaz..." : "Share your honest answer..."
              }
              placeholderTextColor="#71717a"
              maxLength={260}
              className="flex-1 h-11 rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 text-xs text-white"
            />
            <SpringPress
              onPress={() => void saveAnswer()}
              disabled={saving}
              style={{
                shadowColor: "#a78bfa",
                shadowOpacity: 0.35,
                shadowRadius: 8,
                elevation: 4,
              }}
              className="h-11 w-11 items-center justify-center rounded-xl bg-violet-600"
            >
              {saving ? (
                <AppLoader size="xs" accentColor="#c4b5fd" />
              ) : (
                <Send size={16} color="#ffffff" />
              )}
            </SpringPress>
          </View>
          {myAnswers[activePrompt] ? (
            <Text className="text-[11px] text-emerald-300 font-bold">
              ✓ {isTr ? "Cevabın yayında" : "Your answer is live"}
            </Text>
          ) : null}
        </Animated.View>
      ) : null}

      {loading ? (
        <View className="flex-1 items-center justify-center">
          <AppLoader size="lg" accentColor="#a78bfa" />
        </View>
      ) : (
        <FlatList
          style={{ flex: 1 }}
          key={`blind-${numColumns}`}
          data={cards}
          numColumns={numColumns}
          keyExtractor={(item) => item.id}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ padding: 14, paddingBottom: 40, gap: 12 }}
          columnWrapperStyle={numColumns > 1 ? { gap: 12 } : undefined}
          ListEmptyComponent={
            <AnimatedEmptyBlind
              title={
                isTr ? "Bu soruya henüz cevap gelmemiş" : "No answers for this prompt yet"
              }
              subtitle={
                isTr
                  ? "İlk samimi cevabı sen paylaş, zihninle eşleşenleri keşfet!"
                  : "Be the first to share your honest answer and spark a blind match!"
              }
            />
          }
          renderItem={({ item, index }) => (
            <Animated.View
              entering={FadeInDown.delay(Math.min(index, 8) * 50).duration(360)}
              style={[
                numColumns > 1 ? { flex: 1 } : undefined,
                {
                  shadowColor: item.is_unlocked ? "#34d399" : "#a78bfa",
                  shadowOpacity: 0.14,
                  shadowRadius: 14,
                  elevation: 3,
                },
              ]}
              className={`rounded-3xl border p-4 gap-3 ${
                item.is_unlocked
                  ? "border-emerald-500/35 bg-zinc-900/90"
                  : "border-violet-500/30 bg-zinc-900/90"
              }`}
            >
              <View className="flex-row items-center gap-3">
                {/* Glowing Avatar Frame */}
                <View
                  style={{
                    width: 56,
                    height: 56,
                    borderRadius: 18,
                    padding: 2,
                    borderWidth: 2,
                    borderColor: item.is_unlocked ? "#34d399" : "#a78bfa",
                    backgroundColor: "#09090b",
                  }}
                >
                  <View className="w-full h-full rounded-2xl overflow-hidden bg-zinc-800 relative items-center justify-center">
                    {item.avatar_url ? (
                      <Image
                        source={{ uri: item.avatar_url }}
                        blurRadius={item.is_unlocked ? 0 : 22}
                        style={{ width: "100%", height: "100%" }}
                        resizeMode="cover"
                      />
                    ) : (
                      <Text className="text-base font-black text-white">
                        {item.display_name.slice(0, 1)}
                      </Text>
                    )}
                    {!item.is_unlocked ? (
                      <View
                        style={{
                          position: "absolute",
                          top: 0,
                          left: 0,
                          right: 0,
                          bottom: 0,
                          backgroundColor: "rgba(9, 9, 11, 0.38)",
                          alignItems: "center",
                          justifyContent: "center",
                        }}
                      >
                        <EyeOff size={16} color="#ffffff" />
                      </View>
                    ) : null}
                  </View>
                </View>

                <View className="flex-1 min-w-0">
                  <View className="flex-row items-center gap-1.5">
                    <Text
                      className="text-sm font-black text-white flex-shrink"
                      numberOfLines={1}
                    >
                      {item.display_name}
                      {item.age ? `, ${item.age}` : ""}
                    </Text>
                    {item.is_verified ? <BadgeCheck size={14} color="#38bdf8" /> : null}
                  </View>
                  <Text className="text-xs text-zinc-400 mt-0.5" numberOfLines={1}>
                    {item.city}
                    {item.zodiac_sign
                      ? ` · ${translateProfileOption(item.zodiac_sign, lang)}`
                      : ""}
                  </Text>
                  {item.live_vibe ? (
                    <Text
                      className="text-[11px] font-semibold text-violet-300 mt-0.5"
                      numberOfLines={1}
                    >
                      {translateProfileOption(item.live_vibe, lang)}
                    </Text>
                  ) : null}
                </View>

                <View
                  className={`h-8 w-8 rounded-full border items-center justify-center flex-shrink-0 ${
                    item.is_unlocked
                      ? "bg-emerald-500/15 border-emerald-400/45"
                      : "bg-violet-500/15 border-violet-400/40"
                  }`}
                >
                  <Sparkles
                    size={14}
                    color={item.is_unlocked ? "#34d399" : "#c4b5fd"}
                  />
                </View>
              </View>

              {/* Quote Answer Card */}
              <View className="flex-row rounded-2xl bg-zinc-950 border border-zinc-800/85 overflow-hidden">
                <View
                  style={{
                    width: 4,
                    backgroundColor: item.is_unlocked ? "#34d399" : "#a78bfa",
                  }}
                />
                <View className="flex-1 p-3.5">
                  <Text className="text-sm text-zinc-100 leading-5 font-medium">
                    “{item.answer_text}”
                  </Text>
                </View>
              </View>

              <SpringPress
                onPress={() => void handleUnlock(item)}
                disabled={unlockingId === item.user_id}
                style={{
                  shadowColor: item.is_unlocked ? "#FF007F" : "#a78bfa",
                  shadowOpacity: 0.32,
                  shadowRadius: 10,
                  elevation: 4,
                }}
                className={`h-12 flex-row items-center justify-center gap-2 rounded-2xl px-4 ${
                  item.is_unlocked ? "bg-[#FF007F]" : "bg-violet-600"
                }`}
              >
                {unlockingId === item.user_id ? (
                  <AppLoader size="xs" accentColor="#ffffff" />
                ) : (
                  <>
                    {item.is_unlocked ? (
                      <MessageCircle size={15} color="#ffffff" />
                    ) : (
                      <Unlock size={15} color="#ffffff" />
                    )}
                    <Text className="text-xs font-black text-white" numberOfLines={1}>
                      {item.is_unlocked
                        ? isTr
                          ? "Sohbete Git"
                          : "Open Chat"
                        : isTr
                          ? "Fotoğrafı Aç & Cevaba Yanıt Ver"
                          : "Unlock Photo & Reply"}
                    </Text>
                  </>
                )}
              </SpringPress>
            </Animated.View>
          )}
        />
      )}
    </SafeAreaView>
  );
}
