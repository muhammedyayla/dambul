import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  View,
  Text,
  Pressable,
  Image,
  ScrollView,
  Platform,
  useWindowDimensions,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import * as Haptics from "expo-haptics";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  Easing,
  FadeIn,
  FadeInDown,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import Svg, {
  Defs,
  LinearGradient,
  Stop,
  Mask,
  Rect,
  Path,
  Circle,
  Line,
  G,
  Text as SvgText,
} from "react-native-svg";
import {
  ChevronLeft,
  Ticket,
  Sparkles,
  MessageCircle,
  BadgeCheck,
  MapPin,
  Flame,
  X,
  User as UserIcon,
  Heart,
  Star,
  ArrowUpRight,
} from "lucide-react-native";
import { apiGet, apiPost } from "../src/api";
import { useUser } from "../src/context/UserContext";
import { useI18n } from "../src/i18n";
import { translateProfileOption } from "../src/i18n/profileOptionTranslations";
import { optimizeImageUrl } from "../src/lib/imageUrl";
import { computeVibeCompatibility } from "../src/lib/vibeCompatibility";
import { AppLoader } from "../src/components/AppLoader";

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
  zodiac_sign?: string | null;
  lifestyle_tags: string[];
  favorite_activities?: string[];
  sports?: string[];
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
      preview_photo?: string | null;
      age?: number | null;
      zodiac_sign?: string | null;
    };
    target: ScratchTarget | null;
  } | null;
};

type SparkParticle = {
  id: number;
  x: number;
  y: number;
  dx: number;
  dy: number;
  size: number;
  color: string;
};

const GRID_N = 18;
const REVEAL_THRESHOLD = 0.52; // Kartın ~%52'si kazınınca kalan folyo kutlama ile açılır
const HAPTIC_THROTTLE_MS = 60;

const CELEBRATION_COLORS = [
  "#fbbf24",
  "#fde047",
  "#FF007F",
  "#f472b6",
  "#a78bfa",
  "#38bdf8",
  "#34d399",
  "#ffffff",
];

const CELEBRATION_PIECES = Array.from({ length: 24 }, (_, idx) => {
  const angle = (idx / 24) * Math.PI * 2 + (idx % 3) * 0.14;
  const dist = 78 + (idx % 5) * 34;
  return {
    id: idx,
    dx: Math.cos(angle) * dist,
    dy: Math.sin(angle) * dist - 26,
    rotate: (idx % 2 === 0 ? 1 : -1) * (140 + (idx % 4) * 55),
    width: idx % 3 === 0 ? 10 : 7,
    height: idx % 3 === 0 ? 10 : 14,
    isCircle: idx % 3 === 0,
    color: CELEBRATION_COLORS[idx % CELEBRATION_COLORS.length],
    delay: (idx % 6) * 28,
  };
});

function DustSpark({ particle }: { particle: SparkParticle }) {
  const progress = useSharedValue(0);

  useEffect(() => {
    progress.value = withTiming(1, {
      duration: 460,
      easing: Easing.out(Easing.cubic),
    });
    return () => cancelAnimation(progress);
  }, [progress]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: 1 - progress.value,
    transform: [
      { translateX: particle.dx * progress.value },
      { translateY: particle.dy * progress.value },
      { scale: 1.15 - progress.value * 0.9 },
    ],
  }));

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        {
          position: "absolute",
          left: particle.x - particle.size / 2,
          top: particle.y - particle.size / 2,
          width: particle.size,
          height: particle.size,
          borderRadius: particle.size / 2,
          backgroundColor: particle.color,
          shadowColor: particle.color,
          shadowOpacity: 0.9,
          shadowRadius: 6,
        },
        animStyle,
      ]}
    />
  );
}

function CelebrationPiece({
  piece,
  originX,
  originY,
}: {
  piece: (typeof CELEBRATION_PIECES)[number];
  originX: number;
  originY: number;
}) {
  const progress = useSharedValue(0);

  useEffect(() => {
    progress.value = withDelay(
      piece.delay,
      withTiming(1, {
        duration: 1050,
        easing: Easing.out(Easing.cubic),
      })
    );
    return () => cancelAnimation(progress);
  }, [piece.delay, progress]);

  const style = useAnimatedStyle(() => {
    const p = progress.value;
    const gravityY = p * p * 90;
    const opacity = p < 0.72 ? 1 : Math.max(0, 1 - (p - 0.72) / 0.28);
    return {
      opacity,
      transform: [
        { translateX: piece.dx * p },
        { translateY: piece.dy * p + gravityY },
        { rotate: `${piece.rotate * p}deg` },
        { scale: 0.4 + Math.sin(Math.min(1, p * 2.2) * Math.PI * 0.5) * 0.85 },
      ],
    };
  });

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        {
          position: "absolute",
          left: originX - piece.width / 2,
          top: originY - piece.height / 2,
          width: piece.width,
          height: piece.height,
          borderRadius: piece.isCircle ? piece.width / 2 : 3,
          backgroundColor: piece.color,
        },
        style,
      ]}
    />
  );
}

function CelebrationBurst({ width, height }: { width: number; height: number }) {
  const originX = width / 2;
  const originY = height * 0.42;

  return (
    <View
      pointerEvents="none"
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        zIndex: 40,
        overflow: "visible",
      }}
    >
      {CELEBRATION_PIECES.map((piece) => (
        <CelebrationPiece
          key={piece.id}
          piece={piece}
          originX={originX}
          originY={originY}
        />
      ))}
    </View>
  );
}

function ScaleButton({
  onPress,
  disabled,
  style,
  className,
  children,
}: {
  onPress: () => void;
  disabled?: boolean;
  style?: any;
  className?: string;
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

export default function DailyScratchScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const { user, showToast } = useUser();
  const { lang } = useI18n();
  const isTr = lang === "tr";
  const hapticsAllowed = Platform.OS !== "web" && user?.vibration_enabled !== false;

  // HUGE Scratch Canvas sizing cleanly adapted to viewport without clipping
  const cardWidth = Math.min(460, Math.max(270, screenWidth - 20));
  const desiredCardHeight = Math.max(
    Math.round(cardWidth * 1.28),
    Math.min(Math.round(screenHeight * 0.64), 580)
  );
  const maxAvailableHeight = Math.max(
    330,
    screenHeight - insets.top - insets.bottom - 188
  );
  const cardHeight = Math.min(desiredCardHeight, maxAvailableHeight);
  const brushRadius = Math.max(28, Math.min(38, Math.round(cardWidth * 0.084)));

  const [data, setData] = useState<ScratchPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [revealing, setRevealing] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [isScratching, setIsScratching] = useState(false);
  const [scratchedPct, setScratchedPct] = useState(0);
  const [showCelebration, setShowCelebration] = useState(false);

  // Parmakla çizilen SVG mask yolları & kıvılcım tozları
  const [paths, setPaths] = useState<string[]>([]);
  const [sparks, setSparks] = useState<SparkParticle[]>([]);

  // Reanimated shared values
  const foilOpacity = useSharedValue(1);
  const foilScale = useSharedValue(1);
  const shimmerX = useSharedValue(-1);
  const tiltX = useSharedValue(0);
  const tiltY = useSharedValue(0);
  const cardPressScale = useSharedValue(1);
  const coinX = useSharedValue(-100);
  const coinY = useSharedValue(-100);
  const coinOpacity = useSharedValue(0);
  const coinPulse = useSharedValue(1);
  const progressFill = useSharedValue(0);
  const revealScale = useSharedValue(0.88);
  const revealOpacity = useSharedValue(0);
  const revealTranslateY = useSharedValue(22);

  const cardSizeRef = useRef({ w: cardWidth, h: cardHeight, brush: brushRadius });
  const coverageRef = useRef<Set<number>>(new Set());
  const currentPathRef = useRef<string>("");
  const lastPtRef = useRef<{ x: number; y: number } | null>(null);
  const lastHapticRef = useRef<number>(0);
  const milestoneRef = useRef<{ m25: boolean; m50: boolean }>({ m25: false, m50: false });
  const sparkIdRef = useRef(0);
  const revealedTriggeredRef = useRef(false);
  const celebrationTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    cardSizeRef.current = { w: cardWidth, h: cardHeight, brush: brushRadius };
  }, [cardWidth, cardHeight, brushRadius]);

  // Continuous metallic light shimmer beam across unrevealed gold foil
  useEffect(() => {
    shimmerX.value = -1;
    shimmerX.value = withRepeat(
      withSequence(
        withTiming(1.6, { duration: 2100, easing: Easing.inOut(Easing.quad) }),
        withDelay(1100, withTiming(-1, { duration: 0 }))
      ),
      -1,
      false
    );

    coinPulse.value = withRepeat(
      withSequence(
        withTiming(1.12, { duration: 480, easing: Easing.inOut(Easing.sin) }),
        withTiming(0.95, { duration: 480, easing: Easing.inOut(Easing.sin) })
      ),
      -1,
      false
    );

    return () => {
      cancelAnimation(shimmerX);
      cancelAnimation(coinPulse);
      if (celebrationTimerRef.current) clearTimeout(celebrationTimerRef.current);
    };
  }, [shimmerX, coinPulse]);

  // Keep state clean and revealed card visible when navigating back from /profile/[id]
  useFocusEffect(
    useCallback(() => {
      setIsScratching(false);
      coinOpacity.value = 0;
      tiltX.value = 0;
      tiltY.value = 0;
      cardPressScale.value = 1;
      lastPtRef.current = null;
      if (revealedTriggeredRef.current || data?.scratch?.revealed) {
        foilOpacity.value = 0;
        revealOpacity.value = 1;
        revealScale.value = 1;
        revealTranslateY.value = 0;
      }
    }, [
      data?.scratch?.revealed,
      coinOpacity,
      tiltX,
      tiltY,
      cardPressScale,
      foilOpacity,
      revealOpacity,
      revealScale,
      revealTranslateY,
    ])
  );

  const foilAnimatedStyle = useAnimatedStyle(() => ({
    opacity: foilOpacity.value,
    transform: [{ scale: foilScale.value }],
  }));

  const shimmerStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: shimmerX.value * cardWidth },
      { rotate: "22deg" },
    ],
  }));

  const cardTiltStyle = useAnimatedStyle(() => ({
    transform: [
      { perspective: 900 },
      { rotateX: `${tiltX.value}deg` },
      { rotateY: `${tiltY.value}deg` },
      { scale: cardPressScale.value },
    ],
  }));

  const coinFollowerStyle = useAnimatedStyle(() => ({
    opacity: coinOpacity.value,
    transform: [
      { translateX: coinX.value - 26 },
      { translateY: coinY.value - 26 },
      { scale: coinPulse.value },
    ],
  }));

  const progressBarStyle = useAnimatedStyle(() => ({
    width: `${Math.min(100, Math.max(0, progressFill.value))}%`,
  }));

  const revealedCardAnimatedStyle = useAnimatedStyle(() => ({
    opacity: revealOpacity.value,
    transform: [
      { translateY: revealTranslateY.value },
      { scale: revealScale.value },
    ],
  }));

  const fireScratchHaptic = useCallback(
    (forceLight = false) => {
      if (!hapticsAllowed) return;
      const now = Date.now();
      if (!forceLight && now - lastHapticRef.current < HAPTIC_THROTTLE_MS) return;
      lastHapticRef.current = now;
      if (forceLight) {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
      } else {
        void Haptics.selectionAsync().catch(() => undefined);
      }
    },
    [hapticsAllowed]
  );

  const loadToday = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiGet<ScratchPayload>("/api/scratch/today");
      setData(res);
      coverageRef.current.clear();
      milestoneRef.current = { m25: false, m50: false };
      setPaths([]);
      setScratchedPct(0);
      progressFill.value = 0;

      if (res.scratch?.revealed) {
        revealedTriggeredRef.current = true;
        foilOpacity.value = 0;
        revealOpacity.value = 1;
        revealScale.value = 1;
        revealTranslateY.value = 0;
      } else {
        revealedTriggeredRef.current = false;
        foilOpacity.value = 1;
        foilScale.value = 1;
        revealOpacity.value = 0;
        revealScale.value = 0.88;
        revealTranslateY.value = 22;
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Error", "error");
    } finally {
      setLoading(false);
    }
  }, [showToast, foilOpacity, foilScale, progressFill, revealOpacity, revealScale, revealTranslateY]);

  useEffect(() => {
    void loadToday();
  }, [loadToday]);

  const triggerReveal = useCallback(async () => {
    if (revealedTriggeredRef.current || revealing) return;
    revealedTriggeredRef.current = true;
    setRevealing(true);
    setScratchedPct(100);
    setIsScratching(false);
    setSparks([]);

    coinOpacity.value = withTiming(0, { duration: 140 });
    tiltX.value = withSpring(0, { damping: 14, stiffness: 160 });
    tiltY.value = withSpring(0, { damping: 14, stiffness: 160 });
    cardPressScale.value = withSpring(1, { damping: 14, stiffness: 160 });
    progressFill.value = withTiming(100, { duration: 240, easing: Easing.out(Easing.quad) });

    if (hapticsAllowed) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
    }

    // Dissolve remaining gold foil with scale + fade
    foilOpacity.value = withTiming(0, {
      duration: 460,
      easing: Easing.out(Easing.cubic),
    });
    foilScale.value = withTiming(1.11, {
      duration: 460,
      easing: Easing.out(Easing.cubic),
    });

    try {
      const [res] = await Promise.all([
        apiPost<{ ok: boolean; target: ScratchTarget | null }>("/api/scratch/reveal", {}),
        new Promise((r) => setTimeout(r, 380)),
      ]);

      revealOpacity.value = 0;
      revealScale.value = 0.86;
      revealTranslateY.value = 26;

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

      setShowCelebration(true);
      if (celebrationTimerRef.current) clearTimeout(celebrationTimerRef.current);
      celebrationTimerRef.current = setTimeout(() => {
        setShowCelebration(false);
      }, 1350);

      revealOpacity.value = withTiming(1, { duration: 340, easing: Easing.out(Easing.quad) });
      revealScale.value = withSpring(1, { damping: 12, stiffness: 145, mass: 0.9 });
      revealTranslateY.value = withSpring(0, { damping: 14, stiffness: 155 });

      showToast(
        isTr ? "🎉 Günlük Kazı Kazan Açıldı!" : "🎉 Mystery Match Revealed!",
        "success"
      );
    } catch (err) {
      revealedTriggeredRef.current = false;
      foilOpacity.value = withTiming(1, { duration: 220 });
      foilScale.value = withTiming(1, { duration: 220 });
      showToast(err instanceof Error ? err.message : "Error", "error");
    } finally {
      setRevealing(false);
    }
  }, [
    revealing,
    hapticsAllowed,
    coinOpacity,
    tiltX,
    tiltY,
    cardPressScale,
    progressFill,
    foilOpacity,
    foilScale,
    revealOpacity,
    revealScale,
    revealTranslateY,
    showToast,
    isTr,
  ]);

  const triggerRevealRef = useRef(triggerReveal);
  triggerRevealRef.current = triggerReveal;

  const markCoverageAt = useCallback(
    (lx: number, ly: number) => {
      const { w, h, brush } = cardSizeRef.current;
      if (w <= 0 || h <= 0) return;

      const cellW = w / GRID_N;
      const cellH = h / GRID_N;
      const rCellsX = Math.max(1, Math.ceil(brush / cellW));
      const rCellsY = Math.max(1, Math.ceil(brush / cellH));
      const cx = Math.floor(lx / cellW);
      const cy = Math.floor(ly / cellH);
      const brushSq = brush * 1.06 * (brush * 1.06);

      let changed = false;
      for (let dy = -rCellsY; dy <= rCellsY; dy++) {
        for (let dx = -rCellsX; dx <= rCellsX; dx++) {
          const nx = cx + dx;
          const ny = cy + dy;
          if (nx < 0 || nx >= GRID_N || ny < 0 || ny >= GRID_N) continue;
          const centerX = (nx + 0.5) * cellW;
          const centerY = (ny + 0.5) * cellH;
          const distSq = (centerX - lx) * (centerX - lx) + (centerY - ly) * (centerY - ly);
          if (distSq <= brushSq) {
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
        const rawPct = Math.min(100, Math.round(ratio * 100));
        const barPct = Math.min(100, Math.round((ratio / REVEAL_THRESHOLD) * 100));

        setScratchedPct(rawPct);
        progressFill.value = withTiming(barPct, {
          duration: 150,
          easing: Easing.out(Easing.quad),
        });

        // Milestone haptics at 25% & 50%
        if (rawPct >= 25 && !milestoneRef.current.m25) {
          milestoneRef.current.m25 = true;
          if (hapticsAllowed) {
            void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined);
          }
        }
        if (rawPct >= 50 && !milestoneRef.current.m50) {
          milestoneRef.current.m50 = true;
          if (hapticsAllowed) {
            void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => undefined);
          }
        }

        if (ratio >= REVEAL_THRESHOLD && !revealedTriggeredRef.current) {
          void triggerRevealRef.current();
        }
      }
    },
    [hapticsAllowed, progressFill]
  );

  const spawnSparks = useCallback((x: number, y: number) => {
    const colors = ["#fde047", "#fbbf24", "#ffffff", "#FF007F", "#f472b6", "#c084fc"];
    const batch: SparkParticle[] = Array.from({ length: 4 }, () => {
      const angle = Math.random() * Math.PI * 2;
      const velocity = 14 + Math.random() * 28;
      return {
        id: ++sparkIdRef.current,
        x: x + (Math.random() - 0.5) * 18,
        y: y + (Math.random() - 0.5) * 18,
        dx: Math.cos(angle) * velocity,
        dy: Math.sin(angle) * velocity - 8,
        size: 3 + Math.random() * 5,
        color: colors[Math.floor(Math.random() * colors.length)],
      };
    });
    setSparks((prev) => [...prev.slice(-18), ...batch]);
  }, []);

  const addStrokePoint = useCallback(
    (lx: number, ly: number, isStart: boolean) => {
      if (revealedTriggeredRef.current) return;
      const { w, h } = cardSizeRef.current;
      const x = Math.max(0, Math.min(w, lx));
      const y = Math.max(0, Math.min(h, ly));

      // 60fps coin follower & tactile 3D tilt
      coinX.value = x;
      coinY.value = y;
      if (isStart) {
        coinOpacity.value = withTiming(1, { duration: 100 });
        cardPressScale.value = withSpring(0.988, { damping: 18, stiffness: 280 });
      }
      const normX = w > 0 ? (x / w) * 2 - 1 : 0;
      const normY = h > 0 ? (y / h) * 2 - 1 : 0;
      tiltY.value = withSpring(normX * 5.2, { damping: 18, stiffness: 220 });
      tiltX.value = withSpring(-normY * 5.2, { damping: 18, stiffness: 220 });

      markCoverageAt(x, y);

      if (isStart) {
        const startCmd = `M ${x.toFixed(1)} ${y.toFixed(1)} L ${(x + 0.4).toFixed(1)} ${(y + 0.4).toFixed(1)}`;
        currentPathRef.current = startCmd;
        lastPtRef.current = { x, y };
        setPaths((prev) => [...prev, startCmd]);
        spawnSparks(x, y);
        fireScratchHaptic(true);
        return;
      }

      const prevPt = lastPtRef.current;
      if (prevPt) {
        const dist = Math.hypot(x - prevPt.x, y - prevPt.y);
        if (dist < 3.5) return;
        if (dist > 14) {
          const steps = Math.ceil(dist / 11);
          for (let i = 1; i < steps; i++) {
            const t = i / steps;
            markCoverageAt(prevPt.x + (x - prevPt.x) * t, prevPt.y + (y - prevPt.y) * t);
          }
        }
        if (dist >= 8) {
          fireScratchHaptic(false);
        }
        if (dist > 10) {
          spawnSparks(x, y);
        }
        const midX = ((prevPt.x + x) / 2).toFixed(1);
        const midY = ((prevPt.y + y) / 2).toFixed(1);
        currentPathRef.current += ` Q ${prevPt.x.toFixed(1)} ${prevPt.y.toFixed(1)} ${midX} ${midY}`;
      } else {
        currentPathRef.current += ` L ${x.toFixed(1)} ${y.toFixed(1)}`;
      }

      lastPtRef.current = { x, y };
      const updated = currentPathRef.current;
      setPaths((prev) => {
        if (prev.length === 0) return [updated];
        const copy = prev.slice(0, -1);
        copy.push(updated);
        return copy;
      });
    },
    [
      coinX,
      coinY,
      coinOpacity,
      cardPressScale,
      tiltX,
      tiltY,
      markCoverageAt,
      spawnSparks,
      fireScratchHaptic,
    ]
  );

  const handleScratchEnd = useCallback(() => {
    setIsScratching(false);
    coinOpacity.value = withTiming(0, { duration: 150 });
    tiltX.value = withSpring(0, { damping: 14, stiffness: 160 });
    tiltY.value = withSpring(0, { damping: 14, stiffness: 160 });
    cardPressScale.value = withSpring(1, { damping: 14, stiffness: 160 });
    lastPtRef.current = null;
  }, [coinOpacity, tiltX, tiltY, cardPressScale]);

  const scratchGesture = useMemo(
    () =>
      Gesture.Pan()
        .runOnJS(true)
        .minDistance(0)
        .shouldCancelWhenOutside(false)
        .onBegin((e) => {
          if (revealedTriggeredRef.current) return;
          setIsScratching(true);
          addStrokePoint(e.x, e.y, true);
        })
        .onUpdate((e) => {
          if (revealedTriggeredRef.current) return;
          addStrokePoint(e.x, e.y, false);
        })
        .onEnd(() => {
          handleScratchEnd();
        })
        .onTouchesCancelled(() => {
          handleScratchEnd();
        })
        .onFinalize(() => {
          handleScratchEnd();
        }),
    [addStrokePoint, handleScratchEnd]
  );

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
          isTr
            ? "💖 Eşleştiniz! Direkt mesaj yazabilirsin."
            : "💖 Matched! Start chatting now.",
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
        isTr
          ? "Yarın yeni bir Kazı Kazan seni bekliyor! 🎟️"
          : "A new card awaits tomorrow! 🎟️",
        "info"
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Error", "error");
    }
  };

  const scratch = data?.scratch;
  const target = scratch?.target;
  const compat = computeVibeCompatibility(user, target);

  const rawPreviewPhoto = scratch?.hint?.preview_photo || target?.avatar_url || null;
  const previewPhotoUri = rawPreviewPhoto
    ? optimizeImageUrl(rawPreviewPhoto, "detail") || rawPreviewPhoto
    : null;

  const targetPhotoUri = target?.avatar_url
    ? optimizeImageUrl(target.avatar_url, "detail") || target.avatar_url
    : previewPhotoUri;

  const progressDisplayPct = Math.min(
    100,
    Math.round((scratchedPct / (REVEAL_THRESHOLD * 100)) * 100)
  );
  const shimmerDynamicOpacity = Math.max(0.08, 0.36 * (1 - progressDisplayPct / 100));

  const targetZodiac = target?.zodiac_sign || scratch?.hint?.zodiac_sign || null;
  const displayInterests =
    compat.sharedInterests.length > 0
      ? compat.sharedInterests
      : (target?.lifestyle_tags || []).slice(0, 4);

  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: "#09090b" }}>
      {/* Header */}
      <View className="flex-row items-center justify-between px-4 py-2.5 border-b border-zinc-900">
        <View className="flex-row items-center gap-2.5 flex-1 min-w-0 pr-2">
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
              {isTr ? "🎟️ Günlük Kazı Kazan" : "🎟️ Daily Scratch & Match"}
            </Text>
            <Text className="text-[11px] text-zinc-400" numberOfLines={1}>
              {scratch?.revealed
                ? isTr
                  ? "Bugünkü sürpriz eşleşmen açıldı ✨"
                  : "Today's mystery match is unlocked ✨"
                : isTr
                  ? "Altın folyoyu parmağınla kazı, gerçek fotoğrafı ortaya çıkar"
                  : "Rub the gold foil to uncover today's match live"}
            </Text>
          </View>
        </View>
        <View className="flex-row items-center gap-1 rounded-full bg-amber-500/15 border border-amber-400/45 px-3 py-1.5">
          <Flame size={13} color="#fcd34d" />
          <Text className="text-xs font-black text-amber-200">{data?.streak ?? 0}</Text>
        </View>
      </View>

      {loading ? (
        <View className="flex-1 items-center justify-center">
          <AppLoader
            size="lg"
            accentColor="#fbbf24"
            label={isTr ? "Altın Kart Hazırlanıyor..." : "Preparing Your Gold Card..."}
          />
        </View>
      ) : !scratch ? (
        <Animated.View
          entering={FadeInDown.duration(360)}
          className="flex-1 items-center justify-center px-6"
        >
          <View className="h-20 w-20 rounded-full bg-amber-500/15 border border-amber-400/40 items-center justify-center mb-4">
            <Ticket size={36} color="#fcd34d" />
          </View>
          <Text className="text-white text-base font-black text-center">
            {isTr ? "Bugün için eşleşme bulunamadı" : "No mystery match available today"}
          </Text>
          <Text className="text-zinc-400 text-xs text-center mt-1.5 max-w-xs">
            {isTr
              ? "Tercihlerini genişletebilir veya yarın yeni altın kartın için tekrar gelebilirsin."
              : "Try widening your preferences or come back tomorrow for a fresh card."}
          </Text>
        </Animated.View>
      ) : !scratch.revealed ? (
        /* ================================================================
           UNREVEALED STATE — DEDICATED NON-SCROLLING FLEX LAYOUT
           Zero ScrollView conflict! Dragging/rubbing never fights scrolling.
           ================================================================ */
        <View
          style={{
            flex: 1,
            alignItems: "center",
            justifyContent: "space-between",
            paddingHorizontal: 10,
            paddingTop: 10,
            paddingBottom: Math.max(insets.bottom, 12),
          }}
        >
          {/* Compact Top Progress & Mystery Strip */}
          <Animated.View
            entering={FadeInDown.duration(320)}
            style={{ width: cardWidth }}
            className="rounded-2xl border border-amber-400/35 bg-amber-950/20 px-3.5 py-2.5"
          >
            <View className="flex-row items-center justify-between gap-2">
              <View className="flex-row items-center gap-1.5 flex-1 min-w-0">
                <Sparkles size={13} color="#fcd34d" />
                <Text
                  className="text-[11px] font-bold text-amber-100 flex-shrink"
                  numberOfLines={1}
                >
                  📍 {scratch.hint.city}
                  {scratch.hint.age ? ` · ${scratch.hint.age}` : ""}
                  {scratch.hint.zodiac_sign
                    ? ` · ${translateProfileOption(scratch.hint.zodiac_sign, lang)}`
                    : ""}
                </Text>
              </View>
              <View
                className={`rounded-full px-2.5 py-0.5 border ${
                  isScratching
                    ? "bg-amber-400/25 border-amber-300/60"
                    : "bg-zinc-900/80 border-amber-400/30"
                }`}
              >
                <Text className="text-[11px] font-black text-amber-200">
                  %{progressDisplayPct}
                </Text>
              </View>
            </View>

            {/* Smooth Reanimated Progress Bar */}
            <View className="h-2 w-full rounded-full bg-zinc-900/95 overflow-hidden mt-2 border border-zinc-800/80">
              <Animated.View
                style={[
                  {
                    height: "100%",
                    borderRadius: 999,
                    backgroundColor: "#fbbf24",
                  },
                  progressBarStyle,
                ]}
              />
            </View>
          </Animated.View>

          {/* HUGE SCRATCH CANVAS — GestureDetector on stable outer box, 3D tilt on inner box */}
          <GestureDetector gesture={scratchGesture}>
            <View
              collapsable={false}
              style={{
                width: cardWidth,
                height: cardHeight,
                ...({ touchAction: "none", userSelect: "none", cursor: "pointer" } as any),
              }}
            >
              <Animated.View
                style={[
                  {
                    width: cardWidth,
                    height: cardHeight,
                    borderRadius: 30,
                    overflow: "hidden",
                    borderWidth: 2,
                    borderColor: isScratching
                      ? "rgba(253, 224, 71, 0.95)"
                      : "rgba(251, 191, 36, 0.72)",
                    backgroundColor: "#141418",
                    shadowColor: "#fbbf24",
                    shadowOpacity: isScratching ? 0.42 : 0.25,
                    shadowRadius: 22,
                    elevation: 10,
                  },
                  cardTiltStyle,
                ]}
              >
                {/* LAYER 1 (BOTTOM): REAL USER PROFILE PHOTO FULL-BLEED UNDERNEATH GOLD FOIL */}
                <View
                  pointerEvents="none"
                  style={{
                    position: "absolute",
                    top: 0,
                    left: 0,
                    right: 0,
                    bottom: 0,
                    backgroundColor: "#120c1a",
                  }}
                >
                  {previewPhotoUri ? (
                    <>
                      <Image
                        source={{ uri: previewPhotoUri }}
                        style={{
                          position: "absolute",
                          top: 0,
                          left: 0,
                          right: 0,
                          bottom: 0,
                          width: "100%",
                          height: "100%",
                        }}
                        resizeMode="cover"
                      />
                      {/* Smooth bottom gradient scrim keeping face completely clear */}
                      <View
                        style={{
                          position: "absolute",
                          left: 0,
                          right: 0,
                          bottom: 0,
                          height: 120,
                        }}
                      >
                        <Svg width={cardWidth} height={120} viewBox={`0 0 ${cardWidth} 120`}>
                          <Defs>
                            <LinearGradient id="previewScrim" x1="0" y1="0" x2="0" y2="1">
                              <Stop offset="0%" stopColor="#09090b" stopOpacity="0" />
                              <Stop offset="65%" stopColor="#09090b" stopOpacity="0.68" />
                              <Stop offset="100%" stopColor="#09090b" stopOpacity="0.92" />
                            </LinearGradient>
                          </Defs>
                          <Rect x="0" y="0" width={cardWidth} height={120} fill="url(#previewScrim)" />
                        </Svg>
                      </View>
                      {/* Sleek compact bottom hint pill */}
                      <View
                        style={{
                          position: "absolute",
                          left: 14,
                          right: 14,
                          bottom: 14,
                        }}
                        className="flex-row items-center justify-between gap-2 rounded-2xl border border-white/15 bg-zinc-950/70 px-3.5 py-2.5"
                      >
                        <View className="flex-row items-center gap-1.5 flex-1 min-w-0">
                          <MapPin size={13} color="#FF007F" />
                          <Text className="text-xs font-black text-white flex-shrink" numberOfLines={1}>
                            {scratch.hint.city}
                            {scratch.hint.age ? `, ${scratch.hint.age}` : ""}
                          </Text>
                          {scratch.hint.zodiac_sign ? (
                            <Text className="text-[11px] font-bold text-amber-200" numberOfLines={1}>
                              · {translateProfileOption(scratch.hint.zodiac_sign, lang)}
                            </Text>
                          ) : null}
                        </View>
                        <View className="rounded-full bg-pink-500/25 border border-pink-400/45 px-2.5 py-1">
                          <Text className="text-[10px] font-black text-pink-200" numberOfLines={1}>
                            {translateProfileOption(scratch.hint.live_vibe, lang)}
                          </Text>
                        </View>
                      </View>
                    </>
                  ) : (
                    /* Stylized Neon Mystery Backdrop fallback when preview_photo is null */
                    <View className="flex-1 items-center justify-center px-6">
                      <View
                        style={{
                          width: 156,
                          height: 156,
                          borderRadius: 78,
                          backgroundColor: "rgba(255, 0, 127, 0.12)",
                          borderWidth: 1.5,
                          borderColor: "rgba(167, 139, 250, 0.45)",
                          alignItems: "center",
                          justifyContent: "center",
                          marginBottom: 18,
                        }}
                      >
                        <View
                          style={{
                            width: 108,
                            height: 108,
                            borderRadius: 54,
                            backgroundColor: "rgba(255, 0, 127, 0.22)",
                            borderWidth: 2,
                            borderColor: "rgba(255, 0, 127, 0.72)",
                            alignItems: "center",
                            justifyContent: "center",
                          }}
                        >
                          <Sparkles size={46} color="#FF007F" />
                        </View>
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
                      <Text className="text-xs text-pink-200/85 text-center mt-2 leading-5">
                        📍 {scratch.hint.city}
                        {scratch.hint.age ? ` · ${scratch.hint.age}` : ""}
                        {scratch.hint.zodiac_sign
                          ? ` · ${translateProfileOption(scratch.hint.zodiac_sign, lang)}`
                          : ""}
                        {"\n"}
                        {translateProfileOption(scratch.hint.live_vibe, lang)}
                      </Text>
                    </View>
                  )}
                </View>

                {/* LAYER 2 (TOP): SVG MASKED METALLIC GOLD FOIL + CONTINUOUS SHIMMER BEAM */}
                <Animated.View
                  pointerEvents="none"
                  style={[
                    {
                      position: "absolute",
                      top: 0,
                      left: 0,
                      right: 0,
                      bottom: 0,
                      overflow: "hidden",
                    },
                    foilAnimatedStyle,
                  ]}
                >
                  <Svg
                    width={cardWidth}
                    height={cardHeight}
                    viewBox={`0 0 ${cardWidth} ${cardHeight}`}
                  >
                    <Defs>
                      <LinearGradient id="goldFoil" x1="0%" y1="0%" x2="100%" y2="100%">
                        <Stop offset="0%" stopColor="#fef08a" />
                        <Stop offset="20%" stopColor="#d97706" />
                        <Stop offset="46%" stopColor="#fde047" />
                        <Stop offset="70%" stopColor="#b45309" />
                        <Stop offset="88%" stopColor="#f59e0b" />
                        <Stop offset="100%" stopColor="#fef08a" />
                      </LinearGradient>
                      <LinearGradient id="foilSheen" x1="0%" y1="100%" x2="100%" y2="0%">
                        <Stop offset="0%" stopColor="#ffffff" stopOpacity="0" />
                        <Stop offset="42%" stopColor="#ffffff" stopOpacity="0.32" />
                        <Stop offset="54%" stopColor="#ffffff" stopOpacity="0.06" />
                        <Stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
                      </LinearGradient>
                      <Mask id="scratchMask">
                        <Rect x="0" y="0" width={cardWidth} height={cardHeight} fill="#ffffff" />
                        {paths.map((d, i) => (
                          <Path
                            key={i}
                            d={d}
                            stroke="#000000"
                            strokeWidth={brushRadius * 2}
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            fill="none"
                          />
                        ))}
                      </Mask>
                    </Defs>

                    <G mask="url(#scratchMask)">
                      <Rect x="0" y="0" width={cardWidth} height={cardHeight} fill="url(#goldFoil)" />
                      <Rect x="0" y="0" width={cardWidth} height={cardHeight} fill="url(#foilSheen)" />

                      {/* Brushed Metallic Diagonal Texture */}
                      {Array.from({ length: 12 }).map((_, idx) => {
                        const offset = idx * 52 - 90;
                        return (
                          <Line
                            key={`foil-line-${idx}`}
                            x1={offset}
                            y1={0}
                            x2={offset + cardHeight * 0.62}
                            y2={cardHeight}
                            stroke="rgba(255, 255, 255, 0.14)"
                            strokeWidth={idx % 2 === 0 ? 11 : 4}
                          />
                        );
                      })}

                      {/* Decorative Inner Gold Ticket Frame */}
                      <Rect
                        x={16}
                        y={16}
                        width={cardWidth - 32}
                        height={cardHeight - 32}
                        rx={20}
                        fill="none"
                        stroke="rgba(69, 26, 3, 0.28)"
                        strokeWidth={1.5}
                        strokeDasharray="8 6"
                      />

                      {/* Center Medallion & Prompt */}
                      <Circle
                        cx={cardWidth * 0.5}
                        cy={cardHeight * 0.42}
                        r={62}
                        fill="rgba(120, 53, 15, 0.24)"
                        stroke="rgba(255, 255, 255, 0.62)"
                        strokeWidth={2}
                        strokeDasharray="6 6"
                      />
                      <SvgText
                        x={cardWidth * 0.5}
                        y={cardHeight * 0.445}
                        fontSize="38"
                        textAnchor="middle"
                      >
                        🎟️
                      </SvgText>
                      <SvgText
                        x={cardWidth * 0.5}
                        y={cardHeight * 0.61}
                        fontSize="17"
                        fontWeight="900"
                        fill="#451a03"
                        textAnchor="middle"
                      >
                        {isTr ? "PARMAĞINLA KAZI & KEŞFET" : "RUB TO UNCOVER MATCH"}
                      </SvgText>
                      <SvgText
                        x={cardWidth * 0.5}
                        y={cardHeight * 0.67}
                        fontSize="12"
                        fontWeight="700"
                        fill="rgba(69, 26, 3, 0.8)"
                        textAnchor="middle"
                      >
                        {isTr
                          ? "Altındaki gerçek fotoğrafı ortaya çıkar ✨"
                          : "Reveal the real photo underneath ✨"}
                      </SvgText>
                    </G>
                  </Svg>

                  {/* Continuous Animated Metallic Light Shimmer Beam */}
                  <Animated.View
                    pointerEvents="none"
                    style={[
                      {
                        position: "absolute",
                        top: -cardHeight * 0.2,
                        left: 0,
                        width: 96,
                        height: cardHeight * 1.45,
                        backgroundColor: `rgba(255, 255, 255, ${shimmerDynamicOpacity.toFixed(2)})`,
                      },
                      shimmerStyle,
                    ]}
                  />
                </Animated.View>

                {/* LAYER 3: ANIMATED SPARKLING GOLD/PINK DUST PARTICLES */}
                {sparks.map((s) => (
                  <DustSpark key={s.id} particle={s} />
                ))}

                {/* LAYER 4: 60FPS GLOWING GOLDEN COIN FOLLOWER */}
                <Animated.View
                  pointerEvents="none"
                  style={[
                    {
                      position: "absolute",
                      top: 0,
                      left: 0,
                      width: 52,
                      height: 52,
                      borderRadius: 26,
                      borderWidth: 2.5,
                      borderColor: "#fef9c3",
                      backgroundColor: "rgba(251, 191, 36, 0.42)",
                      shadowColor: "#fde047",
                      shadowOpacity: 0.95,
                      shadowRadius: 14,
                      alignItems: "center",
                      justifyContent: "center",
                    },
                    coinFollowerStyle,
                  ]}
                >
                  <Text style={{ fontSize: 18 }}>✨</Text>
                </Animated.View>
              </Animated.View>
            </View>
          </GestureDetector>

          {/* Slim Bottom Auto-Reveal Pill */}
          <ScaleButton
            onPress={() => void triggerReveal()}
            disabled={revealing}
            style={{ width: cardWidth }}
            className="h-12 flex-row items-center justify-center gap-2 rounded-2xl border border-amber-400/45 bg-amber-500/15 px-5"
          >
            {revealing ? (
              <AppLoader size="xs" accentColor="#fbbf24" />
            ) : (
              <>
                <Sparkles size={15} color="#fde68a" />
                <Text className="text-xs font-black text-amber-200">
                  {isTr ? "Kalanını Otomatik Aç" : "Auto-Reveal Remaining"}
                </Text>
              </>
            )}
          </ScaleButton>
        </View>
      ) : target ? (
        /* ================================================================
           REVEALED STATE — ALWAYS SCROLLABLE SCROLLVIEW (scrollEnabled={true})
           Photo is NOT wrapped in Pressable so vertical scroll NEVER fights touch!
           ================================================================ */
        <View style={{ flex: 1, position: "relative" }}>
          <ScrollView
            style={{ flex: 1 }}
            scrollEnabled={true}
            bounces={true}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{
              paddingHorizontal: 14,
              paddingTop: 14,
              paddingBottom: Math.max(insets.bottom + 36, 48),
              alignItems: "center",
              gap: 14,
            }}
          >
            <Animated.View
              style={[
                {
                  width: cardWidth,
                  shadowColor: "#FF007F",
                  shadowOpacity: 0.24,
                  shadowRadius: 22,
                  elevation: 10,
                },
                revealedCardAnimatedStyle,
              ]}
              className="rounded-3xl border border-pink-500/50 bg-zinc-900 overflow-hidden"
            >
              {/* Photo Container — NOT a Pressable so dragging always scrolls! */}
              <View
                style={{ height: Math.round(cardWidth * 1.04) }}
                className="w-full bg-zinc-800 relative"
              >
                {targetPhotoUri ? (
                  <Image
                    source={{ uri: targetPhotoUri }}
                    style={{ width: "100%", height: "100%" }}
                    resizeMode="cover"
                  />
                ) : (
                  <View className="flex-1 items-center justify-center bg-zinc-900">
                    <Sparkles size={42} color="#FF007F" />
                  </View>
                )}

                {/* Top Overlay Bar: Mystery Revealed Pill + Compact Corner Tap Chip */}
                <View
                  style={{
                    position: "absolute",
                    top: 12,
                    left: 12,
                    right: 12,
                  }}
                  className="flex-row items-center justify-between gap-2"
                >
                  <View className="flex-row items-center gap-1.5 rounded-full bg-zinc-950/75 border border-amber-400/55 px-3 py-1.5">
                    <Sparkles size={12} color="#fde047" />
                    <Text className="text-[10px] font-black text-amber-200 uppercase tracking-wider">
                      {isTr ? "Günün Eşleşmesi" : "Daily Match"}
                    </Text>
                  </View>

                  <Pressable
                    onPress={() => router.push(`/profile/${target.id}` as any)}
                    hitSlop={8}
                    className="flex-row items-center gap-1 rounded-full bg-zinc-950/80 border border-white/25 px-3 py-1.5 active:bg-zinc-800"
                  >
                    <UserIcon size={12} color="#ffffff" />
                    <Text className="text-[11px] font-black text-white">
                      {isTr ? "Profili Gör" : "Profile"}
                    </Text>
                    <ArrowUpRight size={12} color="#f472b6" />
                  </Pressable>
                </View>

                {/* Smooth Bottom SVG Scrim + Identity Overlay */}
                <View
                  pointerEvents="none"
                  style={{
                    position: "absolute",
                    left: 0,
                    right: 0,
                    bottom: 0,
                    height: 152,
                  }}
                >
                  <Svg width={cardWidth} height={152} viewBox={`0 0 ${cardWidth} 152`}>
                    <Defs>
                      <LinearGradient id="revealScrim" x1="0" y1="0" x2="0" y2="1">
                        <Stop offset="0%" stopColor="#09090b" stopOpacity="0" />
                        <Stop offset="48%" stopColor="#09090b" stopOpacity="0.72" />
                        <Stop offset="100%" stopColor="#09090b" stopOpacity="0.96" />
                      </LinearGradient>
                    </Defs>
                    <Rect x="0" y="0" width={cardWidth} height={152} fill="url(#revealScrim)" />
                  </Svg>
                </View>

                <View
                  pointerEvents="none"
                  style={{
                    position: "absolute",
                    left: 0,
                    right: 0,
                    bottom: 0,
                    paddingHorizontal: 16,
                    paddingBottom: 16,
                  }}
                >
                  <View className="flex-row items-center gap-1.5 flex-wrap">
                    <Text className="text-2xl font-black text-white">
                      {target.name}
                      {target.age ? `, ${target.age}` : ""}
                    </Text>
                    {target.is_verified ? <BadgeCheck size={19} color="#38bdf8" /> : null}
                  </View>

                  <View className="flex-row items-center gap-2 mt-1.5 flex-wrap">
                    <View className="flex-row items-center gap-1 rounded-full bg-zinc-950/75 border border-white/15 px-2.5 py-1">
                      <MapPin size={12} color="#FF007F" />
                      <Text className="text-xs font-bold text-zinc-200">
                        {target.city || "İstanbul"}
                      </Text>
                    </View>
                    <View className="flex-row items-center gap-1 rounded-full bg-violet-600/35 border border-violet-400/60 px-2.5 py-1">
                      <Sparkles size={11} color="#ddd6fe" />
                      <Text className="text-[11px] font-black text-violet-100">
                        %{compat.score} {isTr ? "Vibe Uyumu" : "Vibe Match"}
                      </Text>
                    </View>
                  </View>
                </View>
              </View>

              {/* Rich Details Body */}
              <View className="p-4 gap-3.5">
                {/* Live Vibe, Zodiac, Looking For Chips */}
                {target.live_vibe || target.looking_for || targetZodiac ? (
                  <View className="flex-row flex-wrap gap-2">
                    {target.live_vibe ? (
                      <View className="flex-row items-center gap-1 rounded-full bg-pink-500/15 border border-pink-500/35 px-3 py-1">
                        <Text className="text-[11px] font-bold text-pink-200">
                          {translateProfileOption(target.live_vibe, lang)}
                        </Text>
                      </View>
                    ) : null}
                    {targetZodiac ? (
                      <View className="flex-row items-center gap-1 rounded-full bg-amber-500/15 border border-amber-400/35 px-3 py-1">
                        <Star size={11} color="#fde047" />
                        <Text className="text-[11px] font-bold text-amber-200">
                          {translateProfileOption(targetZodiac, lang)}
                        </Text>
                      </View>
                    ) : null}
                    {target.looking_for ? (
                      <View className="flex-row items-center gap-1 rounded-full bg-sky-500/15 border border-sky-400/35 px-3 py-1">
                        <Heart size={11} color="#7dd3fc" />
                        <Text className="text-[11px] font-bold text-sky-200">
                          {translateProfileOption(target.looking_for, lang)}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                ) : null}

                {/* Shared Interests / Lifestyle Tags */}
                {displayInterests.length > 0 ? (
                  <View className="gap-1.5">
                    <Text className="text-[10px] font-black uppercase tracking-widest text-zinc-400">
                      {compat.sharedInterests.length > 0
                        ? isTr
                          ? "✨ Ortak İlgi Alanları"
                          : "✨ Shared Interests"
                        : isTr
                          ? "Yaşam Tarzı & İlgi Alanları"
                          : "Lifestyle & Interests"}
                    </Text>
                    <View className="flex-row flex-wrap gap-1.5">
                      {displayInterests.map((tag) => (
                        <View
                          key={tag}
                          className={`rounded-full px-2.5 py-1 border ${
                            compat.sharedInterests.length > 0
                              ? "bg-violet-500/20 border-violet-400/45"
                              : "bg-zinc-950 border-zinc-800"
                          }`}
                        >
                          <Text
                            className={`text-[11px] font-bold ${
                              compat.sharedInterests.length > 0
                                ? "text-violet-200"
                                : "text-zinc-300"
                            }`}
                          >
                            {translateProfileOption(tag, lang)}
                          </Text>
                        </View>
                      ))}
                    </View>
                  </View>
                ) : null}

                {/* Bio */}
                {target.bio ? (
                  <View className="rounded-2xl bg-zinc-950/90 border border-zinc-800/80 p-3.5">
                    <Text className="text-xs text-zinc-200 leading-5">{target.bio}</Text>
                  </View>
                ) : null}

                {/* Actions */}
                {scratch.matched_action === "skip" ? (
                  <Animated.View
                    entering={FadeIn.duration(260)}
                    className="rounded-2xl bg-zinc-950 border border-zinc-800 p-4 items-center gap-2.5"
                  >
                    <Text className="text-xs font-bold text-zinc-400 text-center">
                      {isTr
                        ? "Bugünkü kartı geçtin. Yarın yeni bir sürpriz seni bekliyor! 🎟️"
                        : "You skipped today's card. Come back tomorrow for a new one! 🎟️"}
                    </Text>
                    <ScaleButton
                      onPress={() => router.push(`/profile/${target.id}` as any)}
                      className="h-10 flex-row items-center justify-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900 px-4"
                    >
                      <UserIcon size={14} color="#e4e4e7" />
                      <Text className="text-xs font-bold text-zinc-200">
                        {isTr ? "Profili Gör" : "View Profile"}
                      </Text>
                    </ScaleButton>
                  </Animated.View>
                ) : (
                  <View className="gap-2.5 pt-1">
                    {/* Primary Match & Chat CTA */}
                    <ScaleButton
                      onPress={() => void handleConnectAndChat()}
                      disabled={connecting}
                      className="w-full h-14 flex-row items-center justify-center gap-2 rounded-2xl bg-[#FF007F] px-4"
                      style={{
                        shadowColor: "#FF007F",
                        shadowOpacity: 0.4,
                        shadowRadius: 14,
                        elevation: 6,
                      }}
                    >
                      {connecting ? (
                        <AppLoader size="xs" accentColor="#ffffff" />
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
                    </ScaleButton>

                    {/* Secondary Action Row */}
                    <View className="flex-row gap-2.5">
                      <ScaleButton
                        onPress={() => router.push(`/profile/${target.id}` as any)}
                        style={{ flex: 1 }}
                        className="h-12 flex-row items-center justify-center gap-1.5 rounded-2xl border border-zinc-700 bg-zinc-950 px-3"
                      >
                        <UserIcon size={15} color="#ffffff" />
                        <Text className="text-xs font-black text-white">
                          {isTr ? "Profili Gör" : "View Profile"}
                        </Text>
                      </ScaleButton>

                      {!scratch.thread_id ? (
                        <ScaleButton
                          onPress={() => void handleSkip()}
                          style={{ flex: 1 }}
                          className="h-12 flex-row items-center justify-center gap-1.5 rounded-2xl border border-zinc-800 bg-zinc-950 px-3"
                        >
                          <X size={15} color="#a1a1aa" />
                          <Text className="text-xs font-bold text-zinc-400">
                            {isTr ? "Bugünlük Geç" : "Skip Today"}
                          </Text>
                        </ScaleButton>
                      ) : null}
                    </View>
                  </View>
                )}
              </View>
            </Animated.View>
          </ScrollView>

          {/* Celebratory Confetti/Spark Burst Overlay */}
          {showCelebration ? (
            <CelebrationBurst width={screenWidth} height={screenHeight * 0.72} />
          ) : null}
        </View>
      ) : null}
    </SafeAreaView>
  );
}
