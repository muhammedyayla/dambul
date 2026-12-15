import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Image,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import * as Haptics from "expo-haptics";
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import Svg, { Circle, Defs, LinearGradient, Stop } from "react-native-svg";
import {
  ArrowLeft,
  Check,
  Lock,
  MessageCircle,
  RefreshCw,
  RotateCcw,
  Sparkles,
  X,
  Zap,
} from "lucide-react-native";
import { apiGet, apiPost } from "../api";
import { useI18n } from "../i18n";
import { AppLoader } from "./AppLoader";

export type SparkQuestion = {
  id: string;
  emoji: string;
  prompt_tr: string;
  prompt_en: string;
  option_a_tr: string;
  option_a_en: string;
  option_b_tr: string;
  option_b_en: string;
};

export type SparkGameState = {
  id: string;
  thread_id: string;
  question_ids: string[];
  status: "waiting" | "revealed";
  my_answers: Record<string, "a" | "b"> | null;
  other_answered: boolean;
  other_answers: Record<string, "a" | "b"> | null;
  sync_score: number | null;
  created_at: string;
};

export type SparkGamePayload = {
  questions: SparkQuestion[];
  active_game: SparkGameState | null;
};

export type SparkSyncModalProps = {
  visible: boolean;
  threadId: string;
  partnerName?: string;
  partnerAvatar?: string | null;
  initialPayload?: SparkGamePayload | null;
  vibrationEnabled?: boolean;
  onClose: () => void;
  onSendToChat: (text: string) => Promise<void> | void;
  onPayloadChange?: (payload: SparkGamePayload) => void;
};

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
    /* ignore haptic failures on unsupported devices */
  }
}

function getScoreVerdict(score: number, isTr: boolean): {
  emoji: string;
  title: string;
  subtitle: string;
  accent: string;
} {
  if (score >= 85) {
    return {
      emoji: "🔥",
      title: isTr ? "Elektrik Çarpıyor!" : "Pure Electric Chemistry!",
      subtitle: isTr
        ? "Aynı frekanstasınız — bu enerjiyi kaçırmayın!"
        : "You're on the exact same wavelength — don't miss this spark!",
      accent: "#10b981",
    };
  }
  if (score >= 60) {
    return {
      emoji: "✨",
      title: isTr ? "Güçlü Kıvılcım!" : "Strong Spark!",
      subtitle: isTr
        ? "Çoğu seçimde buluştunuz, harika bir sohbet malzemesi çıktı!"
        : "You synced on most picks — great fuel for a fun convo!",
      accent: "#FF007F",
    };
  }
  if (score >= 30) {
    return {
      emoji: "⚡",
      title: isTr ? "Tatlı Zıtlıklar!" : "Playful Contrasts!",
      subtitle: isTr
        ? "Hem ortak zemin hem eğlenceli tartışma konusu var!"
        : "Just enough common ground plus fun sparks to debate!",
      accent: "#a78bfa",
    };
  }
  return {
    emoji: "🎭",
    title: isTr ? "Zıt Kutuplar Çeker!" : "Opposites Attract!",
    subtitle: isTr
      ? "Farklı dünyalardan sürpriz bir çekim — ilk turda konuşacak çok şey var!"
      : "Totally different picks — plenty of fun banter waiting!",
    accent: "#38bdf8",
  };
}

/** Pulsing orbital lock visual for the dual-blind waiting state */
function PulsingLockAura() {
  const pulse = useSharedValue(0);
  const spin = useSharedValue(0);

  useEffect(() => {
    pulse.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 1200, easing: Easing.inOut(Easing.sin) }),
        withTiming(0, { duration: 1200, easing: Easing.inOut(Easing.sin) })
      ),
      -1,
      false
    );
    spin.value = withRepeat(
      withTiming(360, { duration: 8500, easing: Easing.linear }),
      -1,
      false
    );
    return () => {
      cancelAnimation(pulse);
      cancelAnimation(spin);
    };
  }, [pulse, spin]);

  const outerStyle = useAnimatedStyle(() => ({
    opacity: 0.22 + pulse.value * 0.45,
    transform: [{ scale: 0.94 + pulse.value * 0.16 }],
  }));

  const iconStyle = useAnimatedStyle(() => ({
    transform: [{ scale: 0.97 + pulse.value * 0.08 }],
  }));

  const ringStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${spin.value}deg` }],
  }));

  return (
    <View style={{ width: 124, height: 124, alignItems: "center", justifyContent: "center" }}>
      <Animated.View
        pointerEvents="none"
        style={[
          {
            position: "absolute",
            width: 118,
            height: 118,
            borderRadius: 59,
            backgroundColor: "rgba(255, 0, 127, 0.14)",
            borderWidth: 1,
            borderColor: "rgba(167, 139, 250, 0.4)",
          },
          outerStyle,
        ]}
      />
      <Animated.View
        pointerEvents="none"
        style={[
          {
            position: "absolute",
            width: 108,
            height: 108,
            alignItems: "center",
            justifyContent: "center",
          },
          ringStyle,
        ]}
      >
        <Svg width={108} height={108} viewBox="0 0 108 108">
          <Defs>
            <LinearGradient id="sparkWaitGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <Stop offset="0%" stopColor="#FF007F" stopOpacity="1" />
              <Stop offset="55%" stopColor="#a78bfa" stopOpacity="0.9" />
              <Stop offset="100%" stopColor="#38bdf8" stopOpacity="0.15" />
            </LinearGradient>
          </Defs>
          <Circle
            cx={54}
            cy={54}
            r={48}
            stroke="url(#sparkWaitGrad)"
            strokeWidth={2.5}
            strokeDasharray="12 8"
            strokeLinecap="round"
            fill="none"
          />
        </Svg>
      </Animated.View>
      <Animated.View
        style={[
          {
            width: 72,
            height: 72,
            borderRadius: 36,
            backgroundColor: "#18181b",
            borderWidth: 1.5,
            borderColor: "rgba(255, 0, 127, 0.55)",
            alignItems: "center",
            justifyContent: "center",
          },
          iconStyle,
        ]}
      >
        <Lock size={28} color="#FF007F" />
      </Animated.View>
    </View>
  );
}

/** Animated circular Sync Score reveal gauge (works identically on iOS, Android, and Web) */
function SyncScoreRing({
  targetScore,
  accent,
}: {
  targetScore: number;
  accent: string;
}) {
  const clamped = Math.max(0, Math.min(100, Math.round(targetScore)));
  const [displayScore, setDisplayScore] = useState(0);

  const popScale = useSharedValue(0.75);
  const glowPulse = useSharedValue(0);

  useEffect(() => {
    popScale.value = 0.75;
    popScale.value = withSpring(1, { damping: 12, stiffness: 150 });
    glowPulse.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 1300, easing: Easing.inOut(Easing.sin) }),
        withTiming(0, { duration: 1300, easing: Easing.inOut(Easing.sin) })
      ),
      -1,
      false
    );
    return () => {
      cancelAnimation(popScale);
      cancelAnimation(glowPulse);
    };
  }, [clamped, popScale, glowPulse]);

  useEffect(() => {
    let rafId = 0;
    const duration = 920;
    const start = Date.now();

    const tick = () => {
      const elapsed = Date.now() - start;
      const progress = Math.min(1, elapsed / duration);
      // Ease out cubic
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplayScore(Math.round(clamped * eased));
      if (progress < 1) {
        rafId = requestAnimationFrame(tick);
      }
    };

    setDisplayScore(0);
    rafId = requestAnimationFrame(tick);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [clamped]);

  const containerStyle = useAnimatedStyle(() => ({
    transform: [{ scale: popScale.value }],
  }));

  const auraStyle = useAnimatedStyle(() => ({
    opacity: 0.25 + glowPulse.value * 0.4,
    transform: [{ scale: 0.94 + glowPulse.value * 0.12 }],
  }));

  const boxSize = 148;
  const strokeWidth = 9;
  const radius = (boxSize - strokeWidth * 2) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - displayScore / 100);

  return (
    <Animated.View
      style={[
        {
          width: boxSize,
          height: boxSize,
          alignItems: "center",
          justifyContent: "center",
        },
        containerStyle,
      ]}
    >
      <Animated.View
        pointerEvents="none"
        style={[
          {
            position: "absolute",
            width: boxSize + 18,
            height: boxSize + 18,
            borderRadius: (boxSize + 18) / 2,
            backgroundColor: `${accent}24`,
            borderWidth: 1,
            borderColor: `${accent}55`,
          },
          auraStyle,
        ]}
      />
      <Svg
        width={boxSize}
        height={boxSize}
        viewBox={`0 0 ${boxSize} ${boxSize}`}
        style={{ transform: [{ rotate: "-90deg" }] }}
      >
        <Defs>
          <LinearGradient id="sparkScoreGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <Stop offset="0%" stopColor="#FF007F" stopOpacity="1" />
            <Stop offset="55%" stopColor="#a78bfa" stopOpacity="1" />
            <Stop offset="100%" stopColor="#10b981" stopOpacity="1" />
          </LinearGradient>
        </Defs>
        <Circle
          cx={boxSize / 2}
          cy={boxSize / 2}
          r={radius}
          stroke="rgba(255,255,255,0.08)"
          strokeWidth={strokeWidth}
          fill="#0f0f14"
        />
        <Circle
          cx={boxSize / 2}
          cy={boxSize / 2}
          r={radius}
          stroke="url(#sparkScoreGrad)"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={`${circumference.toFixed(1)} ${circumference.toFixed(1)}`}
          strokeDashoffset={dashOffset}
          fill="none"
        />
      </Svg>
      <View
        pointerEvents="none"
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Text
          style={{
            fontSize: 38,
            fontWeight: "900",
            color: "#ffffff",
            letterSpacing: -1,
          }}
        >
          %{displayScore}
        </Text>
        <Text
          style={{
            fontSize: 10,
            fontWeight: "800",
            color: accent,
            letterSpacing: 1.2,
            textTransform: "uppercase",
            marginTop: 2,
          }}
        >
          SPARK SYNC
        </Text>
      </View>
    </Animated.View>
  );
}

/** Staggered animated reveal row for each dilemma round */
function RevealRoundCard({
  index,
  question,
  myChoice,
  otherChoice,
  partnerName,
  isTr,
}: {
  index: number;
  question: SparkQuestion;
  myChoice: "a" | "b" | undefined;
  otherChoice: "a" | "b" | undefined;
  partnerName: string;
  isTr: boolean;
}) {
  const opacity = useSharedValue(0);
  const translateY = useSharedValue(16);

  useEffect(() => {
    const delay = 140 + index * 130;
    opacity.value = withDelay(delay, withTiming(1, { duration: 320 }));
    translateY.value = withDelay(
      delay,
      withSpring(0, { damping: 16, stiffness: 160 })
    );
  }, [index, opacity, translateY]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateY: translateY.value }],
  }));

  const matched = Boolean(myChoice && otherChoice && myChoice === otherChoice);
  const prompt = isTr ? question.prompt_tr : question.prompt_en;
  const labelFor = (choice: "a" | "b" | undefined) => {
    if (choice === "a") return isTr ? question.option_a_tr : question.option_a_en;
    if (choice === "b") return isTr ? question.option_b_tr : question.option_b_en;
    return "—";
  };

  return (
    <Animated.View
      style={[
        {
          borderRadius: 18,
          borderWidth: 1,
          borderColor: matched
            ? "rgba(16, 185, 129, 0.45)"
            : "rgba(167, 139, 250, 0.35)",
          backgroundColor: matched
            ? "rgba(16, 185, 129, 0.08)"
            : "rgba(167, 139, 250, 0.08)",
          padding: 12,
          gap: 10,
        },
        animStyle,
      ]}
    >
      <View className="flex-row items-center justify-between gap-2">
        <View className="flex-row items-center gap-2 flex-1 min-w-0">
          <Text style={{ fontSize: 18 }}>{question.emoji}</Text>
          <Text
            className="text-xs font-bold text-zinc-100 flex-1"
            numberOfLines={2}
          >
            {prompt}
          </Text>
        </View>
        <View
          style={{
            paddingHorizontal: 9,
            paddingVertical: 4,
            borderRadius: 999,
            backgroundColor: matched
              ? "rgba(16, 185, 129, 0.2)"
              : "rgba(167, 139, 250, 0.2)",
            borderWidth: 1,
            borderColor: matched
              ? "rgba(16, 185, 129, 0.5)"
              : "rgba(167, 139, 250, 0.45)",
          }}
        >
          <Text
            style={{
              fontSize: 10,
              fontWeight: "900",
              color: matched ? "#6ee7b7" : "#ddd6fe",
            }}
          >
            {matched
              ? isTr
                ? "🎯 İkiniz de Aynı!"
                : "🎯 Same Pick!"
              : isTr
                ? "⚡ Zıt Kutuplar!"
                : "⚡ Opposites!"}
          </Text>
        </View>
      </View>

      <View className="flex-row gap-2">
        <View className="flex-1 rounded-xl bg-zinc-900/90 border border-zinc-800 px-3 py-2">
          <Text className="text-[10px] font-bold text-zinc-400 uppercase mb-0.5">
            {isTr ? "Sen" : "You"}
          </Text>
          <Text
            className="text-xs font-extrabold text-white"
            numberOfLines={2}
          >
            {labelFor(myChoice)}
          </Text>
        </View>
        <View className="flex-1 rounded-xl bg-zinc-900/90 border border-zinc-800 px-3 py-2">
          <Text
            className="text-[10px] font-bold text-zinc-400 uppercase mb-0.5"
            numberOfLines={1}
          >
            {partnerName}
          </Text>
          <Text
            className="text-xs font-extrabold text-white"
            numberOfLines={2}
          >
            {labelFor(otherChoice)}
          </Text>
        </View>
      </View>
    </Animated.View>
  );
}

/** Tactile spring choice card for dilemma A / B */
function DilemmaChoiceButton({
  badge,
  label,
  selected,
  accentColor,
  disabled,
  onPress,
}: {
  badge: "A" | "B";
  label: string;
  selected: boolean;
  accentColor: string;
  disabled?: boolean;
  onPress: () => void;
}) {
  const pressScale = useSharedValue(1);
  const animStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pressScale.value }],
  }));

  return (
    <Animated.View style={animStyle}>
      <Pressable
        disabled={disabled}
        onPressIn={() => {
          pressScale.value = withSpring(0.96, { damping: 16, stiffness: 320 });
        }}
        onPressOut={() => {
          pressScale.value = withSpring(1, { damping: 14, stiffness: 260 });
        }}
        onPress={onPress}
        style={{
          borderRadius: 20,
          borderWidth: selected ? 2 : 1,
          borderColor: selected ? accentColor : "rgba(255,255,255,0.12)",
          backgroundColor: selected ? `${accentColor}24` : "#141418",
          paddingHorizontal: 16,
          paddingVertical: 16,
          flexDirection: "row",
          alignItems: "center",
          gap: 12,
        }}
      >
        <View
          style={{
            width: 34,
            height: 34,
            borderRadius: 12,
            backgroundColor: selected ? accentColor : `${accentColor}22`,
            borderWidth: 1,
            borderColor: selected ? accentColor : `${accentColor}55`,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          {selected ? (
            <Check size={17} color="#ffffff" />
          ) : (
            <Text style={{ fontSize: 13, fontWeight: "900", color: accentColor }}>
              {badge}
            </Text>
          )}
        </View>
        <Text
          style={{
            flex: 1,
            fontSize: 15,
            fontWeight: "800",
            color: "#ffffff",
            lineHeight: 21,
          }}
        >
          {label}
        </Text>
      </Pressable>
    </Animated.View>
  );
}

export function SparkSyncModal({
  visible,
  threadId,
  partnerName,
  partnerAvatar,
  initialPayload = null,
  vibrationEnabled = true,
  onClose,
  onSendToChat,
  onPayloadChange,
}: SparkSyncModalProps) {
  const { lang } = useI18n();
  const isTr = lang === "tr";
  const displayPartner = partnerName?.trim() || (isTr ? "Eşleşmen" : "Your Match");

  const [payload, setPayload] = useState<SparkGamePayload | null>(initialPayload);
  const [loading, setLoading] = useState(false);
  const [busyAction, setBusyAction] = useState<"start" | "submit" | "send" | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [draftAnswers, setDraftAnswers] = useState<Record<string, "a" | "b">>({});
  const [roundIdx, setRoundIdx] = useState(0);
  const [highlightedChoice, setHighlightedChoice] = useState<"a" | "b" | null>(null);
  const [nudgeSent, setNudgeSent] = useState(false);

  const prevStatusRef = useRef<string | null>(null);
  const transitionTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Reanimated transitions for modal sheet & round card
  const sheetScale = useSharedValue(0.94);
  const sheetOpacity = useSharedValue(0);
  const cardTranslateX = useSharedValue(0);
  const cardOpacity = useSharedValue(1);
  const cardScale = useSharedValue(1);

  const syncPayload = useCallback(
    (next: SparkGamePayload) => {
      setPayload(next);
      onPayloadChange?.(next);
    },
    [onPayloadChange]
  );

  // Keep synced with external initialPayload updates when modal is closed
  useEffect(() => {
    if (!visible && initialPayload) {
      setPayload(initialPayload);
    }
  }, [initialPayload, visible]);

  const fetchGame = useCallback(
    async (silent = false) => {
      if (!threadId) return;
      if (!silent) {
        setLoading(true);
        setErrorMsg(null);
      }
      try {
        const res = await apiGet<SparkGamePayload>(
          `/api/chat/${threadId}/spark-game`
        );
        syncPayload(res);
      } catch (err) {
        if (!silent) {
          setErrorMsg(
            err instanceof Error
              ? err.message
              : isTr
                ? "Kıvılcım Düellosu yüklenemedi."
                : "Could not load Spark Sync."
          );
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [threadId, isTr, syncPayload]
  );

  // Entrance animation + initial fetch when modal opens
  useEffect(() => {
    if (!visible) {
      if (transitionTimeoutRef.current) {
        clearTimeout(transitionTimeoutRef.current);
        transitionTimeoutRef.current = null;
      }
      return;
    }

    sheetScale.value = 0.94;
    sheetOpacity.value = 0;
    sheetScale.value = withSpring(1, { damping: 16, stiffness: 210 });
    sheetOpacity.value = withTiming(1, { duration: 200 });

    setNudgeSent(false);
    setErrorMsg(null);
    void fetchGame(Boolean(payload));
  }, [visible, fetchGame, sheetScale, sheetOpacity]);

  // Reset local draft when active game changes
  const activeGame = payload?.active_game ?? null;
  const activeGameId = activeGame?.id ?? null;

  useEffect(() => {
    setDraftAnswers({});
    setRoundIdx(0);
    setHighlightedChoice(null);
    cardTranslateX.value = 0;
    cardOpacity.value = 1;
    cardScale.value = 1;
  }, [activeGameId, cardTranslateX, cardOpacity, cardScale]);

  // Celebrate with haptic feedback when transitioning from waiting -> revealed!
  useEffect(() => {
    const nextStatus = activeGame?.status ?? null;
    if (visible && prevStatusRef.current === "waiting" && nextStatus === "revealed") {
      triggerHaptic("success", vibrationEnabled);
    }
    prevStatusRef.current = nextStatus;
  }, [activeGame?.status, visible, vibrationEnabled]);

  // Live polling while in waiting state so reveal fires automatically as soon as partner answers
  const isWaitingForPartner = Boolean(
    visible &&
      activeGame &&
      activeGame.status === "waiting" &&
      activeGame.my_answers &&
      Object.keys(activeGame.my_answers).length > 0
  );

  useEffect(() => {
    if (!isWaitingForPartner) return;
    const timer = setInterval(() => {
      void fetchGame(true);
    }, 4000);
    return () => clearInterval(timer);
  }, [isWaitingForPartner, fetchGame]);

  // Resolve the 3 round questions in exact game order
  const gameQuestions = useMemo<SparkQuestion[]>(() => {
    const all = payload?.questions || [];
    if (!activeGame?.question_ids?.length) return all.slice(0, 3);
    const byId = new Map(all.map((q) => [q.id, q]));
    const ordered = activeGame.question_ids
      .map((id) => byId.get(id))
      .filter((q): q is SparkQuestion => Boolean(q));
    return ordered.length > 0 ? ordered : all.slice(0, 3);
  }, [payload, activeGame]);

  const hasSubmittedMine = Boolean(
    activeGame?.my_answers && Object.keys(activeGame.my_answers).length > 0
  );

  const mode: "loading" | "intro" | "playing" | "waiting" | "revealed" =
    loading && !payload
      ? "loading"
      : !activeGame
        ? "intro"
        : activeGame.status === "revealed"
          ? "revealed"
          : hasSubmittedMine
            ? "waiting"
            : "playing";

  const handleStartNewRound = async () => {
    if (!threadId || busyAction) return;
    triggerHaptic("medium", vibrationEnabled);
    setBusyAction("start");
    setErrorMsg(null);
    try {
      const res = await apiPost<SparkGamePayload>(
        `/api/chat/${threadId}/spark-game`,
        { action: "start" }
      );
      setDraftAnswers({});
      setRoundIdx(0);
      setHighlightedChoice(null);
      setNudgeSent(false);
      syncPayload(res);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : isTr
            ? "Yeni tur başlatılamadı."
            : "Could not start a new round."
      );
    } finally {
      setBusyAction(null);
    }
  };

  const submitAllAnswers = async (
    gameId: string,
    answers: Record<string, "a" | "b">
  ) => {
    if (!threadId) return;
    setBusyAction("submit");
    setErrorMsg(null);
    try {
      const res = await apiPost<SparkGamePayload>(
        `/api/chat/${threadId}/spark-game`,
        {
          action: "submit",
          game_id: gameId,
          answers,
        }
      );
      if (res.active_game?.status === "revealed") {
        triggerHaptic("success", vibrationEnabled);
      } else {
        triggerHaptic("medium", vibrationEnabled);
      }
      syncPayload(res);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : isTr
            ? "Cevaplar kaydedilemedi. Tekrar dene."
            : "Could not submit answers. Please try again."
      );
    } finally {
      setBusyAction(null);
      setHighlightedChoice(null);
    }
  };

  const handleSelectOption = (questionId: string, choice: "a" | "b") => {
    if (!activeGame || busyAction || highlightedChoice) return;
    triggerHaptic("light", vibrationEnabled);
    setHighlightedChoice(choice);

    const updatedAnswers: Record<string, "a" | "b"> = {
      ...draftAnswers,
      [questionId]: choice,
    };
    setDraftAnswers(updatedAnswers);

    const isLastRound = roundIdx >= gameQuestions.length - 1;
    if (isLastRound) {
      transitionTimeoutRef.current = setTimeout(() => {
        void submitAllAnswers(activeGame.id, updatedAnswers);
      }, 220);
      return;
    }

    // Slide current dilemma card out left, then spring the next round in from right
    transitionTimeoutRef.current = setTimeout(() => {
      cardTranslateX.value = withTiming(-44, { duration: 150 });
      cardOpacity.value = withTiming(0, { duration: 150 });
      cardScale.value = withTiming(0.95, { duration: 150 });

      transitionTimeoutRef.current = setTimeout(() => {
        setRoundIdx((prev) => Math.min(gameQuestions.length - 1, prev + 1));
        setHighlightedChoice(null);
        cardTranslateX.value = 48;
        cardOpacity.value = 0;
        cardScale.value = 0.96;
        cardTranslateX.value = withSpring(0, { damping: 16, stiffness: 190 });
        cardOpacity.value = withTiming(1, { duration: 200 });
        cardScale.value = withSpring(1, { damping: 16, stiffness: 200 });
      }, 155);
    }, 170);
  };

  const handleGoBackRound = () => {
    if (roundIdx <= 0 || busyAction || highlightedChoice) return;
    triggerHaptic("light", vibrationEnabled);
    cardTranslateX.value = -32;
    cardOpacity.value = 0.4;
    setRoundIdx((prev) => Math.max(0, prev - 1));
    cardTranslateX.value = withSpring(0, { damping: 16, stiffness: 200 });
    cardOpacity.value = withTiming(1, { duration: 180 });
  };

  const handleSendScoreToChat = async () => {
    if (!activeGame || busyAction) return;
    setBusyAction("send");
    triggerHaptic("medium", vibrationEnabled);
    try {
      const score = activeGame.sync_score ?? 0;
      let matchCount = 0;
      for (const q of gameQuestions) {
        if (
          activeGame.my_answers?.[q.id] &&
          activeGame.my_answers[q.id] === activeGame.other_answers?.[q.id]
        ) {
          matchCount += 1;
        }
      }
      const total = Math.max(gameQuestions.length, 1);
      const summary = isTr
        ? `⚡ Kıvılcım Düellosu Sonucu: %${score} Uyum! (${matchCount}/${total} aynı seçim) ${
            score >= 66 ? "🔥 Aynı frekanstayız!" : "⚡ Zıt kutuplar çekiyor, hangisine şaşırdın?"
          }`
        : `⚡ Spark Sync Result: ${score}% Match! (${matchCount}/${total} same picks) ${
            score >= 66 ? "🔥 Same wavelength!" : "⚡ Opposites attract — which pick surprised you?"
          }`;
      await onSendToChat(summary);
      onClose();
    } finally {
      setBusyAction(null);
    }
  };

  const handleSendNudge = async () => {
    if (busyAction || nudgeSent) return;
    setBusyAction("send");
    triggerHaptic("light", vibrationEnabled);
    try {
      const msg = isTr
        ? "⚡ Kıvılcım Düellosu'nda 3 cevabımı kilitledim! Sıra sende — bakalım uyum skorumuz kaç çıkacak? 🔒✨"
        : "⚡ I just locked in my 3 Spark Sync answers! Your turn — let's see our chemistry score! 🔒✨";
      await onSendToChat(msg);
      setNudgeSent(true);
    } finally {
      setBusyAction(null);
    }
  };

  const sheetAnimStyle = useAnimatedStyle(() => ({
    opacity: sheetOpacity.value,
    transform: [{ scale: sheetScale.value }],
  }));

  const questionCardAnimStyle = useAnimatedStyle(() => ({
    opacity: cardOpacity.value,
    transform: [
      { translateX: cardTranslateX.value },
      { scale: cardScale.value },
    ],
  }));

  const currentQuestion = gameQuestions[roundIdx] ?? null;
  const computedScore = useMemo(() => {
    if (activeGame?.sync_score != null) return activeGame.sync_score;
    if (!activeGame?.my_answers || !activeGame?.other_answers || gameQuestions.length === 0) {
      return 0;
    }
    let same = 0;
    for (const q of gameQuestions) {
      if (activeGame.my_answers[q.id] && activeGame.my_answers[q.id] === activeGame.other_answers[q.id]) {
        same += 1;
      }
    }
    return Math.round((same / gameQuestions.length) * 100);
  }, [activeGame, gameQuestions]);

  const verdict = getScoreVerdict(computedScore, isTr);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.modalBackdrop}>
        <Pressable
          onPress={onClose}
          style={styles.backdropDismiss}
          accessibilityLabel={isTr ? "Kapat" : "Close"}
        />

        <Animated.View style={[styles.sheet, sheetAnimStyle]}>
          {/* Top neon accent bar */}
          <View
            style={{
              height: 3,
              width: "100%",
              backgroundColor: "#FF007F",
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
                  backgroundColor: "rgba(255, 0, 127, 0.16)",
                  borderWidth: 1,
                  borderColor: "rgba(255, 0, 127, 0.45)",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Zap size={18} color="#FF007F" />
              </View>
              <View className="flex-1 min-w-0">
                <Text className="text-base font-black text-white" numberOfLines={1}>
                  {isTr ? "Kıvılcım Düellosu" : "Spark Sync"}
                </Text>
                <Text className="text-[11px] text-zinc-400" numberOfLines={1}>
                  {isTr
                    ? `${displayPartner} ile Çift Kör Kimya Oyunu`
                    : `Dual-Blind Chemistry Game with ${displayPartner}`}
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
              <View className="rounded-2xl border border-rose-500/40 bg-rose-950/30 px-4 py-3 flex-row items-center justify-between gap-2">
                <Text className="text-xs font-semibold text-rose-200 flex-1">
                  {errorMsg}
                </Text>
                <Pressable
                  onPress={() => void fetchGame(false)}
                  className="rounded-lg bg-rose-500/20 px-2.5 py-1.5"
                >
                  <Text className="text-[11px] font-black text-rose-200">
                    {isTr ? "Yenile" : "Retry"}
                  </Text>
                </Pressable>
              </View>
            ) : null}

            {/* STATE 1: LOADING */}
            {mode === "loading" ? (
              <View className="py-12 items-center justify-center">
                <AppLoader
                  size="md"
                  accentColor="#FF007F"
                  label={isTr ? "Düello hazırlanıyor..." : "Preparing Spark Sync..."}
                />
              </View>
            ) : null}

            {/* STATE 2: INTRO */}
            {mode === "intro" ? (
              <View className="items-center gap-4 py-2">
                <View
                  style={{
                    width: 84,
                    height: 84,
                    borderRadius: 28,
                    backgroundColor: "rgba(255, 0, 127, 0.14)",
                    borderWidth: 1.5,
                    borderColor: "rgba(255, 0, 127, 0.5)",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Text style={{ fontSize: 38 }}>⚡</Text>
                </View>

                <View className="items-center gap-1.5">
                  <Text className="text-xl font-black text-white text-center">
                    {isTr ? "Bu mu, Şu mu? (Çift Kör)" : "This or That? (Dual-Blind)"}
                  </Text>
                  <Text className="text-xs text-zinc-400 text-center leading-5 px-2">
                    {isTr
                      ? `${displayPartner} ile aynı 3 eğlenceli ikilemi yanıtlayın. İkiniz de bitirene kadar cevaplar gizli kalır — sonra uyum skorunuz patlar!`
                      : `Answer the same 3 fun dilemmas with ${displayPartner}. Answers stay locked until you BOTH finish — then your Sync Score unlocks!`}
                  </Text>
                </View>

                <View className="w-full flex-row gap-2">
                  <View className="flex-1 rounded-2xl border border-zinc-800 bg-zinc-900/80 p-3 items-center gap-1">
                    <Text style={{ fontSize: 18 }}>🎯</Text>
                    <Text className="text-[11px] font-black text-white text-center">
                      {isTr ? "3 Hızlı Tur" : "3 Fast Rounds"}
                    </Text>
                    <Text className="text-[10px] text-zinc-400 text-center">
                      {isTr ? "Tek dokunuş" : "One tap each"}
                    </Text>
                  </View>
                  <View className="flex-1 rounded-2xl border border-zinc-800 bg-zinc-900/80 p-3 items-center gap-1">
                    <Text style={{ fontSize: 18 }}>🔒</Text>
                    <Text className="text-[11px] font-black text-white text-center">
                      {isTr ? "Çift Kör Kilit" : "Dual-Blind"}
                    </Text>
                    <Text className="text-[10px] text-zinc-400 text-center">
                      {isTr ? "Kopya yok" : "Zero spoilers"}
                    </Text>
                  </View>
                  <View className="flex-1 rounded-2xl border border-zinc-800 bg-zinc-900/80 p-3 items-center gap-1">
                    <Text style={{ fontSize: 18 }}>🔥</Text>
                    <Text className="text-[11px] font-black text-white text-center">
                      {isTr ? "Anlık Skor" : "Live Reveal"}
                    </Text>
                    <Text className="text-[10px] text-zinc-400 text-center">
                      {isTr ? "%0–100 Uyum" : "0–100% Sync"}
                    </Text>
                  </View>
                </View>

                <Pressable
                  onPress={() => void handleStartNewRound()}
                  disabled={busyAction !== null}
                  style={{
                    width: "100%",
                    height: 52,
                    borderRadius: 16,
                    backgroundColor: "#FF007F",
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 8,
                    marginTop: 4,
                  }}
                >
                  {busyAction === "start" ? (
                    <AppLoader size="xs" accentColor="#ffffff" />
                  ) : (
                    <>
                      <Zap size={18} color="#ffffff" />
                      <Text className="text-sm font-black text-white">
                        {isTr ? "Kıvılcım Düellosunu Başlat" : "Start Spark Sync"}
                      </Text>
                    </>
                  )}
                </Pressable>
              </View>
            ) : null}

            {/* STATE 3: PLAYING 3 ROUNDS */}
            {mode === "playing" && currentQuestion ? (
              <View className="gap-4">
                {/* Partner already waiting alert */}
                {activeGame?.other_answered ? (
                  <View
                    style={{
                      borderRadius: 14,
                      borderWidth: 1,
                      borderColor: "rgba(255, 0, 127, 0.45)",
                      backgroundColor: "rgba(255, 0, 127, 0.12)",
                      paddingHorizontal: 12,
                      paddingVertical: 10,
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 10,
                    }}
                  >
                    {partnerAvatar ? (
                      <Image
                        source={{ uri: partnerAvatar }}
                        style={{ width: 28, height: 28, borderRadius: 14 }}
                      />
                    ) : (
                      <Text style={{ fontSize: 18 }}>🔥</Text>
                    )}
                    <Text className="text-xs font-bold text-pink-200 flex-1 leading-4">
                      {isTr
                        ? `${displayPartner} cevaplarını kilitledi! 3 turu bitir, skor anında açılsın.`
                        : `${displayPartner} already locked in! Finish 3 rounds for instant reveal.`}
                    </Text>
                  </View>
                ) : null}

                {/* Segmented Round Progress */}
                <View className="gap-2">
                  <View className="flex-row items-center justify-between">
                    <View className="flex-row items-center gap-2">
                      {roundIdx > 0 ? (
                        <Pressable
                          onPress={handleGoBackRound}
                          className="h-7 w-7 rounded-full bg-zinc-900 border border-zinc-800 items-center justify-center active:bg-zinc-800"
                        >
                          <ArrowLeft size={14} color="#e4e4e7" />
                        </Pressable>
                      ) : null}
                      <Text className="text-xs font-black text-pink-400 tracking-wider uppercase">
                        {isTr
                          ? `Tur ${roundIdx + 1} / ${gameQuestions.length}`
                          : `Round ${roundIdx + 1} / ${gameQuestions.length}`}
                      </Text>
                    </View>
                    <View className="flex-row items-center gap-1 rounded-full bg-zinc-900 border border-zinc-800 px-2.5 py-1">
                      <Lock size={10} color="#a78bfa" />
                      <Text className="text-[10px] font-bold text-zinc-400">
                        {isTr ? "Gizli seçim" : "Secret pick"}
                      </Text>
                    </View>
                  </View>

                  <View className="flex-row gap-2">
                    {gameQuestions.map((q, idx) => {
                      const done = Boolean(draftAnswers[q.id]);
                      const active = idx === roundIdx;
                      return (
                        <View
                          key={q.id}
                          style={{
                            flex: 1,
                            height: 5,
                            borderRadius: 999,
                            backgroundColor: active
                              ? "#FF007F"
                              : done
                                ? "#a78bfa"
                                : "rgba(255,255,255,0.1)",
                          }}
                        />
                      );
                    })}
                  </View>
                </View>

                {/* Animated Question Card */}
                {busyAction === "submit" ? (
                  <View className="py-10 items-center justify-center">
                    <AppLoader
                      size="md"
                      accentColor="#FF007F"
                      label={isTr ? "Cevapların kilitleniyor..." : "Locking your answers..."}
                    />
                  </View>
                ) : (
                  <Animated.View style={[{ gap: 14 }, questionCardAnimStyle]}>
                    <View className="rounded-3xl border border-zinc-800 bg-zinc-900/75 p-5 items-center gap-2.5">
                      <View
                        style={{
                          width: 56,
                          height: 56,
                          borderRadius: 20,
                          backgroundColor: "rgba(167, 139, 250, 0.14)",
                          borderWidth: 1,
                          borderColor: "rgba(167, 139, 250, 0.35)",
                          alignItems: "center",
                          justifyContent: "center",
                        }}
                      >
                        <Text style={{ fontSize: 30 }}>{currentQuestion.emoji}</Text>
                      </View>
                      <Text className="text-lg font-black text-white text-center leading-6">
                        {isTr ? currentQuestion.prompt_tr : currentQuestion.prompt_en}
                      </Text>
                    </View>

                    {/* Option A */}
                    <DilemmaChoiceButton
                      badge="A"
                      label={
                        isTr
                          ? currentQuestion.option_a_tr
                          : currentQuestion.option_a_en
                      }
                      selected={
                        highlightedChoice === "a" ||
                        (!highlightedChoice && draftAnswers[currentQuestion.id] === "a")
                      }
                      accentColor="#FF007F"
                      disabled={busyAction !== null}
                      onPress={() => handleSelectOption(currentQuestion.id, "a")}
                    />

                    {/* VS Divider */}
                    <View className="flex-row items-center gap-3 px-4">
                      <View className="flex-1 h-px bg-zinc-800" />
                      <View className="rounded-full bg-zinc-900 border border-zinc-800 px-3 py-0.5">
                        <Text className="text-[10px] font-black text-zinc-400 tracking-widest">
                          VS
                        </Text>
                      </View>
                      <View className="flex-1 h-px bg-zinc-800" />
                    </View>

                    {/* Option B */}
                    <DilemmaChoiceButton
                      badge="B"
                      label={
                        isTr
                          ? currentQuestion.option_b_tr
                          : currentQuestion.option_b_en
                      }
                      selected={
                        highlightedChoice === "b" ||
                        (!highlightedChoice && draftAnswers[currentQuestion.id] === "b")
                      }
                      accentColor="#a78bfa"
                      disabled={busyAction !== null}
                      onPress={() => handleSelectOption(currentQuestion.id, "b")}
                    />
                  </Animated.View>
                )}
              </View>
            ) : null}

            {/* STATE 4: WAITING FOR PARTNER */}
            {mode === "waiting" && activeGame ? (
              <View className="items-center gap-4 py-2">
                <PulsingLockAura />

                <View className="items-center gap-1.5 px-2">
                  <Text className="text-lg font-black text-white text-center">
                    {isTr
                      ? "Karşı tarafın cevabı bekleniyor 🔒"
                      : "Waiting for their answers 🔒"}
                  </Text>
                  <Text className="text-xs text-zinc-400 text-center leading-5">
                    {isTr
                      ? `Cevapların mühürlendi! ${displayPartner} 3 turunu bitirdiği anda ikinizin cevapları ve uyum skoru birlikte açılacak.`
                      : `Your picks are sealed! As soon as ${displayPartner} finishes their 3 rounds, both answers and your Sync Score unlock together.`}
                  </Text>
                </View>

                {/* Sealed summary of my picks */}
                <View className="w-full rounded-2xl border border-zinc-800 bg-zinc-900/70 p-3.5 gap-2">
                  <Text className="text-[11px] font-extrabold text-zinc-400 uppercase tracking-wider">
                    {isTr ? "Senin Kilitli Seçimlerin" : "Your Sealed Picks"}
                  </Text>
                  {gameQuestions.map((q) => {
                    const pick = activeGame.my_answers?.[q.id];
                    const pickLabel =
                      pick === "a"
                        ? isTr
                          ? q.option_a_tr
                          : q.option_a_en
                        : isTr
                          ? q.option_b_tr
                          : q.option_b_en;
                    return (
                      <View
                        key={q.id}
                        className="flex-row items-center gap-2 rounded-xl bg-zinc-950/80 border border-zinc-800/80 px-3 py-2"
                      >
                        <Text style={{ fontSize: 15 }}>{q.emoji}</Text>
                        <Text
                          className="text-xs font-bold text-zinc-200 flex-1"
                          numberOfLines={1}
                        >
                          {pickLabel}
                        </Text>
                        <Lock size={12} color="#a78bfa" />
                      </View>
                    );
                  })}
                </View>

                <View className="w-full gap-2.5">
                  <Pressable
                    onPress={() => void handleSendNudge()}
                    disabled={busyAction !== null || nudgeSent}
                    style={{
                      width: "100%",
                      height: 48,
                      borderRadius: 15,
                      backgroundColor: nudgeSent ? "#10b981" : "#FF007F",
                      flexDirection: "row",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 8,
                    }}
                  >
                    {busyAction === "send" ? (
                      <AppLoader size="xs" accentColor="#ffffff" />
                    ) : nudgeSent ? (
                      <>
                        <Check size={16} color="#ffffff" />
                        <Text className="text-xs font-black text-white">
                          {isTr ? "Sohbete Davet Gönderildi!" : "Nudge Sent to Chat!"}
                        </Text>
                      </>
                    ) : (
                      <>
                        <MessageCircle size={16} color="#ffffff" />
                        <Text className="text-xs font-black text-white">
                          {isTr
                            ? "Sohbetten Sıra Sende Hatırlat ⚡"
                            : "Send 'Your Turn' Nudge ⚡"}
                        </Text>
                      </>
                    )}
                  </Pressable>

                  <Pressable
                    onPress={() => void fetchGame(false)}
                    disabled={loading}
                    className="h-10 rounded-xl border border-zinc-800 bg-zinc-900 flex-row items-center justify-center gap-2 active:bg-zinc-800"
                  >
                    <RefreshCw size={13} color="#a1a1aa" />
                    <Text className="text-xs font-bold text-zinc-300">
                      {isTr ? "Durumu Şimdi Kontrol Et" : "Check Status Now"}
                    </Text>
                  </Pressable>
                </View>
              </View>
            ) : null}

            {/* STATE 5: REVEALED CELEBRATION */}
            {mode === "revealed" && activeGame ? (
              <View className="items-center gap-4">
                <SyncScoreRing targetScore={computedScore} accent={verdict.accent} />

                <View className="items-center gap-1 px-2">
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 6,
                      paddingHorizontal: 12,
                      paddingVertical: 5,
                      borderRadius: 999,
                      backgroundColor: `${verdict.accent}20`,
                      borderWidth: 1,
                      borderColor: `${verdict.accent}55`,
                    }}
                  >
                    <Sparkles size={13} color={verdict.accent} />
                    <Text
                      style={{
                        fontSize: 13,
                        fontWeight: "900",
                        color: "#ffffff",
                      }}
                    >
                      {verdict.emoji} {verdict.title}
                    </Text>
                  </View>
                  <Text className="text-xs text-zinc-400 text-center leading-5 mt-1">
                    {verdict.subtitle}
                  </Text>
                </View>

                {/* 3-Round Side-by-Side Comparison */}
                <View className="w-full gap-2.5">
                  {gameQuestions.map((q, idx) => (
                    <RevealRoundCard
                      key={q.id}
                      index={idx}
                      question={q}
                      myChoice={activeGame.my_answers?.[q.id]}
                      otherChoice={activeGame.other_answers?.[q.id]}
                      partnerName={displayPartner}
                      isTr={isTr}
                    />
                  ))}
                </View>

                {/* Reveal Footer Actions */}
                <View className="w-full gap-2.5 pt-1">
                  <Pressable
                    onPress={() => void handleSendScoreToChat()}
                    disabled={busyAction !== null}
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
                    {busyAction === "send" ? (
                      <AppLoader size="xs" accentColor="#ffffff" />
                    ) : (
                      <>
                        <MessageCircle size={17} color="#ffffff" />
                        <Text className="text-sm font-black text-white">
                          {isTr ? "💬 Sohbete Gönder" : "💬 Send to Chat"}
                        </Text>
                      </>
                    )}
                  </Pressable>

                  <Pressable
                    onPress={() => void handleStartNewRound()}
                    disabled={busyAction !== null}
                    style={{
                      width: "100%",
                      height: 46,
                      borderRadius: 14,
                      borderWidth: 1,
                      borderColor: "rgba(167, 139, 250, 0.45)",
                      backgroundColor: "rgba(167, 139, 250, 0.12)",
                      flexDirection: "row",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 8,
                    }}
                  >
                    {busyAction === "start" ? (
                      <AppLoader size="xs" accentColor="#a78bfa" />
                    ) : (
                      <>
                        <RotateCcw size={15} color="#c4b5fd" />
                        <Text className="text-xs font-black text-violet-200">
                          {isTr ? "Yeni Tur Başlat" : "Start New Round"}
                        </Text>
                      </>
                    )}
                  </Pressable>
                </View>
              </View>
            ) : null}
          </ScrollView>
        </Animated.View>
      </View>
    </Modal>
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
