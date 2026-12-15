import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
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
  ScrollView,
} from "react-native";
import * as Haptics from "expo-haptics";
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { AppLoader } from "../../src/components/AppLoader";
import {
  SparkSyncModal,
  type SparkGamePayload,
} from "../../src/components/SparkSyncModal";
import {
  DateBlueprintModal,
  DateProposalCard,
  localizeDateField,
  type DateProposal,
} from "../../src/components/DateBlueprintModal";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import {
  ChevronLeft,
  ChevronDown,
  ChevronUp,
  Send,
  Check,
  CheckCheck,
  BadgeCheck,
  EyeOff,
  ShieldCheck,
  Sparkles,
  HeartHandshake,
  X,
  Zap,
  CalendarHeart,
} from "lucide-react-native";
import { apiGet, apiPatch, apiPost } from "../../src/api";
import { useUser } from "../../src/context/UserContext";
import { useI18n } from "../../src/i18n";
import { translateProfileOption } from "../../src/i18n/profileOptionTranslations";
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

/** Small live pulsing indicator dot for interactive chat pills */
function PulsingDot({ color }: { color: string }) {
  const pulse = useSharedValue(0);

  useEffect(() => {
    pulse.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 900, easing: Easing.inOut(Easing.sin) }),
        withTiming(0, { duration: 900, easing: Easing.inOut(Easing.sin) })
      ),
      -1,
      false
    );
    return () => {
      cancelAnimation(pulse);
    };
  }, [pulse]);

  const haloStyle = useAnimatedStyle(() => ({
    opacity: 0.25 + pulse.value * 0.55,
    transform: [{ scale: 0.9 + pulse.value * 0.65 }],
  }));

  return (
    <View style={{ width: 10, height: 10, alignItems: "center", justifyContent: "center" }}>
      <Animated.View
        pointerEvents="none"
        style={[
          {
            position: "absolute",
            width: 10,
            height: 10,
            borderRadius: 5,
            backgroundColor: color,
          },
          haloStyle,
        ]}
      />
      <View
        style={{
          width: 6,
          height: 6,
          borderRadius: 3,
          backgroundColor: color,
        }}
      />
    </View>
  );
}

/** Smooth Reanimated entrance for chat bubbles */
const AnimatedMessageBubble = memo(function AnimatedMessageBubble({
  item,
  isMe,
  isLastMine,
  effectiveStatus,
  timeLabel,
  statusLabel,
}: {
  item: Msg;
  isMe: boolean;
  isLastMine: boolean;
  effectiveStatus: "sent" | "delivered" | "read";
  timeLabel: string;
  statusLabel: string;
}) {
  const opacity = useSharedValue(0);
  const translateY = useSharedValue(10);
  const scale = useSharedValue(0.97);

  useEffect(() => {
    opacity.value = withTiming(1, { duration: 220, easing: Easing.out(Easing.quad) });
    translateY.value = withSpring(0, { damping: 17, stiffness: 220 });
    scale.value = withSpring(1, { damping: 16, stiffness: 220 });
  }, [opacity, translateY, scale]);

  const bubbleAnimStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateY: translateY.value }, { scale: scale.value }],
  }));

  const isSparkOrDateMessage =
    item.body.startsWith("⚡") || item.body.startsWith("📅");

  return (
    <Animated.View
      style={bubbleAnimStyle}
      className={`flex-row ${isMe ? "justify-end" : "justify-start"}`}
    >
      <View
        style={
          isSparkOrDateMessage
            ? {
                borderWidth: 1,
                borderColor: isMe
                  ? "rgba(255, 0, 127, 0.55)"
                  : "rgba(167, 139, 250, 0.5)",
              }
            : undefined
        }
        className={`max-w-[82%] rounded-2xl px-4 py-2.5 ${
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
            {timeLabel}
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
              {statusLabel}
            </Text>
          ) : null}
        </View>
      </View>
    </Animated.View>
  );
});

export default function ChatThreadScreen() {
  const { threadId } = useLocalSearchParams<{ threadId: string }>();
  const router = useRouter();
  const { user, refreshUnreadChat, showToast } = useUser();
  const { t, lang } = useI18n();
  const isTr = lang === "tr";
  const vibrationEnabled = user?.vibration_enabled !== false;

  const [messages, setMessages] = useState<Msg[]>([]);
  const [other, setOther] = useState<ThreadOther | null>(null);
  const [canSeeReadReceipts, setCanSeeReadReceipts] = useState(true);
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(true);
  const [safetyOpen, setSafetyOpen] = useState(false);
  const [closingThread, setClosingThread] = useState(false);

  // Interactive Dating Features state
  const [sparkPayload, setSparkPayload] = useState<SparkGamePayload | null>(null);
  const [sparkModalOpen, setSparkModalOpen] = useState(false);
  const [dateProposals, setDateProposals] = useState<DateProposal[]>([]);
  const [dateModalOpen, setDateModalOpen] = useState(false);
  const [proposalsExpanded, setProposalsExpanded] = useState(false);
  const [showAllProposals, setShowAllProposals] = useState(false);
  const [updatingProposalId, setUpdatingProposalId] = useState<string | null>(null);
  const autoExpandedProposalIdRef = useRef<string | null>(null);

  const flatListRef = useRef<FlatList>(null);
  const insets = useSafeAreaInsets();

  // Animated Send button spring bounce
  const sendScale = useSharedValue(1);
  const sendActiveGlow = useSharedValue(0);
  const hasText = Boolean(text.trim());

  useEffect(() => {
    sendActiveGlow.value = withTiming(hasText ? 1 : 0, { duration: 180 });
    if (hasText) {
      sendScale.value = withSequence(
        withSpring(1.06, { damping: 12, stiffness: 260 }),
        withSpring(1, { damping: 14, stiffness: 220 })
      );
    }
  }, [hasText, sendActiveGlow, sendScale]);

  const sendButtonAnimStyle = useAnimatedStyle(() => ({
    transform: [{ scale: sendScale.value }],
  }));

  const compatibility = computeVibeCompatibility(user, other);
  const icebreakers = buildSmartIcebreakers(user, other, lang);

  const fetchInteractiveState = useCallback(async () => {
    if (!threadId) return;
    const [sparkRes, proposalsRes] = await Promise.all([
      apiGet<SparkGamePayload>(`/api/chat/${threadId}/spark-game`).catch(() => null),
      apiGet<DateProposal[]>(`/api/chat/${threadId}/date-proposals`).catch(() => null),
    ]);
    if (sparkRes) setSparkPayload(sparkRes);
    if (Array.isArray(proposalsRes)) setDateProposals(proposalsRes);
  }, [threadId]);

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
    void fetchInteractiveState();
    // Ekran açıkken okundu durumlarını, yeni mesajları ve etkileşimli kartları 5 sn'de bir güncelle
    const timer = setInterval(() => {
      void fetchMessages(false);
      void fetchInteractiveState();
    }, 5000);
    return () => clearInterval(timer);
  }, [fetchMessages, fetchInteractiveState]);

  // Prioritize active date proposals cleanly (pending for me -> accepted -> pending mine -> reschedule)
  const activeProposals = useMemo(() => {
    const rank = (p: DateProposal) => {
      const isRecipient = Boolean(user?.id && p.proposer_id !== user.id);
      if (p.status === "pending" && isRecipient) return 0;
      if (p.status === "accepted") return 1;
      if (p.status === "pending") return 2;
      if (p.status === "reschedule") return 3;
      return 4;
    };
    return [...dateProposals]
      .filter((p) => p.status !== "declined")
      .sort((a, b) => {
        const diff = rank(a) - rank(b);
        if (diff !== 0) return diff;
        return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      });
  }, [dateProposals, user?.id]);

  const primaryProposal = activeProposals[0] ?? null;

  // Auto-expand when a new pending invite from partner arrives so user never misses it
  useEffect(() => {
    if (
      primaryProposal &&
      primaryProposal.status === "pending" &&
      user?.id &&
      primaryProposal.proposer_id !== user.id &&
      autoExpandedProposalIdRef.current !== primaryProposal.id
    ) {
      autoExpandedProposalIdRef.current = primaryProposal.id;
      setProposalsExpanded(true);
    }
  }, [primaryProposal, user?.id]);

  // Live indicator flags for the Interactive Action Bar
  const activeSparkGame = sparkPayload?.active_game ?? null;
  const sparkPartnerWaitingOnMe = Boolean(
    activeSparkGame &&
      activeSparkGame.status === "waiting" &&
      activeSparkGame.other_answered &&
      (!activeSparkGame.my_answers || Object.keys(activeSparkGame.my_answers).length === 0)
  );
  const sparkWaitingOnPartner = Boolean(
    activeSparkGame &&
      activeSparkGame.status === "waiting" &&
      activeSparkGame.my_answers &&
      Object.keys(activeSparkGame.my_answers).length > 0
  );
  const sparkRevealed = activeSparkGame?.status === "revealed";

  const hasAcceptedDate = activeProposals.some((p) => p.status === "accepted");
  const pendingDateForMe = activeProposals.some(
    (p) => p.status === "pending" && user?.id && p.proposer_id !== user.id
  );
  const hasAnyPendingDate = activeProposals.some((p) => p.status === "pending");

  const send = useCallback(
    async (overrideBody?: string) => {
      const body = (overrideBody ?? text).trim();
      if (!threadId || !body) return;

      if (!overrideBody) {
        setText("");
        sendScale.value = withSequence(
          withSpring(0.84, { damping: 14, stiffness: 360 }),
          withSpring(1.08, { damping: 12, stiffness: 260 }),
          withSpring(1, { damping: 14, stiffness: 220 })
        );
      }

      if (Platform.OS !== "web" && vibrationEnabled) {
        try {
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        } catch {
          /* ignore */
        }
      }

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
    },
    [threadId, text, vibrationEnabled, sendScale]
  );

  const handleProposalCreated = useCallback(
    (created: DateProposal) => {
      setDateProposals((prev) => [
        created,
        ...prev.filter((item) => item.id !== created.id),
      ]);
      setProposalsExpanded(true);
      showToast(
        isTr ? "📅 Buluşma daveti gönderildi!" : "📅 Date invite sent!",
        "success"
      );
      void fetchMessages(false);
    },
    [isTr, showToast, fetchMessages]
  );

  const handleRespondProposal = useCallback(
    async (
      proposalId: string,
      status: "accepted" | "declined" | "reschedule"
    ) => {
      if (updatingProposalId) return;
      setUpdatingProposalId(proposalId);
      try {
        const updated = await apiPatch<DateProposal>(
          `/api/date-proposals/${encodeURIComponent(proposalId)}`,
          { status }
        );
        setDateProposals((prev) =>
          prev.map((p) => (p.id === updated.id ? updated : p))
        );
        if (status === "accepted") {
          showToast(
            isTr ? "🎉 Buluşma kilitlendi! Harika zamanlar dileriz!" : "🎉 Date locked in! Have an amazing time!",
            "success"
          );
        } else if (status === "reschedule") {
          showToast(
            isTr ? "🔄 Başka zaman talebi iletildi." : "🔄 Reschedule request sent.",
            "info"
          );
        } else {
          showToast(
            isTr ? "Buluşma daveti güncellendi." : "Date proposal updated.",
            "info"
          );
        }
        void fetchMessages(false);
      } catch (err) {
        showToast(
          err instanceof Error ? err.message : t("common.error"),
          "error"
        );
      } finally {
        setUpdatingProposalId(null);
      }
    },
    [updatingProposalId, isTr, showToast, t, fetchMessages]
  );

  const handleShareSafeDate = async (proposal?: DateProposal) => {
    const partnerName = other?.name || "Dambull";
    const place = proposal?.spot_name || other?.city || "İstanbul";
    const activityPart = proposal
      ? ` (${proposal.activity_emoji || "📅"} ${localizeDateField(proposal.activity, isTr)} · ${localizeDateField(proposal.time_slot, isTr)})`
      : "";
    const msg = isTr
      ? `🛡️ Dambull Güvenli Buluşma Bildirimi:\n${partnerName} ile${activityPart} — 📍 ${place} konumunda buluşuyorum. Her şey yolunda olduğunda haber vereceğim.`
      : `🛡️ Dambull Safe Date Check-In:\nMeeting ${partnerName}${activityPart} at 📍 ${place}. I'll text you once I'm safe!`;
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
  const visibleProposals = showAllProposals
    ? activeProposals
    : activeProposals.slice(0, 1);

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

      {/* INTERACTIVE ACTION BAR: Kıvılcım Düellosu + Buluşma Öner */}
      <View className="border-b border-zinc-900 bg-zinc-950 px-3 py-2 gap-2">
        <View className="flex-row items-center gap-2">
          {/* Pill 1: ⚡ Kıvılcım Düellosu */}
          <Pressable
            onPress={() => setSparkModalOpen(true)}
            style={{
              flex: 1,
              height: 38,
              borderRadius: 14,
              borderWidth: 1,
              borderColor: sparkPartnerWaitingOnMe
                ? "rgba(255, 0, 127, 0.8)"
                : sparkRevealed
                  ? "rgba(16, 185, 129, 0.55)"
                  : "rgba(255, 0, 127, 0.4)",
              backgroundColor: sparkPartnerWaitingOnMe
                ? "rgba(255, 0, 127, 0.2)"
                : sparkRevealed
                  ? "rgba(16, 185, 129, 0.12)"
                  : "rgba(255, 0, 127, 0.1)",
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
              paddingHorizontal: 10,
              gap: 6,
            }}
          >
            <Zap
              size={14}
              color={sparkRevealed ? "#34d399" : "#FF007F"}
            />
            <Text
              className="text-xs font-black text-white"
              numberOfLines={1}
              style={{ flexShrink: 1 }}
            >
              {isTr ? "Kıvılcım Düellosu" : "Spark Sync"}
            </Text>
            {sparkPartnerWaitingOnMe ? (
              <View className="flex-row items-center gap-1 rounded-full bg-pink-500/30 px-1.5 py-0.5">
                <PulsingDot color="#FF007F" />
                <Text className="text-[9px] font-black text-pink-100">
                  {isTr ? "Sıra" : "Play"}
                </Text>
              </View>
            ) : sparkRevealed ? (
              <View className="rounded-full bg-emerald-500/25 border border-emerald-400/50 px-1.5 py-0.5">
                <Text className="text-[10px] font-black text-emerald-200">
                  %{activeSparkGame?.sync_score ?? 0}
                </Text>
              </View>
            ) : sparkWaitingOnPartner ? (
              <PulsingDot color="#a78bfa" />
            ) : null}
          </Pressable>

          {/* Pill 2: 📅 Buluşma Öner */}
          <Pressable
            onPress={() => setDateModalOpen(true)}
            style={{
              flex: 1,
              height: 38,
              borderRadius: 14,
              borderWidth: 1,
              borderColor: hasAcceptedDate
                ? "rgba(16, 185, 129, 0.6)"
                : pendingDateForMe
                  ? "rgba(56, 189, 248, 0.8)"
                  : "rgba(56, 189, 248, 0.4)",
              backgroundColor: hasAcceptedDate
                ? "rgba(16, 185, 129, 0.14)"
                : pendingDateForMe
                  ? "rgba(56, 189, 248, 0.2)"
                  : "rgba(56, 189, 248, 0.1)",
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
              paddingHorizontal: 10,
              gap: 6,
            }}
          >
            <CalendarHeart
              size={14}
              color={hasAcceptedDate ? "#34d399" : "#38bdf8"}
            />
            <Text
              className="text-xs font-black text-white"
              numberOfLines={1}
              style={{ flexShrink: 1 }}
            >
              {isTr ? "Buluşma Öner" : "Plan Date"}
            </Text>
            {hasAcceptedDate ? (
              <View className="rounded-full bg-emerald-500/25 border border-emerald-400/50 px-1.5 py-0.5">
                <Text className="text-[10px] font-black text-emerald-200">🎉</Text>
              </View>
            ) : pendingDateForMe ? (
              <View className="flex-row items-center gap-1 rounded-full bg-sky-500/30 px-1.5 py-0.5">
                <PulsingDot color="#38bdf8" />
                <Text className="text-[9px] font-black text-sky-100">1</Text>
              </View>
            ) : hasAnyPendingDate ? (
              <PulsingDot color="#a78bfa" />
            ) : null}
          </Pressable>
        </View>

        {/* Compatibility & Shared Interests Strip (fixed height ScrollView per DECISIONS.md #5) */}
        {other && (compatibility.sharedInterests.length > 0 || other.live_vibe) ? (
          <View style={{ height: 28, flexShrink: 0 }}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{
                alignItems: "center",
                gap: 6,
                paddingRight: 8,
              }}
            >
              <View
                style={{
                  height: 24,
                  borderRadius: 999,
                  borderWidth: 1,
                  borderColor: "rgba(167, 139, 250, 0.4)",
                  backgroundColor: "rgba(167, 139, 250, 0.12)",
                  paddingHorizontal: 9,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 4,
                }}
              >
                <Sparkles size={10} color="#c4b5fd" />
                <Text className="text-[10px] font-black text-violet-200">
                  %{compatibility.score} Vibe
                </Text>
              </View>

              {compatibility.sharedInterests.map((interest) => (
                <View
                  key={interest}
                  style={{
                    height: 24,
                    borderRadius: 999,
                    borderWidth: 1,
                    borderColor: "rgba(16, 185, 129, 0.38)",
                    backgroundColor: "rgba(16, 185, 129, 0.1)",
                    paddingHorizontal: 9,
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 4,
                  }}
                >
                  <Text className="text-[10px] font-bold text-emerald-200">
                    ✨ {translateProfileOption(interest, lang)}
                  </Text>
                </View>
              ))}

              {other.live_vibe ? (
                <View
                  style={{
                    height: 24,
                    borderRadius: 999,
                    borderWidth: 1,
                    borderColor: "rgba(255, 0, 127, 0.35)",
                    backgroundColor: "rgba(255, 0, 127, 0.1)",
                    paddingHorizontal: 9,
                    flexDirection: "row",
                    alignItems: "center",
                  }}
                >
                  <Text className="text-[10px] font-bold text-pink-200">
                    {translateProfileOption(other.live_vibe, lang)}
                  </Text>
                </View>
              ) : null}
            </ScrollView>
          </View>
        ) : null}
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
        {/* COLLAPSIBLE ACTIVE DATE PROPOSALS TRAY (never crowds messages) */}
        {primaryProposal ? (
          <View className="px-3 pt-2.5 pb-1 border-b border-zinc-900/80 bg-zinc-950/95">
            <Pressable
              onPress={() => setProposalsExpanded((prev) => !prev)}
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                paddingHorizontal: 12,
                paddingVertical: 8,
                borderRadius: 14,
                borderWidth: 1,
                borderColor:
                  primaryProposal.status === "accepted"
                    ? "rgba(16, 185, 129, 0.45)"
                    : "rgba(56, 189, 248, 0.35)",
                backgroundColor:
                  primaryProposal.status === "accepted"
                    ? "rgba(16, 185, 129, 0.1)"
                    : "rgba(24, 24, 27, 0.9)",
              }}
            >
              <View className="flex-row items-center gap-2 flex-1 min-w-0">
                <Text style={{ fontSize: 15 }}>
                  {primaryProposal.activity_emoji || "📅"}
                </Text>
                <Text
                  className="text-xs font-extrabold text-white flex-1"
                  numberOfLines={1}
                >
                  {localizeDateField(primaryProposal.activity, isTr)} ·{" "}
                  {localizeDateField(primaryProposal.time_slot, isTr)}
                </Text>
                <View
                  style={{
                    paddingHorizontal: 7,
                    paddingVertical: 2,
                    borderRadius: 999,
                    backgroundColor:
                      primaryProposal.status === "accepted"
                        ? "rgba(16, 185, 129, 0.25)"
                        : primaryProposal.status === "pending"
                          ? "rgba(255, 0, 127, 0.22)"
                          : "rgba(167, 139, 250, 0.22)",
                  }}
                >
                  <Text
                    style={{
                      fontSize: 10,
                      fontWeight: "900",
                      color:
                        primaryProposal.status === "accepted"
                          ? "#6ee7b7"
                          : primaryProposal.status === "pending"
                            ? "#fbcfe8"
                            : "#ddd6fe",
                    }}
                  >
                    {primaryProposal.status === "accepted"
                      ? isTr
                        ? "🎉 Kilitlendi"
                        : "🎉 Locked In"
                      : primaryProposal.status === "pending"
                        ? isTr
                          ? "Davet"
                          : "Invite"
                        : isTr
                          ? "Yeni Zaman"
                          : "Reschedule"}
                  </Text>
                </View>
              </View>
              <View className="ml-2">
                {proposalsExpanded ? (
                  <ChevronUp size={15} color="#a1a1aa" />
                ) : (
                  <ChevronDown size={15} color="#a1a1aa" />
                )}
              </View>
            </Pressable>

            {proposalsExpanded ? (
              <View className="mt-2 mb-1 gap-2">
                {visibleProposals.map((proposal) => (
                  <DateProposalCard
                    key={proposal.id}
                    proposal={proposal}
                    currentUserId={user?.id}
                    partnerName={other?.name}
                    updating={updatingProposalId === proposal.id}
                    vibrationEnabled={vibrationEnabled}
                    onRespond={handleRespondProposal}
                    onShareSafeDate={(p) => void handleShareSafeDate(p)}
                    onProposeAnother={() => setDateModalOpen(true)}
                  />
                ))}
                {activeProposals.length > 1 ? (
                  <Pressable
                    onPress={() => setShowAllProposals((prev) => !prev)}
                    className="self-center px-3 py-1 rounded-full bg-zinc-900 border border-zinc-800"
                  >
                    <Text className="text-[10px] font-bold text-zinc-400">
                      {showAllProposals
                        ? isTr
                          ? "Daha az göster"
                          : "Show less"
                        : isTr
                          ? `+${activeProposals.length - 1} aktif plan daha`
                          : `+${activeProposals.length - 1} more active plan`}
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            ) : null}
          </View>
        ) : null}

        {loading ? (
          <View className="flex-1 items-center justify-center">
            <AppLoader size="lg" accentColor="#8b5cf6" />
          </View>
        ) : (
          <FlatList
            ref={flatListRef}
            style={{ flex: 1 }}
            data={messages}
            keyExtractor={(item) => item.id}
            contentContainerStyle={{ padding: 16, gap: 10 }}
            onContentSizeChange={() => flatListRef.current?.scrollToEnd({ animated: false })}
            ListEmptyComponent={
              <View className="py-6 px-2 items-center gap-3">
                <View className="flex-row items-center gap-1.5 rounded-full border border-violet-500/40 bg-violet-950/40 px-3 py-1">
                  <Sparkles size={13} color="#c4b5fd" />
                  <Text className="text-xs font-black text-violet-200">
                    %{compatibility.score}{" "}
                    {isTr
                      ? "Vibe Uyumu · Akıllı Buzkıranlar"
                      : "Vibe Match · Smart Icebreakers"}
                  </Text>
                </View>

                {compatibility.sharedInterests.length > 0 ? (
                  <View className="flex-row flex-wrap justify-center gap-1.5 px-2">
                    {compatibility.sharedInterests.map((tag) => (
                      <View
                        key={`empty-shared-${tag}`}
                        className="rounded-full border border-emerald-500/35 bg-emerald-950/30 px-2.5 py-1"
                      >
                        <Text className="text-[11px] font-bold text-emerald-200">
                          ✨ {translateProfileOption(tag, lang)}
                        </Text>
                      </View>
                    ))}
                  </View>
                ) : null}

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
              const effectiveStatus: "sent" | "delivered" | "read" =
                !canSeeReadReceipts && item.status === "read"
                  ? "delivered"
                  : item.status || (item.read_at && canSeeReadReceipts ? "read" : "delivered");

              const statusLabel =
                effectiveStatus === "read"
                  ? t("chat.read")
                  : effectiveStatus === "delivered"
                    ? t("chat.delivered")
                    : t("chat.sent");

              return (
                <AnimatedMessageBubble
                  item={item}
                  isMe={isMe}
                  isLastMine={isLastMine}
                  effectiveStatus={effectiveStatus}
                  timeLabel={formatRelativeTime(item.created_at, lang)}
                  statusLabel={statusLabel}
                />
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
          <Animated.View style={sendButtonAnimStyle}>
            <Pressable
              onPress={() => void send()}
              disabled={!hasText}
              style={{
                width: 48,
                height: 48,
                borderRadius: 16,
                backgroundColor: hasText ? "#FF007F" : "#27272a",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Send size={18} color="#ffffff" />
            </Pressable>
          </Animated.View>
        </View>
      </KeyboardAvoidingView>

      {/* ⚡ KIVILCIM DÜELLOSU / SPARK SYNC MODAL */}
      {threadId ? (
        <SparkSyncModal
          visible={sparkModalOpen}
          threadId={threadId}
          partnerName={other?.name}
          partnerAvatar={otherAvatar}
          initialPayload={sparkPayload}
          vibrationEnabled={vibrationEnabled}
          onClose={() => setSparkModalOpen(false)}
          onSendToChat={(summary) => send(summary)}
          onPayloadChange={(next) => setSparkPayload(next)}
        />
      ) : null}

      {/* 📅 BULUŞMA PLANLAYICI / DATE BLUEPRINT MODAL */}
      {threadId ? (
        <DateBlueprintModal
          visible={dateModalOpen}
          threadId={threadId}
          partnerName={other?.name}
          partnerCity={other?.city}
          vibrationEnabled={vibrationEnabled}
          onClose={() => setDateModalOpen(false)}
          onCreated={handleProposalCreated}
        />
      ) : null}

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
