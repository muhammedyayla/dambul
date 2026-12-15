import React, { useEffect, useState } from "react";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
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
import {
  CalendarHeart,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  MapPin,
  RefreshCw,
  Send,
  Share2,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react-native";
import { apiPost } from "../api";
import { useI18n } from "../i18n";
import { AppLoader } from "./AppLoader";

export type DateProposal = {
  id: string;
  thread_id: string;
  proposer_id: string;
  activity: string;
  activity_emoji: string;
  time_slot: string;
  spot_name: string | null;
  note: string | null;
  status: "pending" | "accepted" | "declined" | "reschedule";
  created_at: string;
};

type ActivityOption = {
  key: string;
  emoji: string;
  tr: string;
  en: string;
  accent: string;
};

type TimeSlotOption = {
  key: string;
  emoji: string;
  tr: string;
  en: string;
};

const DATE_ACTIVITIES: ActivityOption[] = [
  { key: "coffee", emoji: "☕", tr: "Kahve & Sohbet", en: "Coffee & Chat", accent: "#FF007F" },
  { key: "walk", emoji: "🌊", tr: "Sahil Yürüyüşü", en: "Seaside Walk", accent: "#38bdf8" },
  { key: "dinner", emoji: "🍽️", tr: "Akşam Yemeği", en: "Dinner Date", accent: "#a78bfa" },
  { key: "music", emoji: "🎶", tr: "Canlı Müzik", en: "Live Music", accent: "#FF007F" },
  { key: "museum", emoji: "🎨", tr: "Sergi / Müze", en: "Art / Museum", accent: "#10b981" },
  { key: "games", emoji: "🎳", tr: "Bowling / Oyun", en: "Bowling / Games", accent: "#38bdf8" },
];

const TIME_SLOTS: TimeSlotOption[] = [
  { key: "tonight", emoji: "🌙", tr: "Bu Akşam", en: "Tonight" },
  { key: "tomorrow", emoji: "☀️", tr: "Yarın", en: "Tomorrow" },
  { key: "weekend", emoji: "✨", tr: "Bu Hafta Sonu", en: "This Weekend" },
  {
    key: "spontaneous",
    emoji: "🎲",
    tr: "Spontane / Müsait Olunca",
    en: "Spontaneous / Whenever Free",
  },
];

export function localizeDateField(raw: string, isTr: boolean): string {
  const clean = raw.trim();
  for (const act of DATE_ACTIVITIES) {
    if (clean === act.tr || clean === act.en) {
      return isTr ? act.tr : act.en;
    }
  }
  for (const slot of TIME_SLOTS) {
    if (clean === slot.tr || clean === slot.en) {
      return isTr ? slot.tr : slot.en;
    }
  }
  return clean;
}

function triggerHaptic(
  kind: "light" | "medium" | "success",
  vibrationEnabled: boolean
) {
  if (Platform.OS === "web" || !vibrationEnabled) return;
  try {
    if (kind === "success") {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } else if (kind === "medium") {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    } else {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }
  } catch {
    /* ignore unsupported devices */
  }
}

export type DateBlueprintModalProps = {
  visible: boolean;
  threadId: string;
  partnerName?: string;
  partnerCity?: string | null;
  vibrationEnabled?: boolean;
  onClose: () => void;
  onCreated: (proposal: DateProposal) => void;
};

export function DateBlueprintModal({
  visible,
  threadId,
  partnerName,
  partnerCity,
  vibrationEnabled = true,
  onClose,
  onCreated,
}: DateBlueprintModalProps) {
  const { lang } = useI18n();
  const isTr = lang === "tr";
  const displayPartner = partnerName?.trim() || (isTr ? "Eşleşmen" : "Your Match");

  const [selectedActivity, setSelectedActivity] = useState<ActivityOption>(DATE_ACTIVITIES[0]);
  const [selectedTime, setSelectedTime] = useState<TimeSlotOption>(TIME_SLOTS[2]);
  const [spotName, setSpotName] = useState("");
  const [note, setNote] = useState("");
  const [safetyTipOpen, setSafetyTipOpen] = useState(false);
  const [publicPlaceTag, setPublicPlaceTag] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const sheetScale = useSharedValue(0.94);
  const sheetOpacity = useSharedValue(0);

  useEffect(() => {
    if (!visible) return;
    sheetScale.value = 0.94;
    sheetOpacity.value = 0;
    sheetScale.value = withSpring(1, { damping: 16, stiffness: 210 });
    sheetOpacity.value = withTiming(1, { duration: 200 });
    setErrorMsg(null);
  }, [visible, sheetScale, sheetOpacity]);

  const sheetAnimStyle = useAnimatedStyle(() => ({
    opacity: sheetOpacity.value,
    transform: [{ scale: sheetScale.value }],
  }));

  const handleSubmit = async () => {
    if (!threadId || submitting) return;
    setSubmitting(true);
    setErrorMsg(null);
    triggerHaptic("medium", vibrationEnabled);

    const trimmedSpot = spotName.trim().slice(0, 80);
    const trimmedNote = note.trim().slice(0, 140);

    try {
      const payload: {
        activity: string;
        activity_emoji: string;
        time_slot: string;
        spot_name?: string;
        note?: string;
      } = {
        activity: selectedActivity.tr,
        activity_emoji: selectedActivity.emoji,
        time_slot: selectedTime.tr,
      };
      if (trimmedSpot) payload.spot_name = trimmedSpot;
      if (trimmedNote) payload.note = trimmedNote;

      const created = await apiPost<DateProposal>(
        `/api/chat/${threadId}/date-proposals`,
        payload
      );
      triggerHaptic("success", vibrationEnabled);
      setSpotName("");
      setNote("");
      onCreated(created);
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : isTr
            ? "Buluşma önerisi gönderilemedi."
            : "Could not send date proposal."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const spotPlaceholder = partnerCity
    ? isTr
      ? `Örn: ${partnerCity.split(",")[0].trim()} merkez, sahil, favori kafe...`
      : `e.g. ${partnerCity.split(",")[0].trim()} center, waterfront, cozy cafe...`
    : isTr
      ? "Örn: Moda sahil, Karaköy, favori kahveci..."
      : "e.g. Waterfront, downtown cafe, gallery...";

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        style={styles.modalBackdrop}
      >
        <Pressable
          onPress={onClose}
          style={styles.backdropDismiss}
          accessibilityLabel={isTr ? "Kapat" : "Close"}
        />

        <Animated.View style={[styles.sheet, sheetAnimStyle]}>
          {/* Top accent ribbon */}
          <View
            style={{
              height: 3,
              width: "100%",
              backgroundColor: "#38bdf8",
              opacity: 0.9,
            }}
          />

          {/* Header */}
          <View className="flex-row items-center justify-between px-5 pt-4 pb-3 border-b border-zinc-900">
            <View className="flex-row items-center gap-2.5 flex-1 min-w-0">
              <View
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 12,
                  backgroundColor: "rgba(56, 189, 248, 0.16)",
                  borderWidth: 1,
                  borderColor: "rgba(56, 189, 248, 0.45)",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <CalendarHeart size={18} color="#38bdf8" />
              </View>
              <View className="flex-1 min-w-0">
                <Text className="text-base font-black text-white" numberOfLines={1}>
                  {isTr ? "Buluşma Planlayıcı" : "Date Blueprint"}
                </Text>
                <Text className="text-[11px] text-zinc-400" numberOfLines={1}>
                  {isTr
                    ? `${displayPartner} için 3 dokunuşta davet kartı hazırla`
                    : `Craft a stylish date invite for ${displayPartner} in 3 taps`}
                </Text>
              </View>
            </View>

            <Pressable
              onPress={onClose}
              className="h-9 w-9 items-center justify-center rounded-full bg-zinc-900 border border-zinc-800 active:bg-zinc-800"
            >
              <X size={16} color="#a1a1aa" />
            </Pressable>
          </View>

          <ScrollView
            style={{ flexGrow: 0 }}
            contentContainerStyle={{ padding: 20, gap: 16 }}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            {errorMsg ? (
              <View className="rounded-2xl border border-rose-500/40 bg-rose-950/30 px-4 py-3">
                <Text className="text-xs font-semibold text-rose-200">{errorMsg}</Text>
              </View>
            ) : null}

            {/* STEP 1: Activity */}
            <View className="gap-2.5">
              <View className="flex-row items-center justify-between">
                <Text className="text-xs font-black text-zinc-200 uppercase tracking-wider">
                  {isTr ? "1. Aktivite Seç" : "1. Pick the Vibe"}
                </Text>
                <Text className="text-[11px] font-bold text-pink-400">
                  {selectedActivity.emoji}{" "}
                  {isTr ? selectedActivity.tr : selectedActivity.en}
                </Text>
              </View>
              <View className="flex-row flex-wrap gap-2">
                {DATE_ACTIVITIES.map((act) => {
                  const active = selectedActivity.key === act.key;
                  return (
                    <Pressable
                      key={act.key}
                      onPress={() => {
                        triggerHaptic("light", vibrationEnabled);
                        setSelectedActivity(act);
                      }}
                      style={{
                        paddingHorizontal: 12,
                        paddingVertical: 9,
                        borderRadius: 14,
                        borderWidth: active ? 1.5 : 1,
                        borderColor: active ? act.accent : "rgba(255,255,255,0.1)",
                        backgroundColor: active ? `${act.accent}22` : "#141418",
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 6,
                      }}
                    >
                      <Text style={{ fontSize: 15 }}>{act.emoji}</Text>
                      <Text
                        style={{
                          fontSize: 12,
                          fontWeight: active ? "900" : "700",
                          color: active ? "#ffffff" : "#d4d4d8",
                        }}
                      >
                        {isTr ? act.tr : act.en}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {/* STEP 2: Time Slot */}
            <View className="gap-2.5">
              <Text className="text-xs font-black text-zinc-200 uppercase tracking-wider">
                {isTr ? "2. Ne Zaman?" : "2. When Works?"}
              </Text>
              <View className="flex-row flex-wrap gap-2">
                {TIME_SLOTS.map((slot) => {
                  const active = selectedTime.key === slot.key;
                  return (
                    <Pressable
                      key={slot.key}
                      onPress={() => {
                        triggerHaptic("light", vibrationEnabled);
                        setSelectedTime(slot);
                      }}
                      style={{
                        paddingHorizontal: 12,
                        paddingVertical: 9,
                        borderRadius: 14,
                        borderWidth: active ? 1.5 : 1,
                        borderColor: active ? "#a78bfa" : "rgba(255,255,255,0.1)",
                        backgroundColor: active
                          ? "rgba(167, 139, 250, 0.2)"
                          : "#141418",
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 6,
                      }}
                    >
                      <Text style={{ fontSize: 13 }}>{slot.emoji}</Text>
                      <Text
                        style={{
                          fontSize: 12,
                          fontWeight: active ? "900" : "700",
                          color: active ? "#ffffff" : "#d4d4d8",
                        }}
                      >
                        {isTr ? slot.tr : slot.en}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {/* STEP 3: Optional Spot + Warm Note */}
            <View className="gap-3">
              <Text className="text-xs font-black text-zinc-200 uppercase tracking-wider">
                {isTr ? "3. Mekan & Not (Opsiyonel)" : "3. Spot & Warm Note (Optional)"}
              </Text>

              <View className="gap-1.5">
                <View className="flex-row items-center justify-between">
                  <View className="flex-row items-center gap-1.5">
                    <MapPin size={12} color="#38bdf8" />
                    <Text className="text-[11px] font-bold text-zinc-400">
                      {isTr ? "Semt / Mekan Adı" : "Neighborhood / Spot"}
                    </Text>
                  </View>
                  <Text className="text-[10px] text-zinc-500">
                    {spotName.length}/80
                  </Text>
                </View>
                <TextInput
                  value={spotName}
                  onChangeText={(v) => setSpotName(v.slice(0, 80))}
                  placeholder={spotPlaceholder}
                  placeholderTextColor="#52525b"
                  maxLength={80}
                  className="h-11 rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 text-sm text-white"
                />
              </View>

              <View className="gap-1.5">
                <View className="flex-row items-center justify-between">
                  <Text className="text-[11px] font-bold text-zinc-400">
                    {isTr ? "Sıcak Bir Not" : "Add a Warm Note"}
                  </Text>
                  <Text className="text-[10px] text-zinc-500">
                    {note.length}/140
                  </Text>
                </View>
                <TextInput
                  value={note}
                  onChangeText={(v) => setNote(v.slice(0, 140))}
                  placeholder={
                    isTr
                      ? "İlk kahveler benden! Ne dersin? ✨"
                      : "First coffee is on me! What do you think? ✨"
                  }
                  placeholderTextColor="#52525b"
                  maxLength={140}
                  multiline
                  style={{ minHeight: 64, textAlignVertical: "top" }}
                  className="rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 py-2.5 text-sm text-white"
                />
              </View>
            </View>

            {/* Subtle Safe-Date Reminder Toggle */}
            <View
              style={{
                borderRadius: 16,
                borderWidth: 1,
                borderColor: "rgba(16, 185, 129, 0.3)",
                backgroundColor: "rgba(16, 185, 129, 0.07)",
                overflow: "hidden",
              }}
            >
              <Pressable
                onPress={() => {
                  triggerHaptic("light", vibrationEnabled);
                  setSafetyTipOpen((prev) => !prev);
                }}
                className="flex-row items-center justify-between px-3.5 py-2.5"
              >
                <View className="flex-row items-center gap-2 flex-1">
                  <ShieldCheck size={15} color="#10b981" />
                  <Text className="text-xs font-extrabold text-emerald-300">
                    {isTr ? "🛡️ Güvenli Buluşma İpucu" : "🛡️ Safe First-Date Tip"}
                  </Text>
                </View>
                {safetyTipOpen ? (
                  <ChevronUp size={15} color="#6ee7b7" />
                ) : (
                  <ChevronDown size={15} color="#6ee7b7" />
                )}
              </Pressable>

              {safetyTipOpen ? (
                <View className="px-3.5 pb-3 pt-0.5 gap-2 border-t border-emerald-500/15">
                  <Text className="text-[11px] text-zinc-300 leading-4 mt-1.5">
                    {isTr
                      ? "• İlk buluşmalar için kalabalık, halka açık bir mekan seçin.\n• Buluşma kesinleştiğinde tek dokunuşla bir arkadaşınızla konum/plan paylaşabilirsiniz."
                      : "• Choose a lively, public venue for your first meetup.\n• Once locked in, share your check-in plan with a trusted friend in one tap."}
                  </Text>
                  <Pressable
                    onPress={() => {
                      triggerHaptic("light", vibrationEnabled);
                      setPublicPlaceTag((prev) => !prev);
                    }}
                    className="flex-row items-center gap-2 pt-0.5"
                  >
                    <View
                      style={{
                        width: 18,
                        height: 18,
                        borderRadius: 6,
                        backgroundColor: publicPlaceTag ? "#10b981" : "transparent",
                        borderWidth: 1.5,
                        borderColor: publicPlaceTag ? "#10b981" : "#52525b",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      {publicPlaceTag ? <Check size={12} color="#09090b" /> : null}
                    </View>
                    <Text className="text-[11px] font-bold text-emerald-200">
                      {isTr
                        ? "Halka açık güvenli mekan hatırlatması aktif"
                        : "Public safe-venue reminder active"}
                    </Text>
                  </Pressable>
                </View>
              ) : null}
            </View>

            {/* Live Compact Preview */}
            <View className="rounded-2xl border border-zinc-800 bg-zinc-900/70 px-3.5 py-3 flex-row items-center gap-3">
              <View
                style={{
                  width: 42,
                  height: 42,
                  borderRadius: 14,
                  backgroundColor: `${selectedActivity.accent}22`,
                  borderWidth: 1,
                  borderColor: `${selectedActivity.accent}55`,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Text style={{ fontSize: 22 }}>{selectedActivity.emoji}</Text>
              </View>
              <View className="flex-1 min-w-0">
                <Text className="text-[10px] font-extrabold text-zinc-400 uppercase tracking-wider">
                  {isTr ? "Davet Önizleme" : "Invite Preview"}
                </Text>
                <Text className="text-xs font-black text-white" numberOfLines={1}>
                  {isTr ? selectedActivity.tr : selectedActivity.en} ·{" "}
                  {isTr ? selectedTime.tr : selectedTime.en}
                </Text>
                {spotName.trim() ? (
                  <Text className="text-[11px] text-sky-300" numberOfLines={1}>
                    📍 {spotName.trim()}
                  </Text>
                ) : null}
              </View>
            </View>

            {/* Submit CTA */}
            <Pressable
              onPress={() => void handleSubmit()}
              disabled={submitting}
              style={{
                width: "100%",
                height: 50,
                borderRadius: 16,
                backgroundColor: "#FF007F",
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "center",
                gap: 8,
              }}
            >
              {submitting ? (
                <AppLoader size="xs" accentColor="#ffffff" />
              ) : (
                <>
                  <Send size={16} color="#ffffff" />
                  <Text className="text-sm font-black text-white">
                    {isTr ? "📅 Buluşma Davetini Gönder" : "📅 Send Date Invite"}
                  </Text>
                </>
              )}
            </Pressable>
          </ScrollView>
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/* ========================================================================== */
/* INLINE ANIMATED DATE PROPOSAL CARD FOR CHAT THREAD                         */
/* ========================================================================== */

export type DateProposalCardProps = {
  proposal: DateProposal;
  currentUserId?: string | null;
  partnerName?: string;
  updating?: boolean;
  vibrationEnabled?: boolean;
  onRespond?: (
    proposalId: string,
    status: "accepted" | "declined" | "reschedule"
  ) => Promise<void> | void;
  onShareSafeDate?: (proposal: DateProposal) => void;
  onProposeAnother?: () => void;
};

export function DateProposalCard({
  proposal,
  currentUserId,
  partnerName,
  updating = false,
  vibrationEnabled = true,
  onRespond,
  onShareSafeDate,
  onProposeAnother,
}: DateProposalCardProps) {
  const { lang } = useI18n();
  const isTr = lang === "tr";
  const isMine = Boolean(currentUserId && proposal.proposer_id === currentUserId);
  const displayPartner = partnerName?.trim() || (isTr ? "Eşleşmen" : "Your Match");

  const isAccepted = proposal.status === "accepted";
  const isPending = proposal.status === "pending";
  const isReschedule = proposal.status === "reschedule";
  const isDeclined = proposal.status === "declined";

  const mountOpacity = useSharedValue(0);
  const mountTranslateY = useSharedValue(-10);
  const celebrateGlow = useSharedValue(0);

  useEffect(() => {
    mountOpacity.value = withTiming(1, { duration: 240 });
    mountTranslateY.value = withSpring(0, { damping: 16, stiffness: 190 });
  }, [mountOpacity, mountTranslateY]);

  useEffect(() => {
    if (isAccepted) {
      celebrateGlow.value = withRepeat(
        withSequence(
          withTiming(1, { duration: 1200, easing: Easing.inOut(Easing.sin) }),
          withTiming(0, { duration: 1200, easing: Easing.inOut(Easing.sin) })
        ),
        -1,
        false
      );
    } else {
      cancelAnimation(celebrateGlow);
      celebrateGlow.value = 0;
    }
    return () => {
      cancelAnimation(celebrateGlow);
    };
  }, [isAccepted, celebrateGlow]);

  const cardAnimStyle = useAnimatedStyle(() => ({
    opacity: mountOpacity.value,
    transform: [{ translateY: mountTranslateY.value }],
  }));

  const glowBorderStyle = useAnimatedStyle(() => ({
    opacity: isAccepted ? 0.35 + celebrateGlow.value * 0.55 : 0,
  }));

  const borderColor = isAccepted
    ? "rgba(16, 185, 129, 0.65)"
    : isPending
      ? "rgba(255, 0, 127, 0.45)"
      : isReschedule
        ? "rgba(167, 139, 250, 0.45)"
        : "rgba(63, 63, 70, 0.65)";

  const bgColor = isAccepted
    ? "rgba(16, 185, 129, 0.1)"
    : isPending
      ? "rgba(24, 24, 27, 0.94)"
      : isReschedule
        ? "rgba(167, 139, 250, 0.08)"
        : "rgba(24, 24, 27, 0.65)";

  const activityLabel = localizeDateField(proposal.activity, isTr);
  const timeLabel = localizeDateField(proposal.time_slot, isTr);

  const handleAction = (status: "accepted" | "declined" | "reschedule") => {
    if (updating || !onRespond) return;
    triggerHaptic(status === "accepted" ? "success" : "light", vibrationEnabled);
    void onRespond(proposal.id, status);
  };

  return (
    <Animated.View
      style={[
        {
          borderRadius: 20,
          borderWidth: 1.2,
          borderColor,
          backgroundColor: bgColor,
          overflow: "hidden",
        },
        cardAnimStyle,
      ]}
    >
      {/* Celebratory emerald glow overlay when accepted */}
      {isAccepted ? (
        <Animated.View
          pointerEvents="none"
          style={[
            {
              position: "absolute",
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              borderRadius: 20,
              borderWidth: 2,
              borderColor: "#10b981",
              backgroundColor: "rgba(16, 185, 129, 0.07)",
            },
            glowBorderStyle,
          ]}
        />
      ) : null}

      <View className="p-3.5 gap-2.5">
        {/* Top Row: Activity + Status Badge */}
        <View className="flex-row items-center justify-between gap-2">
          <View className="flex-row items-center gap-2.5 flex-1 min-w-0">
            <View
              style={{
                width: 40,
                height: 40,
                borderRadius: 13,
                backgroundColor: isAccepted
                  ? "rgba(16, 185, 129, 0.2)"
                  : "rgba(255, 0, 127, 0.16)",
                borderWidth: 1,
                borderColor: isAccepted
                  ? "rgba(16, 185, 129, 0.5)"
                  : "rgba(255, 0, 127, 0.4)",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Text style={{ fontSize: 20 }}>{proposal.activity_emoji || "📅"}</Text>
            </View>
            <View className="flex-1 min-w-0">
              <Text className="text-sm font-black text-white" numberOfLines={1}>
                {activityLabel}
              </Text>
              <View className="flex-row items-center gap-1.5 mt-0.5 flex-wrap">
                <View className="flex-row items-center gap-1">
                  <Clock size={11} color="#a78bfa" />
                  <Text className="text-[11px] font-bold text-violet-200">
                    {timeLabel}
                  </Text>
                </View>
                {proposal.spot_name ? (
                  <View className="flex-row items-center gap-0.5">
                    <Text className="text-[11px] text-zinc-500">·</Text>
                    <MapPin size={11} color="#38bdf8" />
                    <Text
                      className="text-[11px] font-semibold text-sky-300"
                      numberOfLines={1}
                    >
                      {proposal.spot_name}
                    </Text>
                  </View>
                ) : null}
              </View>
            </View>
          </View>

          {/* Status Pill */}
          {isAccepted ? (
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 4,
                paddingHorizontal: 9,
                paddingVertical: 5,
                borderRadius: 999,
                backgroundColor: "rgba(16, 185, 129, 0.24)",
                borderWidth: 1,
                borderColor: "rgba(16, 185, 129, 0.65)",
              }}
            >
              <Sparkles size={11} color="#6ee7b7" />
              <Text className="text-[10px] font-black text-emerald-200">
                {isTr ? "🎉 Buluşma Kilitlendi!" : "🎉 Date Locked In!"}
              </Text>
            </View>
          ) : isPending ? (
            <View
              style={{
                paddingHorizontal: 9,
                paddingVertical: 4,
                borderRadius: 999,
                backgroundColor: isMine
                  ? "rgba(167, 139, 250, 0.16)"
                  : "rgba(255, 0, 127, 0.2)",
                borderWidth: 1,
                borderColor: isMine
                  ? "rgba(167, 139, 250, 0.4)"
                  : "rgba(255, 0, 127, 0.5)",
              }}
            >
              <Text
                style={{
                  fontSize: 10,
                  fontWeight: "900",
                  color: isMine ? "#ddd6fe" : "#fbcfe8",
                }}
              >
                {isMine
                  ? isTr
                    ? "⏳ Yanıt Bekliyor"
                    : "⏳ Pending"
                  : isTr
                    ? "💌 Buluşma Daveti"
                    : "💌 Date Invite"}
              </Text>
            </View>
          ) : isReschedule ? (
            <View className="rounded-full border border-violet-500/45 bg-violet-500/20 px-2.5 py-1">
              <Text className="text-[10px] font-black text-violet-200">
                {isTr ? "🔄 Başka Zaman" : "🔄 Reschedule"}
              </Text>
            </View>
          ) : (
            <View className="rounded-full border border-zinc-700 bg-zinc-800/80 px-2.5 py-1">
              <Text className="text-[10px] font-bold text-zinc-400">
                {isTr ? "Reddedildi" : "Declined"}
              </Text>
            </View>
          )}
        </View>

        {/* Optional Note */}
        {proposal.note ? (
          <View className="rounded-xl bg-zinc-950/75 border border-zinc-800/80 px-3 py-2">
            <Text className="text-xs text-zinc-200 leading-4">
              “{proposal.note}”
            </Text>
          </View>
        ) : null}

        {/* Recipient 1-Tap Action Buttons (only when pending & not proposer) */}
        {isPending && !isMine && onRespond ? (
          updating ? (
            <View className="py-1.5 items-center">
              <AppLoader size="xs" accentColor="#10b981" />
            </View>
          ) : (
            <View className="flex-row items-center gap-1.5 pt-0.5">
              <Pressable
                onPress={() => handleAction("accepted")}
                style={{
                  flex: 1.05,
                  height: 36,
                  borderRadius: 12,
                  backgroundColor: "#10b981",
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 4,
                  paddingHorizontal: 6,
                }}
              >
                <Check size={13} color="#09090b" />
                <Text className="text-[11px] font-black text-zinc-950" numberOfLines={1}>
                  {isTr ? "Kabul Et" : "Accept"}
                </Text>
              </Pressable>

              <Pressable
                onPress={() => handleAction("reschedule")}
                style={{
                  flex: 1.25,
                  height: 36,
                  borderRadius: 12,
                  borderWidth: 1,
                  borderColor: "rgba(167, 139, 250, 0.45)",
                  backgroundColor: "rgba(167, 139, 250, 0.14)",
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 4,
                  paddingHorizontal: 6,
                }}
              >
                <RefreshCw size={12} color="#ddd6fe" />
                <Text className="text-[11px] font-black text-violet-200" numberOfLines={1}>
                  {isTr ? "Başka Zaman" : "Reschedule"}
                </Text>
              </Pressable>

              <Pressable
                onPress={() => handleAction("declined")}
                style={{
                  flex: 0.9,
                  height: 36,
                  borderRadius: 12,
                  borderWidth: 1,
                  borderColor: "rgba(113, 113, 122, 0.45)",
                  backgroundColor: "rgba(39, 39, 42, 0.85)",
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 3,
                  paddingHorizontal: 6,
                }}
                accessibilityLabel={isTr ? "Reddet" : "Decline"}
              >
                <X size={12} color="#a1a1aa" />
                <Text className="text-[11px] font-bold text-zinc-300" numberOfLines={1}>
                  {isTr ? "Reddet" : "Decline"}
                </Text>
              </Pressable>
            </View>
          )
        ) : null}

        {/* Proposer waiting note + optional cancel */}
        {isPending && isMine ? (
          <View className="flex-row items-center justify-between gap-2 pt-0.5">
            <Text className="text-[11px] text-zinc-400 flex-1">
              {isTr
                ? `${displayPartner} davetini incelediğinde burada anında güncellenecek.`
                : `Updates live here as soon as ${displayPartner} responds.`}
            </Text>
            {onRespond ? (
              <Pressable
                onPress={() => handleAction("declined")}
                disabled={updating}
                className="rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1 active:bg-zinc-800"
              >
                {updating ? (
                  <AppLoader size="xs" accentColor="#a1a1aa" />
                ) : (
                  <Text className="text-[10px] font-bold text-zinc-400">
                    {isTr ? "İptal" : "Cancel"}
                  </Text>
                )}
              </Pressable>
            ) : null}
          </View>
        ) : null}

        {/* Accepted celebratory action strip: Safe Date Check-in Share */}
        {isAccepted && onShareSafeDate ? (
          <View className="flex-row items-center justify-between gap-2 pt-0.5">
            <View className="flex-row items-center gap-1.5 flex-1">
              <ShieldCheck size={13} color="#34d399" />
              <Text className="text-[11px] font-semibold text-emerald-200/90 flex-1">
                {isTr
                  ? "Harika! Güvenli buluşma kartını paylaşabilirsin."
                  : "Awesome! Share your safe check-in with a friend."}
              </Text>
            </View>
            <Pressable
              onPress={() => onShareSafeDate(proposal)}
              className="flex-row items-center gap-1 rounded-xl bg-emerald-500/20 border border-emerald-500/45 px-2.5 py-1.5 active:bg-emerald-500/30"
            >
              <Share2 size={11} color="#6ee7b7" />
              <Text className="text-[11px] font-black text-emerald-200">
                {isTr ? "Paylaş" : "Share"}
              </Text>
            </Pressable>
          </View>
        ) : null}

        {/* Reschedule quick counter-proposal CTA */}
        {isReschedule && onProposeAnother ? (
          <Pressable
            onPress={onProposeAnother}
            className="h-9 rounded-xl border border-violet-500/40 bg-violet-500/15 flex-row items-center justify-center gap-1.5 active:bg-violet-500/25"
          >
            <CalendarHeart size={13} color="#ddd6fe" />
            <Text className="text-xs font-black text-violet-200">
              {isTr ? "Yeni Zaman Öner" : "Suggest New Time"}
            </Text>
          </Pressable>
        ) : null}

        {isDeclined && onProposeAnother ? (
          <Pressable
            onPress={onProposeAnother}
            className="h-8 rounded-xl border border-zinc-800 bg-zinc-900 flex-row items-center justify-center gap-1.5 active:bg-zinc-800"
          >
            <Text className="text-[11px] font-bold text-zinc-300">
              {isTr ? "Başka Bir Plan Öner" : "Suggest Another Plan"}
            </Text>
          </Pressable>
        ) : null}
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.8)",
    alignItems: "center",
    justifyContent: "center",
    padding: 16,
  },
  backdropDismiss: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  sheet: {
    width: "100%",
    maxWidth: 440,
    maxHeight: "90%",
    borderRadius: 28,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.1)",
    backgroundColor: "#09090b",
    overflow: "hidden",
  },
});
