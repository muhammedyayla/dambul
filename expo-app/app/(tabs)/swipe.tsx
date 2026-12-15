import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  View,
  Text,
  Pressable,
  Image,
  Modal,
  ScrollView,
  TextInput,
  KeyboardAvoidingView,
  Platform,
  useWindowDimensions,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter, useFocusEffect } from "expo-router";
import * as Haptics from "expo-haptics";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  Easing,
  Extrapolation,
  cancelAnimation,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import {
  Heart,
  X,
  Sparkles,
  History,
  SlidersHorizontal,
  RotateCcw,
  Send,
} from "lucide-react-native";
import { apiGet, apiPatch, apiPost } from "../../src/api";
import { useUser } from "../../src/context/UserContext";
import { useI18n } from "../../src/i18n";
import { optimizeImageUrl } from "../../src/lib/imageUrl";
import {
  buildSparkNoteSuggestions,
  computeVibeCompatibility,
} from "../../src/lib/vibeCompatibility";
import { ProfileDetailView, ProfileDetailUser } from "../../src/components/ProfileDetailView";
import { AppLoader } from "../../src/components/AppLoader";
import { FadeSlideIn, SpringPressable } from "../../src/components/MotionPrimitives";

const MAX_SPARK_NOTE_LEN = 160;

export default function SwipeScreen() {
  const router = useRouter();
  const { user, showToast } = useUser();
  const { t, lang } = useI18n();
  const isTr = lang === "tr";
  const { width: screenWidth } = useWindowDimensions();

  const swipeThreshold = Math.min(125, Math.max(88, Math.round(screenWidth * 0.27)));

  const [stack, setStack] = useState<ProfileDetailUser[]>([]);
  const [lastSwiped, setLastSwiped] = useState<ProfileDetailUser | null>(null);
  const [lastSwipeDir, setLastSwipeDir] = useState<1 | -1>(1);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: "like" | "pass" | "spark" } | null>(null);

  // Spark Note (Kıvılcım Notu) modal state
  const [sparkModalOpen, setSparkModalOpen] = useState(false);
  const [sparkNote, setSparkNote] = useState("");

  const stackRef = useRef<ProfileDetailUser[]>([]);
  stackRef.current = stack;
  const screenWidthRef = useRef(screenWidth);
  screenWidthRef.current = screenWidth;
  const isSwipingRef = useRef(false);
  const undoIncomingDirRef = useRef<0 | 1 | -1>(0);
  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Reanimated shared values for 3D page-turn gesture & animations
  const translateX = useSharedValue(0);
  const translateY = useSharedValue(0);
  const isAnimating = useSharedValue(false);
  const crossedThreshold = useSharedValue(0);
  const sparkAura = useSharedValue(0);

  const prefSignature = `${user?.pref_gender ?? ""}|${user?.pref_age_min ?? ""}|${user?.pref_age_max ?? ""}|${user?.pref_distance_km ?? ""}|${user?.pref_height_min ?? ""}|${user?.pref_height_max ?? ""}`;
  const lastPrefSigRef = useRef<string>("");

  const hapticsEnabled = Platform.OS !== "web" && user?.vibration_enabled !== false;

  const triggerThresholdHaptic = useCallback(() => {
    if (!hapticsEnabled) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
  }, [hapticsEnabled]);

  const triggerCommitHaptic = useCallback(
    (kind: "like" | "pass" | "spark") => {
      if (!hapticsEnabled) return;
      const style =
        kind === "pass"
          ? Haptics.ImpactFeedbackStyle.Light
          : Haptics.ImpactFeedbackStyle.Medium;
      Haptics.impactAsync(style).catch(() => undefined);
    },
    [hapticsEnabled]
  );

  // Subtle breathing glow on the Spark Note dock button
  useEffect(() => {
    sparkAura.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 1350, easing: Easing.inOut(Easing.sin) }),
        withTiming(0, { duration: 1350, easing: Easing.inOut(Easing.sin) })
      ),
      -1,
      false
    );
    return () => {
      cancelAnimation(sparkAura);
      if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
    };
  }, [sparkAura]);

  const load = useCallback(async (showSpinner = true) => {
    if (showSpinner) setLoading(true);
    try {
      const list = await apiGet<ProfileDetailUser[]>("/api/users/swipe");
      setStack(list);
    } catch {
      /* ignore */
    } finally {
      if (showSpinner) setLoading(false);
    }
  }, []);

  useEffect(() => {
    lastPrefSigRef.current = prefSignature;
    void load(true);
  }, [load, prefSignature]);

  // Geçmiş Kararlarım veya Ayarlar'dan dönünce sessizce tazele
  useFocusEffect(
    useCallback(() => {
      if (lastPrefSigRef.current !== prefSignature) {
        lastPrefSigRef.current = prefSignature;
        void load(true);
      } else if (stackRef.current.length === 0) {
        void load(false);
      }
    }, [load, prefSignature])
  );

  // Sıradaki 2 kartın kapak fotoğraflarını + mevcut kartın 2. fotoğrafını arka planda ön-yükle
  useEffect(() => {
    const urlsToPrefetch: string[] = [];
    const currSecond = stack[0]?.photos?.[1];
    if (currSecond) {
      const opt = optimizeImageUrl(currSecond, "detail");
      if (opt) urlsToPrefetch.push(opt);
    }
    for (const nextUser of stack.slice(1, 3)) {
      const rawUrl = nextUser.photos?.[0] || nextUser.first_photo || nextUser.avatar_url;
      const opt = optimizeImageUrl(rawUrl, "detail");
      if (opt) urlsToPrefetch.push(opt);
    }
    for (const u of urlsToPrefetch) {
      Image.prefetch(u).catch(() => undefined);
    }
  }, [stack]);

  const current = stack[0];
  const nextCard = stack[1];

  // Zero-flash card handoff & smooth Free Undo page-turn-back animation
  useLayoutEffect(() => {
    cancelAnimation(translateX);
    cancelAnimation(translateY);

    if (undoIncomingDirRef.current !== 0) {
      const incomingFrom = undoIncomingDirRef.current;
      undoIncomingDirRef.current = 0;
      translateX.value = incomingFrom * screenWidthRef.current * 1.06;
      translateY.value = -8;
      translateX.value = withSpring(0, { damping: 18, stiffness: 195, mass: 0.72 });
      translateY.value = withSpring(0, { damping: 18, stiffness: 195, mass: 0.72 });
    } else {
      translateX.value = 0;
      translateY.value = 0;
    }

    isAnimating.value = false;
    isSwipingRef.current = false;
  }, [current?.id, translateX, translateY, isAnimating]);

  const recoverInterruptedSwipe = useCallback(() => {
    isSwipingRef.current = false;
    isAnimating.value = false;
    translateX.value = withSpring(0, { damping: 18, stiffness: 250, mass: 0.7 });
    translateY.value = withSpring(0, { damping: 18, stiffness: 250, mass: 0.7 });
  }, [isAnimating, translateX, translateY]);

  const showQuickFeedback = useCallback((type: "like" | "pass" | "spark") => {
    if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
    setFeedback({ type });
    feedbackTimerRef.current = setTimeout(() => setFeedback(null), 520);
  }, []);

  const finalizeSwipe = useCallback(
    (targetUser: ProfileDetailUser, type: "like" | "pass", note?: string) => {
      setLastSwiped(targetUser);
      setLastSwipeDir(type === "like" ? 1 : -1);
      setStack((prev) => prev.filter((u) => u.id !== targetUser.id));

      const payload: { to_user: string; type: "like" | "pass"; note?: string } = {
        to_user: targetUser.id,
        type,
      };
      if (note && note.trim().length > 0) {
        payload.note = note.trim().slice(0, MAX_SPARK_NOTE_LEN);
      }

      void apiPost<{ matched?: boolean; thread_id?: string | null }>("/api/likes", payload)
        .then((res) => {
          if (type === "like" && res?.matched) {
            if (hapticsEnabled) {
              Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
                () => undefined
              );
            }
            showToast(t("swipe.newMatch", { name: targetUser.name }), "success");
          } else if (payload.note) {
            showToast(
              isTr
                ? `✨ ${targetUser.name} için Kıvılcım Notu gönderildi!`
                : `✨ Spark Note sent to ${targetUser.name}!`,
              "success"
            );
          }
        })
        .catch(() => undefined);
    },
    [hapticsEnabled, isTr, showToast, t]
  );

  const performSwipe = useCallback(
    (type: "like" | "pass", note?: string) => {
      if (isSwipingRef.current) return;
      if (stackRef.current.length === 0) {
        isAnimating.value = false;
        return;
      }
      const targetUser = stackRef.current[0];
      if (!targetUser) {
        isAnimating.value = false;
        return;
      }

      isSwipingRef.current = true;
      isAnimating.value = true;

      const feedbackKind = note ? "spark" : type;
      triggerCommitHaptic(feedbackKind);
      showQuickFeedback(feedbackKind);

      const dir = type === "like" ? 1 : -1;
      const exitX = dir * (screenWidthRef.current * 1.28);

      translateY.value = withTiming(-16, {
        duration: 280,
        easing: Easing.out(Easing.cubic),
      });
      translateX.value = withTiming(
        exitX,
        {
          duration: 285,
          easing: Easing.inOut(Easing.cubic),
        },
        (finished) => {
          if (finished) {
            runOnJS(finalizeSwipe)(targetUser, type, note);
          } else {
            runOnJS(recoverInterruptedSwipe)();
          }
        }
      );
    },
    [
      isAnimating,
      triggerCommitHaptic,
      showQuickFeedback,
      translateY,
      translateX,
      finalizeSwipe,
      recoverInterruptedSwipe,
    ]
  );

  const handleFreeUndo = useCallback(() => {
    if (!lastSwiped || isSwipingRef.current) return;
    const restored = lastSwiped;
    setLastSwiped(null);
    undoIncomingDirRef.current = lastSwipeDir;
    if (hapticsEnabled) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
    }
    setStack((prev) => [restored, ...prev.filter((u) => u.id !== restored.id)]);
    showToast(`${restored.name} ↩️`, "info");
    void apiPatch(`/api/decisions/${restored.id}`, { type: "reset" }).catch(() => undefined);
  }, [lastSwiped, lastSwipeDir, hapticsEnabled, showToast]);

  // Spark Note smart suggestions for active profile
  const sparkSuggestions = useMemo(
    () => (current ? buildSparkNoteSuggestions(user, current, lang) : []),
    [user, current, lang]
  );

  const currentCompat = useMemo(
    () => (current ? computeVibeCompatibility(user, current) : null),
    [user, current]
  );

  const openSparkModal = useCallback(() => {
    if (!current || isSwipingRef.current) return;
    setSparkNote("");
    setSparkModalOpen(true);
  }, [current]);

  const handleSendSparkNote = useCallback(() => {
    const trimmed = sparkNote.trim();
    if (!trimmed || !current) return;
    setSparkModalOpen(false);
    setSparkNote("");
    // Allow modal dismiss frame cleanly before page-turn exit
    setTimeout(() => {
      performSwipe("like", trimmed);
    }, 80);
  }, [sparkNote, current, performSwipe]);

  // Gesture.Pan configured so vertical scrolling inside ProfileDetailView NEVER conflicts!
  const panGesture = useMemo(
    () =>
      Gesture.Pan()
        .enabled(!loading && Boolean(current) && !sparkModalOpen)
        .activeOffsetX([-18, 18])
        .failOffsetY([-16, 16])
        .onBegin(() => {
          crossedThreshold.value = 0;
        })
        .onUpdate((event) => {
          if (isAnimating.value) return;
          translateX.value = event.translationX;
          translateY.value = event.translationY * 0.16;

          if (event.translationX >= swipeThreshold && crossedThreshold.value !== 1) {
            crossedThreshold.value = 1;
            runOnJS(triggerThresholdHaptic)();
          } else if (event.translationX <= -swipeThreshold && crossedThreshold.value !== -1) {
            crossedThreshold.value = -1;
            runOnJS(triggerThresholdHaptic)();
          } else if (
            Math.abs(event.translationX) < swipeThreshold * 0.78 &&
            crossedThreshold.value !== 0
          ) {
            crossedThreshold.value = 0;
          }
        })
        .onEnd((event) => {
          if (isAnimating.value) return;

          if (
            event.translationX > swipeThreshold ||
            (event.translationX > 48 && event.velocityX > 620)
          ) {
            isAnimating.value = true;
            runOnJS(performSwipe)("like");
          } else if (
            event.translationX < -swipeThreshold ||
            (event.translationX < -48 && event.velocityX < -620)
          ) {
            isAnimating.value = true;
            runOnJS(performSwipe)("pass");
          } else {
            translateX.value = withSpring(0, { damping: 18, stiffness: 250, mass: 0.7 });
            translateY.value = withSpring(0, { damping: 18, stiffness: 250, mass: 0.7 });
          }
        })
        .onFinalize((_, success) => {
          if (!success && !isAnimating.value) {
            translateX.value = withSpring(0, { damping: 18, stiffness: 250, mass: 0.7 });
            translateY.value = withSpring(0, { damping: 18, stiffness: 250, mass: 0.7 });
          }
        }),
    [
      loading,
      current,
      sparkModalOpen,
      swipeThreshold,
      crossedThreshold,
      isAnimating,
      translateX,
      translateY,
      triggerThresholdHaptic,
      performSwipe,
    ]
  );

  // 3D Page-Turn ("Sayfa Çevirir Gibi") transform for Active Card
  const activeCardStyle = useAnimatedStyle(() => {
    const absX = Math.abs(translateX.value);
    const rotY = interpolate(
      translateX.value,
      [-screenWidth * 1.15, 0, screenWidth * 1.15],
      [-44, 0, 44],
      Extrapolation.CLAMP
    );
    const rotZ = interpolate(
      translateX.value,
      [-screenWidth, 0, screenWidth],
      [-7.5, 0, 7.5],
      Extrapolation.CLAMP
    );
    const liftY = interpolate(absX, [0, screenWidth * 0.75], [0, -14], Extrapolation.CLAMP);
    const scale = interpolate(absX, [0, screenWidth], [1, 0.935], Extrapolation.CLAMP);
    const opacity = interpolate(
      absX,
      [screenWidth * 0.8, screenWidth * 1.24],
      [1, 0.14],
      Extrapolation.CLAMP
    );

    return {
      opacity,
      transform: [
        { perspective: 1200 },
        { translateX: translateX.value * 0.88 },
        { translateY: translateY.value + liftY },
        { rotateY: `${rotY}deg` },
        { rotateZ: `${rotZ}deg` },
        { scale },
      ],
    };
  });

  // Dynamic glossy light sheen sweeping across the page as it turns
  const sheenBeamStyle = useAnimatedStyle(() => {
    const absX = Math.abs(translateX.value);
    const sweepX = interpolate(
      translateX.value,
      [-screenWidth, 0, screenWidth],
      [screenWidth * 0.48, 0, -screenWidth * 0.48],
      Extrapolation.CLAMP
    );
    const opacity = interpolate(
      absX,
      [10, swipeThreshold * 1.1, screenWidth],
      [0, 0.22, 0.34],
      Extrapolation.CLAMP
    );
    return {
      opacity,
      transform: [{ translateX: sweepX }, { skewX: "-14deg" }],
    };
  });

  // Page-curl directional tint & fold depth shadows
  const likeCurlTintStyle = useAnimatedStyle(() => ({
    opacity: interpolate(
      translateX.value,
      [16, swipeThreshold * 1.3],
      [0, 0.22],
      Extrapolation.CLAMP
    ),
  }));

  const passCurlTintStyle = useAnimatedStyle(() => ({
    opacity: interpolate(
      translateX.value,
      [-swipeThreshold * 1.3, -16],
      [0.24, 0],
      Extrapolation.CLAMP
    ),
  }));

  // Animated BEĞEN & GEÇ Stamp Badges with pop scale + tilt
  const likeStampStyle = useAnimatedStyle(() => {
    const opacity = interpolate(
      translateX.value,
      [18, swipeThreshold],
      [0, 1],
      Extrapolation.CLAMP
    );
    const scale = interpolate(
      translateX.value,
      [18, swipeThreshold, swipeThreshold * 1.4],
      [0.62, 1.06, 1.12],
      Extrapolation.CLAMP
    );
    return {
      opacity,
      transform: [{ rotate: "-15deg" }, { scale }],
    };
  });

  const passStampStyle = useAnimatedStyle(() => {
    const opacity = interpolate(
      translateX.value,
      [-swipeThreshold, -18],
      [1, 0],
      Extrapolation.CLAMP
    );
    const scale = interpolate(
      translateX.value,
      [-swipeThreshold * 1.4, -swipeThreshold, -18],
      [1.12, 1.06, 0.62],
      Extrapolation.CLAMP
    );
    return {
      opacity,
      transform: [{ rotate: "15deg" }, { scale }],
    };
  });

  // Peeking Next Card (stack[1]) scaling & surfacing smoothly underneath
  const nextCardStyle = useAnimatedStyle(() => {
    const progress = interpolate(
      Math.abs(translateX.value),
      [0, swipeThreshold * 1.85],
      [0, 1],
      Extrapolation.CLAMP
    );
    return {
      opacity: interpolate(progress, [0, 1], [0.55, 1.0], Extrapolation.CLAMP),
      transform: [
        { scale: interpolate(progress, [0, 1], [0.93, 1.0], Extrapolation.CLAMP) },
        { translateY: interpolate(progress, [0, 1], [14, 0], Extrapolation.CLAMP) },
      ],
    };
  });

  const nextCardScrimStyle = useAnimatedStyle(() => {
    const progress = interpolate(
      Math.abs(translateX.value),
      [0, swipeThreshold * 1.85],
      [0, 1],
      Extrapolation.CLAMP
    );
    return {
      opacity: interpolate(progress, [0, 1], [0.36, 0], Extrapolation.CLAMP),
    };
  });

  const sparkAuraStyle = useAnimatedStyle(() => ({
    opacity: 0.22 + 0.35 * sparkAura.value,
    transform: [{ scale: 0.98 + 0.16 * sparkAura.value }],
  }));

  const currentAvatarUri = useMemo(() => {
    if (!current) return null;
    const raw = current.photos?.[0] || current.first_photo || current.avatar_url;
    return optimizeImageUrl(raw, "avatar") || raw || null;
  }, [current]);

  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: "#09090b" }}>
      {/* Header */}
      <View className="flex-row items-center justify-between px-4 pt-2 pb-3">
        <View className="flex-row items-center gap-2">
          <Text className="text-2xl font-black tracking-tight text-white">
            {t("common.appName")}
          </Text>
          <View className="rounded-full bg-violet-500/20 px-2.5 py-0.5 border border-violet-500/40">
            <Text className="text-[10px] font-bold text-violet-300">{t("swipe.discover")}</Text>
          </View>
        </View>

        <View className="flex-row items-center gap-2">
          <SpringPressable
            onPress={() => router.push("/decisions" as any)}
            haptic="light"
            className="flex-row items-center gap-1.5 h-9 px-3 rounded-full border border-zinc-800 bg-zinc-900"
          >
            <History size={15} color="#c4b5fd" />
            <Text className="text-[11px] font-bold text-zinc-200">{t("decisions.title")}</Text>
          </SpringPressable>
          <SpringPressable
            onPress={() => router.push("/settings" as any)}
            haptic="light"
            className="h-9 w-9 items-center justify-center rounded-full border border-zinc-800 bg-zinc-900"
          >
            <SlidersHorizontal size={15} color="#a1a1aa" />
          </SpringPressable>
        </View>
      </View>

      {/* Main Card Deck */}
      <View className="flex-1 px-3 pb-24">
        {loading ? (
          <View className="flex-1 items-center justify-center">
            <AppLoader size="lg" />
          </View>
        ) : !current ? (
          <FadeSlideIn className="flex-1 items-center justify-center px-6" duration={320}>
            <View className="h-16 w-16 rounded-full bg-zinc-900 border border-zinc-800 items-center justify-center mb-4">
              <Sparkles size={28} color="#FF007F" />
            </View>
            <Text className="text-white text-lg font-black text-center">
              {t("swipe.emptyTitle")}
            </Text>
            <Text className="text-zinc-500 text-xs mt-2 text-center max-w-xs leading-5">
              {t("swipe.emptySub")}
            </Text>
            <View className="flex-row gap-3 mt-5">
              <SpringPressable
                onPress={() => void load(true)}
                haptic="light"
                className="rounded-2xl bg-[#FF007F] px-6 py-3"
              >
                <Text className="text-xs font-black text-white">{t("swipe.refresh")}</Text>
              </SpringPressable>
              <SpringPressable
                onPress={() => router.push("/decisions" as any)}
                haptic="light"
                className="rounded-2xl border border-zinc-800 bg-zinc-900 px-5 py-3"
              >
                <Text className="text-xs font-bold text-zinc-200">{t("decisions.title")}</Text>
              </SpringPressable>
            </View>
          </FadeSlideIn>
        ) : (
          <View style={{ flex: 1, position: "relative" }}>
            {/* PEEKING NEXT CARD (stack[1]) UNDERNEATH */}
            {nextCard ? (
              <Animated.View
                key={`next-${nextCard.id}`}
                pointerEvents="none"
                style={[
                  {
                    position: "absolute",
                    top: 0,
                    left: 0,
                    right: 0,
                    bottom: 0,
                    zIndex: 1,
                  },
                  nextCardStyle,
                ]}
              >
                <View className="flex-1 overflow-hidden rounded-3xl border border-zinc-800/70 bg-zinc-950">
                  <ProfileDetailView
                    user={nextCard}
                    scrollEnabled={false}
                    isPreview
                    contentPaddingBottom={110}
                  />
                  {/* Depth scrim that lifts as the top page turns away */}
                  <Animated.View
                    pointerEvents="none"
                    style={[
                      {
                        position: "absolute",
                        top: 0,
                        left: 0,
                        right: 0,
                        bottom: 0,
                        backgroundColor: "#09090b",
                        zIndex: 30,
                      },
                      nextCardScrimStyle,
                    ]}
                  />
                </View>
              </Animated.View>
            ) : null}

            {/* ACTIVE 3D PAGE-TURN CARD (stack[0]) */}
            <GestureDetector gesture={panGesture}>
              <Animated.View
                key={`active-${current.id}`}
                style={[
                  {
                    flex: 1,
                    zIndex: 10,
                  },
                  activeCardStyle,
                ]}
              >
                <View className="flex-1 overflow-hidden rounded-3xl border border-zinc-800/90 bg-zinc-950">
                  <ProfileDetailView
                    user={current}
                    onBlockSuccess={() =>
                      setStack((prev) => prev.filter((u) => u.id !== current.id))
                    }
                    onReportSuccess={() =>
                      setStack((prev) => prev.filter((u) => u.id !== current.id))
                    }
                  />

                  {/* Dynamic Glossy Page-Curl Specular Sheen Beam */}
                  <Animated.View
                    pointerEvents="none"
                    style={[
                      {
                        position: "absolute",
                        top: -40,
                        bottom: -40,
                        left: "26%",
                        width: "46%",
                        backgroundColor: "rgba(255, 255, 255, 0.28)",
                        borderLeftWidth: 16,
                        borderRightWidth: 24,
                        borderLeftColor: "rgba(255, 255, 255, 0.08)",
                        borderRightColor: "rgba(167, 139, 250, 0.10)",
                        zIndex: 60,
                      },
                      sheenBeamStyle,
                    ]}
                  />

                  {/* Directional Page-Curl Edge Shadows & Color Glow */}
                  <Animated.View
                    pointerEvents="none"
                    style={[
                      {
                        position: "absolute",
                        top: 0,
                        left: 0,
                        right: 0,
                        bottom: 0,
                        borderRadius: 24,
                        borderWidth: 2,
                        borderColor: "rgba(52, 211, 153, 0.75)",
                        backgroundColor: "rgba(16, 185, 129, 0.14)",
                        zIndex: 62,
                      },
                      likeCurlTintStyle,
                    ]}
                  />
                  <Animated.View
                    pointerEvents="none"
                    style={[
                      {
                        position: "absolute",
                        top: 0,
                        left: 0,
                        right: 0,
                        bottom: 0,
                        borderRadius: 24,
                        borderWidth: 2,
                        borderColor: "rgba(244, 63, 94, 0.75)",
                        backgroundColor: "rgba(244, 63, 94, 0.14)",
                        zIndex: 62,
                      },
                      passCurlTintStyle,
                    ]}
                  />

                  {/* Animated BEĞEN Stamp Badge */}
                  <Animated.View
                    pointerEvents="none"
                    style={[
                      {
                        position: "absolute",
                        top: 34,
                        left: 22,
                        zIndex: 90,
                      },
                      likeStampStyle,
                    ]}
                  >
                    <View
                      style={{
                        borderRadius: 16,
                        borderWidth: 3.5,
                        borderColor: "#34d399",
                        backgroundColor: "rgba(9, 9, 11, 0.78)",
                        paddingHorizontal: 18,
                        paddingVertical: 8,
                        shadowColor: "#FF007F",
                        shadowOffset: { width: 0, height: 0 },
                        shadowOpacity: 0.75,
                        shadowRadius: 14,
                      }}
                    >
                      <Text className="text-3xl font-black text-emerald-400 tracking-wider">
                        {t("swipe.like")}
                      </Text>
                    </View>
                  </Animated.View>

                  {/* Animated GEÇ / PAS Stamp Badge */}
                  <Animated.View
                    pointerEvents="none"
                    style={[
                      {
                        position: "absolute",
                        top: 34,
                        right: 22,
                        zIndex: 90,
                      },
                      passStampStyle,
                    ]}
                  >
                    <View
                      style={{
                        borderRadius: 16,
                        borderWidth: 3.5,
                        borderColor: "#f43f5e",
                        backgroundColor: "rgba(9, 9, 11, 0.78)",
                        paddingHorizontal: 18,
                        paddingVertical: 8,
                        shadowColor: "#f43f5e",
                        shadowOffset: { width: 0, height: 0 },
                        shadowOpacity: 0.7,
                        shadowRadius: 12,
                      }}
                    >
                      <Text className="text-3xl font-black text-rose-500 tracking-wider">
                        {t("swipe.pass")}
                      </Text>
                    </View>
                  </Animated.View>
                </View>
              </Animated.View>
            </GestureDetector>
          </View>
        )}
      </View>

      {/* Bottom Action Dock: Pass, Free Undo, ✨ Kıvılcım Notu (Spark Note), Like */}
      {current ? (
        <View
          style={{
            position: "absolute",
            bottom: 18,
            left: 0,
            right: 0,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            gap: 16,
            paddingHorizontal: 20,
            zIndex: 40,
          }}
          pointerEvents="box-none"
        >
          {/* PASS */}
          <SpringPressable
            onPress={() => performSwipe("pass")}
            scaleTo={0.88}
            accessibilityLabel={t("swipe.pass")}
            style={{
              width: 58,
              height: 58,
              borderRadius: 999,
              borderWidth: 2,
              borderColor: "rgba(244, 63, 94, 0.65)",
              backgroundColor: "rgba(24, 24, 27, 0.95)",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <X size={27} color="#f43f5e" strokeWidth={2.6} />
          </SpringPressable>

          {/* FREE UNDO */}
          <SpringPressable
            onPress={handleFreeUndo}
            disabled={!lastSwiped}
            scaleTo={0.88}
            accessibilityLabel={isTr ? "Geri Al" : "Undo"}
            style={{
              width: 46,
              height: 46,
              borderRadius: 999,
              borderWidth: 1.5,
              borderColor: lastSwiped ? "rgba(251, 191, 36, 0.75)" : "#27272a",
              backgroundColor: lastSwiped
                ? "rgba(69, 26, 3, 0.65)"
                : "rgba(24, 24, 27, 0.75)",
              opacity: lastSwiped ? 1 : 0.45,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <RotateCcw size={19} color={lastSwiped ? "#fcd34d" : "#71717a"} strokeWidth={2.4} />
          </SpringPressable>

          {/* ✨ KIVILCIM NOTU (SPARK NOTE) */}
          <View style={{ position: "relative", alignItems: "center", justifyContent: "center" }}>
            <Animated.View
              pointerEvents="none"
              style={[
                {
                  position: "absolute",
                  width: 58,
                  height: 58,
                  borderRadius: 999,
                  backgroundColor: "rgba(167, 139, 250, 0.25)",
                  borderWidth: 1,
                  borderColor: "rgba(255, 0, 127, 0.5)",
                },
                sparkAuraStyle,
              ]}
            />
            <SpringPressable
              onPress={openSparkModal}
              haptic="light"
              scaleTo={0.88}
              accessibilityLabel={isTr ? "Kıvılcım Notu" : "Spark Note"}
              style={{
                width: 50,
                height: 50,
                borderRadius: 999,
                borderWidth: 2,
                borderColor: "#a78bfa",
                backgroundColor: "#2e1065",
                alignItems: "center",
                justifyContent: "center",
                shadowColor: "#a78bfa",
                shadowOffset: { width: 0, height: 0 },
                shadowOpacity: 0.65,
                shadowRadius: 10,
              }}
            >
              <Sparkles size={22} color="#f5d0fe" />
            </SpringPressable>
          </View>

          {/* LIKE */}
          <SpringPressable
            onPress={() => performSwipe("like")}
            scaleTo={0.88}
            accessibilityLabel={t("swipe.like")}
            style={{
              width: 58,
              height: 58,
              borderRadius: 999,
              backgroundColor: "#FF007F",
              borderWidth: 2,
              borderColor: "rgba(255, 255, 255, 0.35)",
              alignItems: "center",
              justifyContent: "center",
              shadowColor: "#FF007F",
              shadowOffset: { width: 0, height: 4 },
              shadowOpacity: 0.5,
              shadowRadius: 12,
            }}
          >
            <Heart size={27} color="#ffffff" fill="#ffffff" />
          </SpringPressable>
        </View>
      ) : null}

      {/* Quick Visual Feedback Overlay */}
      {feedback ? (
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            zIndex: 55,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: "rgba(0, 0, 0, 0.28)",
          }}
        >
          <FadeSlideIn duration={180} distance={8}>
            {feedback.type === "spark" ? (
              <View className="items-center justify-center rounded-3xl px-7 py-6 border-2 border-violet-400 bg-zinc-950/95">
                <Sparkles size={54} color="#f0abfc" />
                <Text className="text-lg font-black text-white mt-2 tracking-wider">
                  {isTr ? "KIVILCIM GÖNDERİLDİ!" : "SPARK SENT!"}
                </Text>
              </View>
            ) : feedback.type === "like" ? (
              <View className="items-center justify-center rounded-3xl p-7 border-2 border-[#FF007F] bg-zinc-950/95">
                <Heart size={56} color="#FF007F" fill="#FF007F" />
                <Text className="text-xl font-black text-white mt-2 tracking-widest">
                  {t("swipe.liked")}
                </Text>
              </View>
            ) : (
              <View className="items-center justify-center rounded-3xl p-7 border-2 border-rose-500 bg-zinc-950/95">
                <X size={56} color="#f43f5e" strokeWidth={3} />
                <Text className="text-xl font-black text-white mt-2 tracking-widest">
                  {t("swipe.passed")}
                </Text>
              </View>
            )}
          </FadeSlideIn>
        </View>
      ) : null}

      {/* ✨ KIVILCIM NOTU (SPARK NOTE) MODAL */}
      <Modal
        visible={sparkModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setSparkModalOpen(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={{ flex: 1 }}
        >
          <Pressable
            onPress={() => setSparkModalOpen(false)}
            style={{
              flex: 1,
              backgroundColor: "rgba(0, 0, 0, 0.78)",
              justifyContent: "flex-end",
              padding: 14,
              paddingBottom: 24,
            }}
          >
            <Pressable
              onPress={(e) => e.stopPropagation()}
              style={{
                width: "100%",
                maxWidth: 460,
                maxHeight: "88%",
                alignSelf: "center",
                borderRadius: 28,
                borderWidth: 1,
                borderColor: "rgba(167, 139, 250, 0.45)",
                backgroundColor: "#111118",
                overflow: "hidden",
              }}
            >
              <ScrollView
                bounces={false}
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={{ padding: 20 }}
              >
              <FadeSlideIn duration={240} distance={14}>
                {/* Modal Top Header */}
                <View className="flex-row items-center justify-between mb-3.5">
                  <View className="flex-row items-center gap-2.5 flex-1 pr-2">
                    {currentAvatarUri ? (
                      <Image
                        source={{ uri: currentAvatarUri }}
                        style={{
                          width: 44,
                          height: 44,
                          borderRadius: 999,
                          borderWidth: 2,
                          borderColor: "#FF007F",
                        }}
                      />
                    ) : null}
                    <View className="flex-1">
                      <View className="flex-row items-center gap-1.5">
                        <Sparkles size={14} color="#f0abfc" />
                        <Text className="text-base font-black text-white">
                          {isTr ? "Kıvılcım Notu" : "Spark Note"}
                        </Text>
                      </View>
                      {current ? (
                        <Text className="text-xs text-zinc-400 mt-0.5" numberOfLines={1}>
                          {current.name}
                          {current.age ? `, ${current.age}` : ""}
                          {currentCompat ? ` · %${currentCompat.score} Vibe` : ""}
                        </Text>
                      ) : null}
                    </View>
                  </View>

                  <Pressable
                    onPress={() => setSparkModalOpen(false)}
                    className="h-8 w-8 items-center justify-center rounded-full bg-zinc-900 border border-zinc-800"
                  >
                    <X size={16} color="#a1a1aa" />
                  </Pressable>
                </View>

                <Text className="text-xs text-zinc-300 leading-5 mb-3">
                  {isTr
                    ? "Beğenini sıradan bırakma — 1 satırlık içten bir notla öne çık!"
                    : "Stand out from the crowd — attach a 1-line personal compliment to your like!"}
                </Text>

                {/* 3 Smart Auto-Generated Compliment Chips */}
                <View className="gap-2 mb-3.5">
                  <Text className="text-[10px] font-black uppercase tracking-wider text-violet-300">
                    ✨ {isTr ? "Akıllı Öneriler" : "Smart Suggestions"}
                  </Text>
                  {sparkSuggestions.map((chip, idx) => {
                    const selected = sparkNote === chip;
                    return (
                      <SpringPressable
                        key={`chip-${idx}`}
                        scaleTo={0.97}
                        haptic="light"
                        onPress={() => setSparkNote(chip.slice(0, MAX_SPARK_NOTE_LEN))}
                        style={{
                          borderRadius: 14,
                          borderWidth: 1,
                          borderColor: selected
                            ? "#FF007F"
                            : "rgba(167, 139, 250, 0.28)",
                          backgroundColor: selected
                            ? "rgba(255, 0, 127, 0.16)"
                            : "rgba(39, 39, 42, 0.65)",
                          paddingHorizontal: 12,
                          paddingVertical: 9,
                        }}
                      >
                        <Text
                          style={{
                            fontSize: 12,
                            fontWeight: selected ? "800" : "600",
                            color: selected ? "#fbcfe8" : "#e4e4e7",
                            lineHeight: 17,
                          }}
                        >
                          {chip}
                        </Text>
                      </SpringPressable>
                    );
                  })}
                </View>

                {/* Custom Input (up to 160 chars) */}
                <View
                  style={{
                    borderRadius: 16,
                    borderWidth: 1.5,
                    borderColor:
                      sparkNote.trim().length > 0
                        ? "rgba(255, 0, 127, 0.65)"
                        : "rgba(63, 63, 70, 0.9)",
                    backgroundColor: "#09090b",
                    paddingHorizontal: 14,
                    paddingVertical: 10,
                    marginBottom: 14,
                  }}
                >
                  <TextInput
                    value={sparkNote}
                    onChangeText={(txt) => setSparkNote(txt.slice(0, MAX_SPARK_NOTE_LEN))}
                    placeholder={
                      isTr
                        ? "Kendi kıvılcım notunu yaz (maks. 160 karakter)..."
                        : "Write your own compliment (max 160 chars)..."
                    }
                    placeholderTextColor="#71717a"
                    multiline
                    maxLength={MAX_SPARK_NOTE_LEN}
                    style={{
                      color: "#ffffff",
                      fontSize: 13,
                      minHeight: 54,
                      maxHeight: 96,
                      textAlignVertical: "top",
                    }}
                  />
                  <Text
                    style={{
                      fontSize: 10,
                      fontWeight: "700",
                      color:
                        sparkNote.length >= MAX_SPARK_NOTE_LEN - 15 ? "#f43f5e" : "#71717a",
                      textAlign: "right",
                      marginTop: 4,
                    }}
                  >
                    {sparkNote.length} / {MAX_SPARK_NOTE_LEN}
                  </Text>
                </View>

                {/* Submit / Cancel Buttons */}
                <View className="flex-row gap-3">
                  <SpringPressable
                    onPress={() => setSparkModalOpen(false)}
                    className="h-12 px-4 items-center justify-center rounded-2xl border border-zinc-800 bg-zinc-900"
                  >
                    <Text className="text-xs font-bold text-zinc-400">{t("common.cancel")}</Text>
                  </SpringPressable>

                  <SpringPressable
                    onPress={handleSendSparkNote}
                    disabled={sparkNote.trim().length === 0}
                    haptic="medium"
                    className="flex-1 h-12 flex-row items-center justify-center gap-2 rounded-2xl"
                    style={{
                      backgroundColor:
                        sparkNote.trim().length > 0 ? "#FF007F" : "rgba(255, 0, 127, 0.25)",
                      opacity: sparkNote.trim().length > 0 ? 1 : 0.6,
                    }}
                  >
                    <Send size={15} color="#ffffff" />
                    <Text className="text-xs font-black text-white">
                      {isTr ? "✨ Notla Beğen" : "✨ Like with Note"}
                    </Text>
                  </SpringPressable>
                </View>
              </FadeSlideIn>
              </ScrollView>
            </Pressable>
          </Pressable>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}
