import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  View,
  Text,
  FlatList,
  TextInput,
  Pressable,
  Image,
  KeyboardAvoidingView,
  Platform,
  Modal,
  Share,
} from "react-native";
import { AppLoader } from "../../src/components/AppLoader";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import {
  ChevronLeft,
  Send,
  Check,
  CheckCheck,
  BadgeCheck,
  EyeOff,
  ShieldCheck,
  Sparkles,
  HeartHandshake,
  X,
} from "lucide-react-native";
import { apiGet, apiPost } from "../../src/api";
import { useUser } from "../../src/context/UserContext";
import { useI18n } from "../../src/i18n";
import { optimizeImageUrl } from "../../src/lib/imageUrl";
import { formatRelativeTime } from "../../src/lib/time";
import {
  buildSmartIcebreakers,
  computeVibeCompatibility,
} from "../../src/lib/vibeCompatibility";

type Msg = {
  id: string;
  sender_id: string;
  body: string;
  created_at: string;
  delivered_at?: string | null;
  read_at?: string | null;
  status?: "sent" | "delivered" | "read";
};

type ThreadOther = {
  id: string;
  name: string;
  avatar_url: string | null;
  city: string | null;
  is_verified?: boolean;
  last_active_at?: string | null;
  live_vibe?: string | null;
  looking_for?: string | null;
  lifestyle_tags?: string[] | null;
  favorite_activities?: string[] | null;
  sports?: string[] | null;
  personality_humor?: number;
  personality_energy?: number;
  personality_lifestyle?: number;
  personality_first_step?: number;
  personality_love_language?: number;
  personality_weekend?: number;
};

type MessagesPayload = {
  messages: Msg[];
  other: ThreadOther | null;
  can_see_read_receipts: boolean;
};

export default function ChatThreadScreen() {
  const { threadId } = useLocalSearchParams<{ threadId: string }>();
  const router = useRouter();
  const { user, refreshUnreadChat, showToast } = useUser();
  const { t, lang } = useI18n();
  const isTr = lang === "tr";

  const [messages, setMessages] = useState<Msg[]>([]);
  const [other, setOther] = useState<ThreadOther | null>(null);
  const [canSeeReadReceipts, setCanSeeReadReceipts] = useState(true);
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(true);
  const [safetyOpen, setSafetyOpen] = useState(false);
  const [closingThread, setClosingThread] = useState(false);
  const flatListRef = useRef<FlatList>(null);
  const insets = useSafeAreaInsets();

  const compatibility = computeVibeCompatibility(user, other);
  const icebreakers = buildSmartIcebreakers(user, other, lang);

  const fetchMessages = useCallback(
    async (isInitial = false) => {
      if (!threadId) return;
      try {
        const res = await apiGet<MessagesPayload | Msg[]>(`/api/chat/${threadId}/messages`);
        if (Array.isArray(res)) {
          setMessages(res);
        } else {
          setMessages(res.messages || []);
          setOther(res.other || null);
          setCanSeeReadReceipts(res.can_see_read_receipts !== false);
        }
        void refreshUnreadChat();
      } catch {
        /* ignore */
      } finally {
        if (isInitial) setLoading(false);
      }
    },
    [threadId, refreshUnreadChat]
  );

  useEffect(() => {
    void fetchMessages(true);
    // Ekran açıkken okundu durumlarını ve yeni mesajları 5 sn'de bir güncelle
    const timer = setInterval(() => {
      void fetchMessages(false);
    }, 5000);
    return () => clearInterval(timer);
  }, [fetchMessages]);

  const send = async (overrideBody?: string) => {
    const body = (overrideBody ?? text).trim();
    if (!threadId || !body) return;
    if (!overrideBody) setText("");

    try {
      const m = await apiPost<Msg>(`/api/chat/${threadId}/messages`, { body });
      setMessages((prev) =>
        prev.some((x) => x.id === m.id)
          ? prev
          : [...prev, { ...m, status: m.status || "delivered" }].sort(
              (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
            )
      );
      setTimeout(() => flatListRef.current?.scrollToEnd({ animated: true }), 80);
    } catch {
      if (!overrideBody) setText(body);
    }
  };

  const handleShareSafeDate = async () => {
    const partnerName = other?.name || "Dambull";
    const place = other?.city || "İstanbul";
    const msg = isTr
      ? `🛡️ Dambull Güvenli Buluşma Bildirimi:\nBugün ${partnerName} (${place}) ile buluşuyorum. Her şey yolunda olduğunda haber vereceğim.`
      : `🛡️ Dambull Safe Date Check-In:\nI'm meeting ${partnerName} (${place}) today. I'll text you once I'm safe!`;
    try {
      await Share.share({ message: msg });
    } catch {
      showToast(isTr ? "Paylaşım açılamadı." : "Could not open share sheet.", "error");
    }
  };

  const handleRespectfulClose = async () => {
    if (!threadId || closingThread) return;
    setClosingThread(true);
    try {
      const note = isTr
        ? "Tanıştığıma memnun oldum ama aradığım enerjiyi hissedemedim. Sana harika bir yolculuk dilerim! ✨"
        : "It was really nice chatting with you, though I didn't feel the spark I'm looking for. Wishing you the very best! ✨";
      await apiPost(`/api/chat/${threadId}/close`, { note });
      setSafetyOpen(false);
      showToast(
        isTr ? "Nazik veda mesajı gönderildi 🕊️" : "Respectful closure sent 🕊️",
        "info"
      );
      void fetchMessages(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : t("common.error"), "error");
    } finally {
      setClosingThread(false);
    }
  };

  const otherAvatar = optimizeImageUrl(other?.avatar_url, "avatar");

  return (
    <SafeAreaView className="flex-1 bg-zinc-950">
      {/* Header */}
      <View className="flex-row items-center border-b border-zinc-900 px-4 py-3 gap-2.5">
        <Pressable
          onPress={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)/chat"))}
          className="h-10 w-10 items-center justify-center rounded-full bg-zinc-900 active:bg-zinc-800"
        >
          <ChevronLeft size={22} color="#ffffff" />
        </Pressable>

        <Pressable
          onPress={() => other?.id && router.push(`/profile/${other.id}` as any)}
          className="flex-row items-center gap-2.5 flex-1 min-w-0"
        >
          {otherAvatar ? (
            <Image source={{ uri: otherAvatar }} className="h-9 w-9 rounded-full bg-zinc-800" />
          ) : other ? (
            <View className="h-9 w-9 rounded-full bg-zinc-800 items-center justify-center">
              <Text className="text-sm font-bold text-white">{other.name.slice(0, 1)}</Text>
            </View>
          ) : null}
          <View style={{ flex: 1, minWidth: 0 }}>
            <View className="flex-row items-center gap-1">
              <Text className="text-base font-black text-white" numberOfLines={1}>
                {other?.name || t("chat.threadTitle")}
              </Text>
              {other?.is_verified ? <BadgeCheck size={14} color="#38bdf8" /> : null}
            </View>
            {other?.city ? (
              <Text className="text-[11px] text-zinc-500" numberOfLines={1}>
                {other.city} · %{compatibility.score} Vibe
              </Text>
            ) : null}
          </View>
        </Pressable>

        {/* Güvenli Buluşma & Anti-Ghosting Nazik Kapanış Butonu */}
        <Pressable
          onPress={() => setSafetyOpen(true)}
          className="h-9 w-9 items-center justify-center rounded-full bg-emerald-500/15 border border-emerald-500/35 active:bg-emerald-500/25"
        >
          <ShieldCheck size={17} color="#34d399" />
        </Pressable>
      </View>

      {/* Karşılıklı Gizlilik Bilgisi (eğer iki taraftan biri okundu bilgisini kapattıysa) */}
      {!canSeeReadReceipts ? (
        <View className="flex-row items-center justify-center gap-1.5 bg-zinc-900/80 border-b border-zinc-800 px-3 py-1.5">
          <EyeOff size={12} color="#a1a1aa" />
          <Text className="text-[11px] text-zinc-400">{t("chat.receiptsHidden")}</Text>
        </View>
      ) : null}

      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        keyboardVerticalOffset={Platform.OS === "ios" ? 10 : 0}
        className="flex-1"
      >
        {loading ? (
          <View className="flex-1 items-center justify-center">
            <AppLoader size="lg" accentColor="#8b5cf6" />
          </View>
        ) : (
          <FlatList
            ref={flatListRef}
            data={messages}
            keyExtractor={(item) => item.id}
            contentContainerStyle={{ padding: 16, gap: 10 }}
            onContentSizeChange={() => flatListRef.current?.scrollToEnd({ animated: false })}
            ListEmptyComponent={
              <View className="py-6 px-2 items-center gap-3">
                <View className="flex-row items-center gap-1.5 rounded-full border border-violet-500/40 bg-violet-950/40 px-3 py-1">
                  <Sparkles size={13} color="#c4b5fd" />
                  <Text className="text-xs font-black text-violet-200">
                    %{compatibility.score} {isTr ? "Vibe Uyumu · Akıllı Buzkıranlar" : "Vibe Match · Smart Icebreakers"}
                  </Text>
                </View>
                <Text className="text-xs text-zinc-400 text-center max-w-xs">
                  {isTr
                    ? "Sıkıcı bir 'Selam' yerine ortak noktalarınıza özel tek dokunuşla sohbeti başlat:"
                    : "Skip the boring 'Hey' — tap a smart opener tailored to what you share:"}
                </Text>
                <View className="w-full gap-2 mt-1">
                  {icebreakers.map((opener, i) => (
                    <Pressable
                      key={`ice-${i}`}
                      onPress={() => void send(opener)}
                      className="rounded-2xl border border-zinc-800 bg-zinc-900/90 px-4 py-3 active:bg-violet-950/40"
                    >
                      <Text className="text-xs font-semibold text-zinc-100 leading-5">
                        {opener}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            }
            renderItem={({ item, index }) => {
              const isMe = Boolean(user?.id && item.sender_id === user.id);
              const isLastMine = isMe && index === messages.length - 1;
              const effectiveStatus =
                !canSeeReadReceipts && item.status === "read"
                  ? "delivered"
                  : item.status || (item.read_at && canSeeReadReceipts ? "read" : "delivered");

              return (
                <View className={`flex-row ${isMe ? "justify-end" : "justify-start"}`}>
                  <View
                    className={`max-w-[80%] rounded-2xl px-4 py-2.5 ${
                      isMe ? "bg-violet-600 rounded-br-sm" : "bg-zinc-800 rounded-bl-sm"
                    }`}
                  >
                    <Text className="text-sm text-white leading-relaxed">{item.body}</Text>
                    <View
                      className={`flex-row items-center gap-1 mt-1 ${
                        isMe ? "justify-end" : "justify-start"
                      }`}
                    >
                      <Text
                        className={`text-[10px] ${
                          isMe ? "text-violet-200/80" : "text-zinc-400"
                        }`}
                      >
                        {formatRelativeTime(item.created_at, lang)}
                      </Text>
                      {isMe ? (
                        effectiveStatus === "read" ? (
                          <CheckCheck size={13} color="#38bdf8" />
                        ) : effectiveStatus === "delivered" ? (
                          <CheckCheck size={13} color="#d4d4d8" />
                        ) : (
                          <Check size={13} color="#d4d4d8" />
                        )
                      ) : null}
                      {isLastMine ? (
                        <Text
                          className={`text-[9px] font-bold ml-0.5 ${
                            effectiveStatus === "read" ? "text-sky-300" : "text-violet-200/75"
                          }`}
                        >
                          {effectiveStatus === "read"
                            ? t("chat.read")
                            : effectiveStatus === "delivered"
                              ? t("chat.delivered")
                              : t("chat.sent")}
                        </Text>
                      ) : null}
                    </View>
                  </View>
                </View>
              );
            }}
          />
        )}

        {/* Input Bar */}
        <View
          style={{ paddingBottom: Math.max(insets.bottom, 12) }}
          className="flex-row items-center gap-2 border-t border-zinc-900 px-3 pt-3 bg-zinc-950"
        >
          <TextInput
            value={text}
            onChangeText={setText}
            placeholder={t("chat.placeholder")}
            placeholderTextColor="#71717a"
            onSubmitEditing={() => void send()}
            className="flex-1 h-12 rounded-2xl bg-zinc-900 px-4 text-base text-white"
          />
          <Pressable
            onPress={() => void send()}
            disabled={!text.trim()}
            className={`h-12 w-12 items-center justify-center rounded-2xl ${
              text.trim() ? "bg-violet-600 active:bg-violet-700" : "bg-zinc-800"
            }`}
          >
            <Send size={18} color="#ffffff" />
          </Pressable>
        </View>
      </KeyboardAvoidingView>

      {/* GÜVENLİ BULUŞMA KARTI & ANTİ-GHOSTING NAZİK KAPANIŞ MODALI */}
      <Modal
        visible={safetyOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setSafetyOpen(false)}
      >
        <View className="flex-1 bg-black/75 items-center justify-center p-5">
          <View className="w-full max-w-sm rounded-3xl border border-zinc-800 bg-zinc-950 p-5 gap-4">
            <View className="flex-row items-center justify-between">
              <View className="flex-row items-center gap-2">
                <ShieldCheck size={19} color="#34d399" />
                <Text className="text-base font-black text-white">
                  {isTr ? "Dambull Güven & Saygı Araçları" : "Dambull Safety & Respect"}
                </Text>
              </View>
              <Pressable
                onPress={() => setSafetyOpen(false)}
                className="h-8 w-8 items-center justify-center rounded-full bg-zinc-900"
              >
                <X size={16} color="#a1a1aa" />
              </Pressable>
            </View>

            {/* 1. Güvenli Buluşma Check-In */}
            <View className="rounded-2xl border border-emerald-500/30 bg-emerald-950/20 p-4 gap-2">
              <Text className="text-sm font-black text-emerald-300">
                🛡️ {isTr ? "Güvenli Buluşma Kartı" : "Safe Date Check-In"}
              </Text>
              <Text className="text-xs text-zinc-300 leading-5">
                {isTr
                  ? "Buluşmaya giderken kiminle ve nerede olduğunu tek dokunuşla güvendiğin bir arkadaşına ilet."
                  : "Heading out to meet? Share a quick check-in card with a trusted friend in one tap."}
              </Text>
              <Pressable
                onPress={() => void handleShareSafeDate()}
                className="mt-1 h-11 items-center justify-center rounded-xl bg-emerald-600 active:bg-emerald-700"
              >
                <Text className="text-xs font-black text-white">
                  {isTr ? "Arkadaşımla Paylaş" : "Share with Trusted Friend"}
                </Text>
              </Pressable>
            </View>

            {/* 2. Anti-Ghosting: Nazik Kapanış */}
            <View className="rounded-2xl border border-violet-500/30 bg-violet-950/20 p-4 gap-2">
              <View className="flex-row items-center gap-1.5">
                <HeartHandshake size={15} color="#c4b5fd" />
                <Text className="text-sm font-black text-violet-200">
                  {isTr ? "Anti-Ghosting: Nazik Kapanış" : "Anti-Ghosting: Respectful Closure"}
                </Text>
              </View>
              <Text className="text-xs text-zinc-300 leading-5">
                {isTr
                  ? "Hayalet olup kaybolmak yerine tek dokunuşla saygılı bir veda mesajı göndererek sohbeti nazikçe kapat."
                  : "Instead of ghosting, send a warm, respectful goodbye message to close the conversation gracefully."}
              </Text>
              <Pressable
                onPress={() => void handleRespectfulClose()}
                disabled={closingThread}
                className="mt-1 h-11 items-center justify-center rounded-xl border border-violet-500/50 bg-violet-600/25 active:bg-violet-600/40"
              >
                {closingThread ? (
                  <AppLoader size="xs" accentColor="#c4b5fd" />
                ) : (
                  <Text className="text-xs font-black text-violet-200">
                    🕊️ {isTr ? "Nazikçe Veda Et" : "Send Respectful Goodbye"}
                  </Text>
                )}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}
