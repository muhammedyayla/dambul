import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  View,
  Text,
  Pressable,
  Animated,
  PanResponder,
  Dimensions,
  Image,
  Platform,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter, useFocusEffect } from "expo-router";
import { Heart, X, Sparkles, History, SlidersHorizontal, RotateCcw } from "lucide-react-native";
import { apiGet, apiPatch, apiPost } from "../../src/api";
import { useUser } from "../../src/context/UserContext";
import { useI18n } from "../../src/i18n";
import { optimizeImageUrl } from "../../src/lib/imageUrl";
import { ProfileDetailView, ProfileDetailUser } from "../../src/components/ProfileDetailView";
import { AppLoader } from "../../src/components/AppLoader";

const { width: SCREEN_WIDTH } = Dimensions.get("window");
const SWIPE_THRESHOLD = 110;
const USE_NATIVE_DRIVER = Platform.OS !== "web";

export default function SwipeScreen() {
  const router = useRouter();
  const { user, showToast } = useUser();
  const { t } = useI18n();
  const [stack, setStack] = useState<ProfileDetailUser[]>([]);
  const [lastSwiped, setLastSwiped] = useState<ProfileDetailUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<"like" | "pass" | null>(null);

  const stackRef = useRef<ProfileDetailUser[]>([]);
  stackRef.current = stack;

  const pan = useRef(new Animated.ValueXY()).current;
  const isSwiping = useRef(false);

  const prefSignature = `${user?.pref_gender ?? ""}|${user?.pref_age_min ?? ""}|${user?.pref_age_max ?? ""}|${user?.pref_distance_km ?? ""}|${user?.pref_height_min ?? ""}|${user?.pref_height_max ?? ""}`;
  const lastPrefSigRef = useRef<string>("");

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

  const handleSwipe = (type: "pass" | "like") => {
    if (isSwiping.current || stackRef.current.length === 0) return;
    const targetUser = stackRef.current[0];
    if (!targetUser) return;

    isSwiping.current = true;
    setFeedback(type);
    setTimeout(() => setFeedback(null), 500);

    const toX = type === "like" ? SCREEN_WIDTH + 180 : -SCREEN_WIDTH - 180;

    Animated.timing(pan, {
      toValue: { x: toX, y: 0 },
      duration: 180,
      useNativeDriver: USE_NATIVE_DRIVER,
    }).start(() => {
      setLastSwiped(targetUser);
      setStack((prev) => prev.slice(1));
      pan.setValue({ x: 0, y: 0 });
      isSwiping.current = false;

      void apiPost<{ matched?: boolean; thread_id?: string | null }>("/api/likes", {
        to_user: targetUser.id,
        type,
      })
        .then((res) => {
          if (type === "like" && res?.matched) {
            showToast(t("swipe.newMatch", { name: targetUser.name }), "success");
          }
        })
        .catch(() => undefined);
    });
  };

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: (_, gestureState) => {
        const handleFreeUndo = () => {
    if (!lastSwiped || isSwiping.current) return;
    const restored = lastSwiped;
    setLastSwiped(null);
    setStack((prev) => [restored, ...prev.filter((u) => u.id !== restored.id)]);
    showToast(`${restored.name} ↩️`, "info");
    void apiPatch(`/api/decisions/${restored.id}`, { type: "reset" }).catch(() => undefined);
  };

  return (
          Math.abs(gestureState.dx) > Math.abs(gestureState.dy) &&
          Math.abs(gestureState.dx) > 14 &&
          !isSwiping.current
        );
      },
      onPanResponderMove: Animated.event([null, { dx: pan.x, dy: pan.y }], {
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
      onPanResponderRelease: (_, gestureState) => {
        if (gestureState.dx > SWIPE_THRESHOLD) {
          handleSwipe("like");
        } else if (gestureState.dx < -SWIPE_THRESHOLD) {
          handleSwipe("pass");
        } else {
          Animated.spring(pan, {
            toValue: { x: 0, y: 0 },
            friction: 6,
            useNativeDriver: USE_NATIVE_DRIVER,
          }).start();
        }
      },
    })
  ).current;

  const rotate = pan.x.interpolate({
    inputRange: [-SCREEN_WIDTH / 2, 0, SCREEN_WIDTH / 2],
    outputRange: ["-9deg", "0deg", "9deg"],
    extrapolate: "clamp",
  });

  const likeOpacity = pan.x.interpolate({
    inputRange: [20, SWIPE_THRESHOLD],
    outputRange: [0, 1],
    extrapolate: "clamp",
  });

  const passOpacity = pan.x.interpolate({
    inputRange: [-SWIPE_THRESHOLD, -20],
    outputRange: [1, 0],
    extrapolate: "clamp",
  });

  const handleFreeUndo = () => {
    if (!lastSwiped || isSwiping.current) return;
    const restored = lastSwiped;
    setLastSwiped(null);
    setStack((prev) => [restored, ...prev.filter((u) => u.id !== restored.id)]);
    showToast(`${restored.name} ↩️`, "info");
    void apiPatch(`/api/decisions/${restored.id}`, { type: "reset" }).catch(() => undefined);
  };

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
          <Pressable
            onPress={() => router.push("/decisions" as any)}
            className="flex-row items-center gap-1.5 h-9 px-3 rounded-full border border-zinc-800 bg-zinc-900 active:bg-zinc-800"
          >
            <History size={15} color="#c4b5fd" />
            <Text className="text-[11px] font-bold text-zinc-200">{t("decisions.title")}</Text>
          </Pressable>
          <Pressable
            onPress={() => router.push("/settings" as any)}
            className="h-9 w-9 items-center justify-center rounded-full border border-zinc-800 bg-zinc-900 active:bg-zinc-800"
          >
            <SlidersHorizontal size={15} color="#a1a1aa" />
          </Pressable>
        </View>
      </View>

      {/* Main Content */}
      <View className="flex-1 px-3 pb-24">
        {loading ? (
          <View className="flex-1 items-center justify-center">
            <AppLoader size="lg" />
          </View>
        ) : !current ? (
          <View key="state-empty" className="flex-1 items-center justify-center px-6">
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
              <Pressable
                onPress={() => void load(true)}
                className="rounded-2xl bg-[#FF007F] px-6 py-3 active:opacity-90"
              >
                <Text className="text-xs font-black text-white">{t("swipe.refresh")}</Text>
              </Pressable>
              <Pressable
                onPress={() => router.push("/decisions" as any)}
                className="rounded-2xl border border-zinc-800 bg-zinc-900 px-5 py-3 active:bg-zinc-800"
              >
                <Text className="text-xs font-bold text-zinc-200">{t("decisions.title")}</Text>
              </Pressable>
            </View>
          </View>
        ) : (
          <Animated.View
            {...panResponder.panHandlers}
            style={{
              flex: 1,
              transform: [{ translateX: pan.x }, { translateY: pan.y }, { rotate }],
            }}
          >
            <View className="flex-1 overflow-hidden rounded-3xl border border-zinc-800/80 bg-zinc-950">
              <Animated.View
                pointerEvents="none"
                style={{
                  opacity: likeOpacity,
                  position: "absolute",
                  top: 32,
                  left: 26,
                  zIndex: 100,
                  transform: [{ rotate: "-16deg" }],
                }}
              >
                <View className="rounded-2xl border-4 border-emerald-400 bg-black/65 px-5 py-2">
                  <Text className="text-3xl font-black text-emerald-400 tracking-wider">
                    {t("swipe.like")}
                  </Text>
                </View>
              </Animated.View>

              <Animated.View
                pointerEvents="none"
                style={{
                  opacity: passOpacity,
                  position: "absolute",
                  top: 32,
                  right: 26,
                  zIndex: 100,
                  transform: [{ rotate: "16deg" }],
                }}
              >
                <View className="rounded-2xl border-4 border-rose-500 bg-black/65 px-5 py-2">
                  <Text className="text-3xl font-black text-rose-500 tracking-wider">
                    {t("swipe.pass")}
                  </Text>
                </View>
              </Animated.View>

              <ProfileDetailView
                user={current}
                onBlockSuccess={() => setStack((prev) => prev.filter((u) => u.id !== current.id))}
                onReportSuccess={() => setStack((prev) => prev.filter((u) => u.id !== current.id))}
              />
            </View>
          </Animated.View>
        )}
      </View>

      {current ? (
        <View className="absolute bottom-5 left-0 right-0 flex-row items-center justify-center gap-6 px-6">
          <Pressable
            onPress={() => handleSwipe("pass")}
            style={{ width: 60, height: 60 }}
            className="items-center justify-center rounded-full border-2 border-rose-500/60 bg-zinc-900/95 active:scale-90"
          >
            <X size={28} color="#f43f5e" strokeWidth={2.5} />
          </Pressable>

          {/* Ücretsiz Geri Al (Free Undo — rakiplerde paralı, Dambull'da herkes için ücretsiz!) */}
          <Pressable
            onPress={handleFreeUndo}
            disabled={!lastSwiped}
            className={`h-12 w-12 items-center justify-center rounded-full border active:scale-90 ${
              lastSwiped
                ? "border-amber-400/70 bg-amber-950/50"
                : "border-zinc-800 bg-zinc-900/70 opacity-45"
            }`}
          >
            <RotateCcw size={20} color={lastSwiped ? "#fcd34d" : "#71717a"} strokeWidth={2.4} />
          </Pressable>

          <Pressable
            onPress={() => handleSwipe("like")}
            className="items-center justify-center rounded-full active:scale-90"
            style={{
              width: 60,
              height: 60,
              backgroundColor: "#FF007F",
              borderWidth: 2,
              borderColor: "rgba(255, 255, 255, 0.35)",
            }}
          >
            <Heart size={28} color="#ffffff" fill="#ffffff" />
          </Pressable>
        </View>
      ) : null}

      {feedback && (
        <View
          pointerEvents="none"
          className="absolute inset-0 z-50 items-center justify-center bg-black/35"
        >
          {feedback === "like" ? (
            <View className="items-center justify-center rounded-3xl p-7 border-2 border-[#FF007F] bg-zinc-950/95">
              <Heart size={60} color="#FF007F" fill="#FF007F" />
              <Text className="text-xl font-black text-white mt-2 tracking-widest">
                {t("swipe.liked")}
              </Text>
            </View>
          ) : (
            <View className="items-center justify-center rounded-3xl p-7 border-2 border-rose-500 bg-zinc-950/95">
              <X size={60} color="#f43f5e" strokeWidth={3} />
              <Text className="text-xl font-black text-white mt-2 tracking-widest">
                {t("swipe.passed")}
              </Text>
            </View>
          )}
        </View>
      )}
    </SafeAreaView>
  );
}
