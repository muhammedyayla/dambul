import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  View,
  Text,
  Pressable,
  Image,
  ActivityIndicator,
  PanResponder,
  ScrollView,
  Animated,
  useWindowDimensions,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import Svg, {
  Defs,
  LinearGradient,
  Stop,
  Mask,
  Rect,
  Path,
  Circle,
  Text as SvgText,
} from "react-native-svg";
import {
  ChevronLeft,
  Ticket,
  Sparkles,
  MessageCircle,
  BadgeCheck,
  MapPin,
  Music2,
  Flame,
  X,
  User as UserIcon,
} from "lucide-react-native";
import { apiGet, apiPost } from "../src/api";
import { useUser } from "../src/context/UserContext";
import { useI18n } from "../src/i18n";
import { optimizeImageUrl } from "../src/lib/imageUrl";
import { computeVibeCompatibility } from "../src/lib/vibeCompatibility";

type ScratchTarget = {
  id: string;
  name: string;
  age: number | null;
  city: string | null;
  bio: string | null;
  is_verified: boolean;
  avatar_url: string | null;
  live_vibe: string | null;
  looking_for: string | null;
  favorite_song: string | null;
  spotify_username: string | null;
  lifestyle_tags: string[];
  personality_humor: number;
  personality_energy: number;
  personality_lifestyle: number;
  personality_first_step: number;
  personality_love_language: number;
  personality_weekend: number;
};

type ScratchPayload = {
  available: boolean;
  streak: number;
  scratch: {
    id: string;
    scratch_date: string;
    revealed: boolean;
    matched_action: "chat" | "skip" | null;
    thread_id: string | null;
    hint: {
      city: string;
      live_vibe: string;
      favorite_song: string | null;
    };
    target: ScratchTarget | null;
  } | null;
};

type SparkParticle = {
  id: number;
  x: number;
  y: number;
  size: number;
  color: string;
};

const GRID_N = 14;
const BRUSH_RADIUS = 28;
const REVEAL_THRESHOLD = 0.45;

export default function DailyScratchScreen() {
  const router = useRouter();
  const { width: screenWidth } = useWindowDimensions();
  const { user, showToast } = useUser();
  const { lang } = useI18n();
  const isTr = lang === "tr";

  const cardWidth = Math.min(370, Math.max(270, screenWidth - 32));
  const cardHeight = Math.round(cardWidth * 1.12);

  const [data, setData] = useState<ScratchPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [revealing, setRevealing] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [isScratching, setIsScratching] = useState(false);
  const [progressPct, setProgressPct] = useState(0);

  // SVG stroke paths drawn by finger dragging
  const [paths, setPaths] = useState<string[]>([]);
  const [coinPos, setCoinPos] = useState<{ x: number; y: number } | null>(null);
  const [sparks, setSparks] = useState<SparkParticle[]>([]);

  const foilOpacity = useRef(new Animated.Value(1)).current;
  const revealScale = useRef(new Animated.Value(0.94)).current;
  const cardRef = useRef<any>(null);
  const cardRectRef = useRef({ x: 0, y: 0, w: cardWidth, h: cardHeight });
  const coverageRef = useRef<Set<number>>(new Set());
  const currentPathRef = useRef<string>("");
  const lastPtRef = useRef<{ x: number; y: number } | null>(null);
  const sparkIdRef = useRef(0);
  const revealedTriggeredRef = useRef(false);

  useEffect(() => {
    cardRectRef.current.w = cardWidth;
    cardRectRef.current.h = cardHeight;
  }, [cardWidth, cardHeight]);

  const loadToday = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiGet<ScratchPayload>("/api/scratch/today");
      setData(res);
      if (res.scratch?.revealed) {
        revealedTriggeredRef.current = true;
        revealScale.setValue(1);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Error", "error");
    } finally {
      setLoading(false);
    }
  }, [showToast, revealScale]);

  useEffect(() => {
    void loadToday();
  }, [loadToday]);

  const triggerReveal = useCallback(async () => {
    if (revealedTriggeredRef.current || revealing) return;
    revealedTriggeredRef.current = true;
    setRevealing(true);
    setProgressPct(100);
    setCoinPos(null);
    setIsScratching(false);

    // Smooth foil dissolve animation
    Animated.timing(foilOpacity, {
      toValue: 0,
      duration: 380,
      useNativeDriver: true,
    }).start();

    try {
      const res = await apiPost<{ ok: boolean; target: ScratchTarget | null }>(
        "/api/scratch/reveal",
        {}
      );
      setData((prev) =>
        prev && prev.scratch
          ? {
              ...prev,
              streak: (prev.streak || 0) + 1,
              scratch: {
                ...prev.scratch,
                revealed: true,
                target: res.target,
              },
            }
          : prev
      );
      revealScale.setValue(0.92);
      Animated.spring(revealScale, {
        toValue: 1,
        tension: 120,
        friction: 14,
        useNativeDriver: true,
      }).start();
      showToast(isTr ? "🎉 Günlük Kazı Kazan Açıldı!" : "🎉 Mystery Match Revealed!", "success");
    } catch (err) {
      revealedTriggeredRef.current = false;
      foilOpacity.setValue(1);
      showToast(err instanceof Error ? err.message : "Error", "error");
    } finally {
      setRevealing(false);
    }
  }, [revealing, foilOpacity, revealScale, showToast, isTr]);

  const triggerRevealRef = useRef(triggerReveal);
  triggerRevealRef.current = triggerReveal;

  const markCoverageAt = useCallback((lx: number, ly: number) => {
    const { w, h } = cardRectRef.current;
    if (w <= 0 || h <= 0) return;

    const rCellsX = Math.max(1, Math.ceil((BRUSH_RADIUS / w) * GRID_N));
    const rCellsY = Math.max(1, Math.ceil((BRUSH_RADIUS / h) * GRID_N));
    const cx = Math.floor((lx / w) * GRID_N);
    const cy = Math.floor((ly / h) * GRID_N);

    let changed = false;
    for (let dy = -rCellsY; dy <= rCellsY; dy++) {
      for (let dx = -rCellsX; dx <= rCellsX; dx++) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (nx >= 0 && nx < GRID_N && ny >= 0 && ny < GRID_N) {
          const idx = ny * GRID_N + nx;
          if (!coverageRef.current.has(idx)) {
            coverageRef.current.add(idx);
            changed = true;
          }
        }
      }
    }

    if (changed) {
      const ratio = coverageRef.current.size / (GRID_N * GRID_N);
      const pct = Math.min(100, Math.round((ratio / REVEAL_THRESHOLD) * 100));
      setProgressPct(pct);
      if (ratio >= REVEAL_THRESHOLD && !revealedTriggeredRef.current) {
        void triggerRevealRef.current();
      }
    }
  }, []);

  const spawnSparks = useCallback((x: number, y: number) => {
    const colors = ["#fde68a", "#fbbf24", "#ffffff", "#f472b6"];
    const batch: SparkParticle[] = Array.from({ length: 3 }, () => ({
      id: ++sparkIdRef.current,
      x: x + (Math.random() - 0.5) * 34,
      y: y + (Math.random() - 0.5) * 34,
      size: 3 + Math.random() * 4.5,
      color: colors[Math.floor(Math.random() * colors.length)],
    }));
    setSparks((prev) => [...prev.slice(-14), ...batch]);
  }, []);

  const addStrokePoint = useCallback(
    (lx: number, ly: number, isStart: boolean) => {
      if (revealedTriggeredRef.current) return;
      const { w, h } = cardRectRef.current;
      const x = Math.max(0, Math.min(w, lx));
      const y = Math.max(0, Math.min(h, ly));

      setCoinPos({ x, y });
      markCoverageAt(x, y);

      if (isStart) {
        const startCmd = `M ${x.toFixed(1)} ${y.toFixed(1)} L ${(x + 0.5).toFixed(1)} ${(y + 0.5).toFixed(1)}`;
        currentPathRef.current = startCmd;
        lastPtRef.current = { x, y };
        setPaths((prev) => [...prev, startCmd]);
        spawnSparks(x, y);
        return;
      }

      const prevPt = lastPtRef.current;
      if (prevPt) {
        const dist = Math.hypot(x - prevPt.x, y - prevPt.y);
        if (dist < 4) return;
        // Interpolate intermediate coverage points for fast swipes
        if (dist > 18) {
          const steps = Math.ceil(dist / 14);
          for (let i = 1; i < steps; i++) {
            const t = i / steps;
            markCoverageAt(prevPt.x + (x - prevPt.x) * t, prevPt.y + (y - prevPt.y) * t);
          }
        }
        if (dist > 12) spawnSparks(x, y);
      }

      lastPtRef.current = { x, y };
      currentPathRef.current += ` L ${x.toFixed(1)} ${y.toFixed(1)}`;
      const updated = currentPathRef.current;
      setPaths((prev) => {
        if (prev.length === 0) return [updated];
        const copy = prev.slice(0, -1);
        copy.push(updated);
        return copy;
      });
    },
    [markCoverageAt, spawnSparks]
  );

  const addStrokeRef = useRef(addStrokePoint);
  addStrokeRef.current = addStrokePoint;

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => !revealedTriggeredRef.current,
      onMoveShouldSetPanResponder: () => !revealedTriggeredRef.current,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (evt) => {
        if (revealedTriggeredRef.current) return;
        setIsScratching(true);
        const { pageX, pageY, locationX, locationY } = evt.nativeEvent;
        cardRef.current?.measureInWindow((wx: number, wy: number, ww: number, wh: number) => {
          if (ww > 0 && wh > 0) {
            cardRectRef.current = { x: wx, y: wy, w: ww, h: wh };
            addStrokeRef.current(pageX - wx, pageY - wy, true);
          } else {
            addStrokeRef.current(locationX, locationY, true);
          }
        });
      },
      onPanResponderMove: (evt, gestureState) => {
        if (revealedTriggeredRef.current) return;
        const { x, y } = cardRectRef.current;
        if (x !== 0 || y !== 0) {
          addStrokeRef.current(gestureState.moveX - x, gestureState.moveY - y, false);
        } else {
          addStrokeRef.current(evt.nativeEvent.locationX, evt.nativeEvent.locationY, false);
        }
      },
      onPanResponderRelease: () => {
        setIsScratching(false);
        setCoinPos(null);
        lastPtRef.current = null;
      },
      onPanResponderTerminate: () => {
        setIsScratching(false);
        setCoinPos(null);
        lastPtRef.current = null;
      },
    })
  ).current;

  const handleConnectAndChat = async () => {
    if (connecting) return;
    if (data?.scratch?.thread_id) {
      router.push(`/chat/${data.scratch.thread_id}` as any);
      return;
    }
    setConnecting(true);
    try {
      const res = await apiPost<{ ok: boolean; thread_id: string | null }>(
        "/api/scratch/connect",
        {}
      );
      if (res.thread_id) {
        setData((prev) =>
          prev && prev.scratch
            ? {
                ...prev,
                scratch: {
                  ...prev.scratch,
                  matched_action: "chat",
                  thread_id: res.thread_id,
                },
              }
            : prev
        );
        showToast(
          isTr ? "💖 Eşleştiniz! Direkt mesaj yazabilirsin." : "💖 Matched! Start chatting now.",
          "success"
        );
        router.push(`/chat/${res.thread_id}` as any);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Error", "error");
    } finally {
      setConnecting(false);
    }
  };

  const handleSkip = async () => {
    try {
      await apiPost("/api/scratch/skip", {});
      setData((prev) =>
        prev && prev.scratch
          ? { ...prev, scratch: { ...prev.scratch, matched_action: "skip" } }
          : prev
      );
      showToast(
        isTr ? "Yarın yeni bir Kazı Kazan seni bekliyor! 🎟️" : "A new card awaits tomorrow! 🎟️",
        "info"
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Error", "error");
    }
  };

  const scratch = data?.scratch;
  const target = scratch?.target;
  const compat = computeVibeCompatibility(user, target);

  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: "#09090b" }}>
      {/* Header */}
      <View className="flex-row items-center justify-between px-4 py-3 border-b border-zinc-900">
        <View className="flex-row items-center gap-2.5 flex-1 min-w-0 pr-2">
          <Pressable
            onPress={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)/pulse" as any))}
            className="h-10 w-10 items-center justify-center rounded-full bg-zinc-900 active:bg-zinc-800"
          >
            <ChevronLeft size={22} color="#ffffff" />
          </Pressable>
          <View className="flex-1 min-w-0">
            <Text className="text-base font-black text-white" numberOfLines={1}>
              {isTr ? "🎟️ Günlük Kazı Kazan" : "🎟️ Daily Scratch & Match"}
            </Text>
            <Text className="text-[11px] text-zinc-400" numberOfLines={1}>
              {isTr
                ? "Parmağını sürükleyerek folyosunu kazı & eşleş"
                : "Drag your finger to scratch & reveal your match"}
            </Text>
          </View>
        </View>
        <View className="flex-row items-center gap-1 rounded-full bg-amber-500/15 border border-amber-400/40 px-3 py-1.5">
          <Flame size={13} color="#fcd34d" />
          <Text className="text-xs font-black text-amber-200">{data?.streak ?? 0}</Text>
        </View>
      </View>

      {loading ? (
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator size="large" color="#fcd34d" />
        </View>
      ) : !scratch ? (
        <View className="flex-1 items-center justify-center px-6">
          <Ticket size={40} color="#fcd34d" />
          <Text className="text-white text-base font-black mt-3 text-center">
            {isTr ? "Bugün için eşleşme bulunamadı" : "No mystery match available today"}
          </Text>
        </View>
      ) : (
        <ScrollView
          scrollEnabled={!isScratching}
          contentContainerStyle={{
            paddingHorizontal: 16,
            paddingTop: 16,
            paddingBottom: 44,
            alignItems: "center",
            gap: 14,
          }}
          showsVerticalScrollIndicator={false}
        >
          {!scratch.revealed ? (
            <>
              {/* İpucu Şeridi */}
              <View
                style={{ width: cardWidth }}
                className="rounded-2xl border border-amber-400/30 bg-amber-950/20 px-4 py-3 gap-1"
              >
                <View className="flex-row items-center justify-between">
                  <Text className="text-[10px] font-black uppercase tracking-widest text-amber-300">
                    {isTr ? "GÜNÜN GİZEMLİ İPUÇLARI" : "TODAY'S MYSTERY HINTS"}
                  </Text>
                  <Text className="text-[11px] font-black text-amber-200">%{progressPct}</Text>
                </View>
                <Text className="text-xs font-semibold text-zinc-200" numberOfLines={1}>
                  📍 {scratch.hint.city} · {scratch.hint.live_vibe}
                </Text>
                {scratch.hint.favorite_song ? (
                  <Text className="text-xs text-emerald-300" numberOfLines={1}>
                    🎵 {scratch.hint.favorite_song}
                  </Text>
                ) : null}
                {/* İlerleme Çubuğu */}
                <View className="h-1.5 w-full rounded-full bg-zinc-900 overflow-hidden mt-1.5">
                  <View
                    style={{ width: `${progressPct}%`, backgroundColor: "#fbbf24" }}
                    className="h-full rounded-full"
                  />
                </View>
              </View>

              {/* GERÇEK PARMAK SÜRÜKLEMELİ KAZI KAZAN KARTI */}
              <View
                ref={cardRef}
                {...panResponder.panHandlers}
                onLayout={() => {
                  cardRef.current?.measureInWindow((wx: number, wy: number, ww: number, wh: number) => {
                    if (ww > 0 && wh > 0) {
                      cardRectRef.current = { x: wx, y: wy, w: ww, h: wh };
                    }
                  });
                }}
                style={{
                  width: cardWidth,
                  height: cardHeight,
                  borderRadius: 28,
                  overflow: "hidden",
                  borderWidth: 2,
                  borderColor: "rgba(251, 191, 36, 0.75)",
                  backgroundColor: "#141418",
                  shadowColor: "#fbbf24",
                  shadowOpacity: 0.25,
                  shadowRadius: 18,
                  elevation: 8,
                  ...( { touchAction: "none", userSelect: "none" } as any ),
                }}
              >
                {/* Alt Katman (Kazındıkça Görünen Gizemli Parıltı Katmanı) */}
                <View
                  pointerEvents="none"
                  className="absolute inset-0 items-center justify-center px-6"
                  style={{ backgroundColor: "#120c1a" }}
                >
                  <View className="h-24 w-24 rounded-full bg-pink-600/20 border-2 border-pink-500/60 items-center justify-center mb-4">
                    <Sparkles size={42} color="#FF007F" />
                  </View>
                  <Text className="text-xl font-black text-white text-center">
                    {revealing
                      ? isTr
                        ? "Sürpriz Açılıyor..."
                        : "Revealing..."
                      : isTr
                        ? "Bugünkü Eşleşmen Burada!"
                        : "Your Daily Match Is Here!"}
                  </Text>
                  <Text className="text-xs text-pink-200/80 text-center mt-2 leading-5">
                    {isTr
                      ? `📍 ${scratch.hint.city} · ${scratch.hint.live_vibe}\nKazımaya devam et, kim olduğunu hemen gör!`
                      : `Keep scratching to unlock today's profile!`}
                  </Text>
                </View>

                {/* Üst Katman: Gerçek SVG Maskeli Metalik Altın Kazıma Folyosu */}
                <Animated.View
                  pointerEvents="none"
                  style={{
                    position: "absolute",
                    inset: 0,
                    opacity: foilOpacity,
                  }}
                >
                  <Svg width={cardWidth} height={cardHeight} viewBox={`0 0 ${cardWidth} ${cardHeight}`}>
                    <Defs>
                      <LinearGradient id="goldFoil" x1="0%" y1="0%" x2="100%" y2="100%">
                        <Stop offset="0%" stopColor="#fde68a" />
                        <Stop offset="28%" stopColor="#f59e0b" />
                        <Stop offset="55%" stopColor="#fcd34d" />
                        <Stop offset="82%" stopColor="#b45309" />
                        <Stop offset="100%" stopColor="#eab308" />
                      </LinearGradient>
                      <Mask id="scratchMask">
                        <Rect x="0" y="0" width={cardWidth} height={cardHeight} fill="#ffffff" />
                        {paths.map((d, i) => (
                          <Path
                            key={i}
                            d={d}
                            stroke="#000000"
                            strokeWidth={BRUSH_RADIUS * 2}
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            fill="none"
                          />
                        ))}
                      </Mask>
                    </Defs>

                    {/* Folyo Gövdesi */}
                    <Rect
                      x="0"
                      y="0"
                      width={cardWidth}
                      height={cardHeight}
                      fill="url(#goldFoil)"
                      mask="url(#scratchMask)"
                    />

                    {/* Dekoratif Kazı Kazan Desenleri (Folyo ile birlikte kazınır) */}
                    <Circle
                      cx={cardWidth * 0.5}
                      cy={cardHeight * 0.44}
                      r={54}
                      fill="rgba(120, 53, 15, 0.22)"
                      stroke="rgba(255,255,255,0.45)"
                      strokeWidth={2}
                      strokeDasharray="6 6"
                      mask="url(#scratchMask)"
                    />
                    <SvgText
                      x={cardWidth * 0.5}
                      y={cardHeight * 0.46}
                      fontSize="34"
                      textAnchor="middle"
                      mask="url(#scratchMask)"
                    >
                      🎟️
                    </SvgText>
                    <SvgText
                      x={cardWidth * 0.5}
                      y={cardHeight * 0.65}
                      fontSize="16"
                      fontWeight="900"
                      fill="#451a03"
                      textAnchor="middle"
                      mask="url(#scratchMask)"
                    >
                      {isTr ? "PARMAĞINLA SÜRÜKLEYİP KAZI" : "RUB WITH YOUR FINGER"}
                    </SvgText>
                    <SvgText
                      x={cardWidth * 0.5}
                      y={cardHeight * 0.72}
                      fontSize="11"
                      fontWeight="700"
                      fill="rgba(69, 26, 3, 0.75)"
                      textAnchor="middle"
                      mask="url(#scratchMask)"
                    >
                      {isTr ? "Dambull Günlük Sürpriz Kartı" : "Dambull Daily Mystery Card"}
                    </SvgText>
                  </Svg>
                </Animated.View>

                {/* Kazıma Kıvılcım Parçacıkları */}
                {sparks.map((s) => (
                  <View
                    key={s.id}
                    pointerEvents="none"
                    style={{
                      position: "absolute",
                      left: s.x,
                      top: s.y,
                      width: s.size,
                      height: s.size,
                      borderRadius: s.size / 2,
                      backgroundColor: s.color,
                      opacity: 0.9,
                    }}
                  />
                ))}

                {/* Parmak Altındaki Metalik Madeni Para İmleci */}
                {coinPos ? (
                  <View
                    pointerEvents="none"
                    style={{
                      position: "absolute",
                      left: coinPos.x - 24,
                      top: coinPos.y - 24,
                      width: 48,
                      height: 48,
                      borderRadius: 24,
                      borderWidth: 2.5,
                      borderColor: "#fef3c7",
                      backgroundColor: "rgba(251, 191, 36, 0.35)",
                      shadowColor: "#fde68a",
                      shadowOpacity: 0.9,
                      shadowRadius: 12,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Text style={{ fontSize: 16 }}>✨</Text>
                  </View>
                ) : null}
              </View>

              {/* Orantılı Alt Buton */}
              <Pressable
                onPress={() => void triggerReveal()}
                disabled={revealing}
                style={{ width: cardWidth, minHeight: 50 }}
                className="flex-row items-center justify-center gap-2 rounded-2xl border border-amber-400/45 bg-amber-500/15 px-5 py-3 active:bg-amber-500/25"
              >
                {revealing ? (
                  <ActivityIndicator size="small" color="#fde68a" />
                ) : (
                  <>
                    <Sparkles size={16} color="#fde68a" />
                    <Text className="text-sm font-black text-amber-200">
                      {isTr ? "Hemen Aç" : "Reveal Instantly"}
                    </Text>
                  </>
                )}
              </Pressable>
            </>
          ) : target ? (
            /* AÇILMIŞ KAZI KAZAN EŞLEŞME KARTI */
            <Animated.View
              style={{
                width: cardWidth,
                transform: [{ scale: revealScale }],
              }}
              className="rounded-3xl border border-pink-500/50 bg-zinc-900 overflow-hidden"
            >
              <Pressable onPress={() => router.push(`/profile/${target.id}` as any)}>
                <View style={{ height: Math.round(cardWidth * 0.96) }} className="w-full bg-zinc-800 relative">
                  {target.avatar_url ? (
                    <Image
                      source={{ uri: optimizeImageUrl(target.avatar_url, "detail") || target.avatar_url }}
                      className="w-full h-full"
                      resizeMode="cover"
                    />
                  ) : null}
                  <View
                    className="absolute inset-x-0 bottom-0 p-4 pt-12"
                    style={{ backgroundColor: "rgba(9,9,11,0.86)" }}
                  >
                    <View className="flex-row items-center gap-1.5 flex-wrap">
                      <Text className="text-2xl font-black text-white">
                        {target.name}
                        {target.age ? `, ${target.age}` : ""}
                      </Text>
                      {target.is_verified ? <BadgeCheck size={18} color="#38bdf8" /> : null}
                    </View>
                    <View className="flex-row items-center gap-2 mt-1 flex-wrap">
                      <View className="flex-row items-center gap-1">
                        <MapPin size={13} color="#FF007F" />
                        <Text className="text-xs font-semibold text-zinc-300">
                          {target.city || "İstanbul"}
                        </Text>
                      </View>
                      <View className="rounded-full bg-violet-600/30 border border-violet-400/50 px-2.5 py-0.5">
                        <Text className="text-[11px] font-black text-violet-200">
                          %{compat.score} {isTr ? "Vibe Uyumu" : "Vibe Match"}
                        </Text>
                      </View>
                    </View>
                  </View>
                </View>
              </Pressable>

              <View className="p-4 gap-3">
                {target.bio ? (
                  <Text className="text-xs text-zinc-300 leading-5">{target.bio}</Text>
                ) : null}

                {target.favorite_song ? (
                  <View className="flex-row items-center gap-2 rounded-xl bg-zinc-950 border border-emerald-500/30 px-3 py-2">
                    <Music2 size={14} color="#1DB954" />
                    <Text className="text-xs font-semibold text-emerald-200 flex-1" numberOfLines={1}>
                      {target.favorite_song}
                    </Text>
                  </View>
                ) : null}

                {scratch.matched_action === "skip" ? (
                  <View className="rounded-2xl bg-zinc-950 border border-zinc-800 p-4 items-center">
                    <Text className="text-xs font-bold text-zinc-400 text-center">
                      {isTr
                        ? "Bugünkü kartı geçtin. Yarın yeni bir sürpriz seni bekliyor! 🎟️"
                        : "You skipped today's card. Come back tomorrow for a new one! 🎟️"}
                    </Text>
                  </View>
                ) : (
                  <View className="gap-2.5 pt-1">
                    {/* Ana Eşleş & Mesaj Butonu */}
                    <Pressable
                      onPress={() => void handleConnectAndChat()}
                      disabled={connecting}
                      style={{ minHeight: 52 }}
                      className="w-full flex-row items-center justify-center gap-2 rounded-2xl bg-[#FF007F] px-4 py-3 active:opacity-90"
                    >
                      {connecting ? (
                        <ActivityIndicator color="#ffffff" />
                      ) : (
                        <>
                          <MessageCircle size={18} color="#ffffff" />
                          <Text className="text-sm font-black text-white">
                            {scratch.thread_id
                              ? isTr
                                ? "Sohbete Devam Et"
                                : "Continue Chat"
                              : isTr
                                ? "Eşleş & Direkt Mesaj Yaz"
                                : "Match & Message Instantly"}
                          </Text>
                        </>
                      )}
                    </Pressable>

                    {/* İkincil Eşit Orantılı Buton Satırı */}
                    <View className="flex-row gap-2.5">
                      <Pressable
                        onPress={() => router.push(`/profile/${target.id}` as any)}
                        style={{ minHeight: 46 }}
                        className="flex-1 flex-row items-center justify-center gap-1.5 rounded-2xl border border-zinc-700 bg-zinc-950 px-3 py-2.5 active:bg-zinc-800"
                      >
                        <UserIcon size={15} color="#e4e4e7" />
                        <Text className="text-xs font-bold text-zinc-200">
                          {isTr ? "Profili Gör" : "View Profile"}
                        </Text>
                      </Pressable>

                      {!scratch.thread_id ? (
                        <Pressable
                          onPress={() => void handleSkip()}
                          style={{ minHeight: 46 }}
                          className="flex-1 flex-row items-center justify-center gap-1.5 rounded-2xl border border-zinc-800 bg-zinc-950 px-3 py-2.5 active:bg-zinc-800"
                        >
                          <X size={15} color="#a1a1aa" />
                          <Text className="text-xs font-bold text-zinc-400">
                            {isTr ? "Bugünlük Geç" : "Skip Today"}
                          </Text>
                        </Pressable>
                      ) : null}
                    </View>
                  </View>
                )}
              </View>
            </Animated.View>
          ) : null}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}
