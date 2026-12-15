import React, { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import Svg, { Defs, LinearGradient, Path, Stop, Circle } from "react-native-svg";

export type FlightOverlayPhase = "idle" | "zoomout" | "flying" | "landing";

export type FlightOverlayState = {
  id: number;
  phase: FlightOverlayPhase;
  bearingDeg: number; // 0 = North (up), 90 = East (right), 180 = South, 270 = West
  isShort: boolean;
  flightDurationMs: number;
};

type Props = {
  flight: FlightOverlayState | null;
};

/**
 * Sinematik harita uçuşu sırasında ekran üzerinde rotaya göre açılanmış
 * uçak ikonu, iz/kuyruk parıltısı ve hafif ölçeklenme efektini çizer.
 */
export function MapFlightOverlay({ flight }: Props) {
  const planeOpacity = useSharedValue(0);
  const planeScale = useSharedValue(0.6);
  const travelOffset = useSharedValue(-38);
  const bankAngle = useSharedValue(0);
  const trailOpacity = useSharedValue(0);
  const glowPulse = useSharedValue(1);
  const globeRingOpacity = useSharedValue(0);
  const globeRingScale = useSharedValue(0.85);

  const flightId = flight?.id ?? 0;
  const phase = flight?.phase ?? "idle";
  const bearingDeg = flight?.bearingDeg ?? 45;
  const isShort = flight?.isShort ?? false;
  const flightDurationMs = flight?.flightDurationMs ?? 1500;

  useEffect(() => {
    cancelAnimation(planeOpacity);
    cancelAnimation(planeScale);
    cancelAnimation(travelOffset);
    cancelAnimation(bankAngle);
    cancelAnimation(trailOpacity);
    cancelAnimation(glowPulse);
    cancelAnimation(globeRingOpacity);
    cancelAnimation(globeRingScale);

    if (!flight || phase === "idle") {
      planeOpacity.value = withTiming(0, { duration: 160 });
      trailOpacity.value = withTiming(0, { duration: 140 });
      globeRingOpacity.value = withTiming(0, { duration: 180 });
      return;
    }

    if (phase === "zoomout") {
      // 1. Aşama: Uzaklaşma ve dünya dönüşü — hafif atmosfer/yörünge halkası görünür
      planeOpacity.value = 0;
      planeScale.value = 0.55;
      travelOffset.value = isShort ? -22 : -46;
      globeRingOpacity.value = withTiming(0.75, { duration: 350, easing: Easing.out(Easing.quad) });
      globeRingScale.value = withSequence(
        withTiming(1.12, { duration: 480, easing: Easing.out(Easing.cubic) }),
        withTiming(0.95, { duration: 360, easing: Easing.inOut(Easing.quad) })
      );
      return;
    }

    if (phase === "flying") {
      // 2. Aşama: Uçuş — uçak rotaya yönelir, yükselip süzülür, kuyruk parıltısı bırakır
      globeRingOpacity.value = withTiming(0, { duration: 280 });

      const climbMs = Math.round(flightDurationMs * 0.36);
      const cruiseMs = Math.round(flightDurationMs * 0.38);
      const descendMs = Math.max(220, flightDurationMs - climbMs - cruiseMs);

      planeOpacity.value = withSequence(
        withTiming(1, { duration: isShort ? 140 : 240, easing: Easing.out(Easing.cubic) }),
        withDelay(
          Math.max(120, flightDurationMs - (isShort ? 340 : 520)),
          withTiming(0.95, { duration: 120 })
        )
      );

      planeScale.value = withSequence(
        withTiming(isShort ? 1.12 : 1.32, { duration: climbMs, easing: Easing.out(Easing.cubic) }),
        withTiming(isShort ? 1.04 : 1.18, { duration: cruiseMs, easing: Easing.inOut(Easing.sin) }),
        withTiming(0.82, { duration: descendMs, easing: Easing.in(Easing.quad) })
      );

      travelOffset.value = withTiming(isShort ? 16 : 36, {
        duration: flightDurationMs,
        easing: Easing.inOut(Easing.cubic),
      });

      bankAngle.value = withSequence(
        withTiming(-7, { duration: Math.round(flightDurationMs * 0.3), easing: Easing.inOut(Easing.sin) }),
        withTiming(6, { duration: Math.round(flightDurationMs * 0.4), easing: Easing.inOut(Easing.sin) }),
        withTiming(0, { duration: Math.round(flightDurationMs * 0.3), easing: Easing.out(Easing.quad) })
      );

      trailOpacity.value = withSequence(
        withTiming(0.95, { duration: 240 }),
        withDelay(Math.max(100, flightDurationMs - 480), withTiming(0.25, { duration: 240 }))
      );

      glowPulse.value = withRepeat(
        withSequence(
          withTiming(1.18, { duration: 280, easing: Easing.inOut(Easing.sin) }),
          withTiming(0.92, { duration: 280, easing: Easing.inOut(Easing.sin) })
        ),
        -1,
        true
      );
      return;
    }

    if (phase === "landing") {
      // 3. Aşama: İniş — uçak yumuşakça küçülüp kaybolur
      globeRingOpacity.value = withTiming(0, { duration: 160 });
      trailOpacity.value = withTiming(0, { duration: 220, easing: Easing.out(Easing.quad) });
      planeOpacity.value = withTiming(0, { duration: 300, easing: Easing.out(Easing.cubic) });
      planeScale.value = withTiming(0.45, { duration: 300, easing: Easing.in(Easing.quad) });
    }
  }, [
    flight,
    flightId,
    phase,
    isShort,
    flightDurationMs,
    planeOpacity,
    planeScale,
    travelOffset,
    bankAngle,
    trailOpacity,
    glowPulse,
    globeRingOpacity,
    globeRingScale,
  ]);

  const globeRingStyle = useAnimatedStyle(() => ({
    opacity: globeRingOpacity.value,
    transform: [{ scale: globeRingScale.value }],
  }));

  const planeContainerStyle = useAnimatedStyle(() => ({
    opacity: planeOpacity.value,
    transform: [
      { rotate: `${bearingDeg}deg` },
      { translateY: -travelOffset.value },
      { rotate: `${bankAngle.value}deg` },
      { scale: planeScale.value },
    ],
  }));

  const trailStyle = useAnimatedStyle(() => ({
    opacity: trailOpacity.value,
  }));

  const glowStyle = useAnimatedStyle(() => ({
    transform: [{ scale: glowPulse.value }],
  }));

  if (!flight || phase === "idle") return null;

  return (
    <View pointerEvents="none" style={styles.overlay}>
      {/* 1. Aşama: Dünya görünümü yörünge halkası */}
      <Animated.View style={[styles.globeRing, globeRingStyle]} />

      {/* 2. & 3. Aşama: Yönlü Uçak + Parıltı + Kuyruk İzi */}
      <Animated.View style={[styles.planeRig, planeContainerStyle]}>
        {/* Arka parıltı halesi */}
        <Animated.View style={[styles.glowHalo, glowStyle]} />

        {/* İkiz Neon Jet Kuyruk İzi */}
        <Animated.View style={[styles.contrailWrap, trailStyle]}>
          <Svg width={68} height={96} viewBox="0 0 68 96">
            <Defs>
              <LinearGradient id="trailPink" x1="0%" y1="0%" x2="0%" y2="100%">
                <Stop offset="0%" stopColor="#FF007F" stopOpacity="0.92" />
                <Stop offset="45%" stopColor="#a855f7" stopOpacity="0.5" />
                <Stop offset="100%" stopColor="#38bdf8" stopOpacity="0" />
              </LinearGradient>
              <LinearGradient id="trailCore" x1="0%" y1="0%" x2="0%" y2="100%">
                <Stop offset="0%" stopColor="#ffffff" stopOpacity="0.9" />
                <Stop offset="55%" stopColor="#f472b6" stopOpacity="0.35" />
                <Stop offset="100%" stopColor="#FF007F" stopOpacity="0" />
              </LinearGradient>
            </Defs>
            {/* Kanat ucu izleri */}
            <Path d="M 18 4 Q 16 46 12 92" stroke="url(#trailPink)" strokeWidth="2.4" strokeLinecap="round" fill="none" />
            <Path d="M 50 4 Q 52 46 56 92" stroke="url(#trailPink)" strokeWidth="2.4" strokeLinecap="round" fill="none" />
            {/* Merkez jet izi */}
            <Path d="M 34 2 L 34 78" stroke="url(#trailCore)" strokeWidth="4.5" strokeLinecap="round" fill="none" />
            {/* Uçuş parıltı noktaları */}
            <Circle cx="24" cy="34" r="2" fill="#fde68a" opacity="0.85" />
            <Circle cx="44" cy="48" r="1.8" fill="#f9a8d4" opacity="0.8" />
            <Circle cx="34" cy="60" r="2.2" fill="#38bdf8" opacity="0.7" />
          </Svg>
        </Animated.View>

        {/* Yukarı (Kuzey = 0°) bakan şık vektörel uçak ikonu */}
        <Svg width={54} height={54} viewBox="0 0 64 64" style={styles.planeSvg}>
          <Defs>
            <LinearGradient id="planeBody" x1="0%" y1="0%" x2="100%" y2="100%">
              <Stop offset="0%" stopColor="#ffffff" />
              <Stop offset="55%" stopColor="#fce7f3" />
              <Stop offset="100%" stopColor="#f472b6" />
            </LinearGradient>
          </Defs>
          {/* Uçak gölgesi */}
          <Path
            d="M32 7 C34.6 7 36.2 10.6 36.4 16.5 L36.6 25.5 L55.5 36.8 C57 37.7 57.4 39.6 56.4 41.1 C55.6 42.3 54 42.7 52.6 42.2 L36.6 36.8 L36.2 48.2 L43.4 53.3 C44.4 54 44.6 55.4 43.9 56.4 C43.3 57.2 42.2 57.5 41.2 57.2 L32 54.4 L22.8 57.2 C21.8 57.5 20.7 57.2 20.1 56.4 C19.4 55.4 19.6 54 20.6 53.3 L27.8 48.2 L27.4 36.8 L11.4 42.2 C10 42.7 8.4 42.3 7.6 41.1 C6.6 39.6 7 37.7 8.5 36.8 L27.4 25.5 L27.6 16.5 C27.8 10.6 29.4 7 32 7 Z"
            fill="rgba(9, 9, 11, 0.55)"
            transform="translate(2, 4)"
          />
          {/* Ana Uçak Gövdesi */}
          <Path
            d="M32 6 C34.6 6 36.2 9.6 36.4 15.5 L36.6 24.5 L55.5 35.8 C57 36.7 57.4 38.6 56.4 40.1 C55.6 41.3 54 41.7 52.6 41.2 L36.6 35.8 L36.2 47.2 L43.4 52.3 C44.4 53 44.6 54.4 43.9 55.4 C43.3 56.2 42.2 56.5 41.2 56.2 L32 53.4 L22.8 56.2 C21.8 56.5 20.7 56.2 20.1 55.4 C19.4 54.4 19.6 53 20.6 52.3 L27.8 47.2 L27.4 35.8 L11.4 41.2 C10 41.7 8.4 41.3 7.6 40.1 C6.6 38.6 7 36.7 8.5 35.8 L27.4 24.5 L27.6 15.5 C27.8 9.6 29.4 6 32 6 Z"
            fill="url(#planeBody)"
            stroke="#FF007F"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          {/* Kokpit vurgusu */}
          <Path
            d="M32 12 C33.1 12 33.8 13.7 33.8 16.2 L30.2 16.2 C30.2 13.7 30.9 12 32 12 Z"
            fill="#38bdf8"
          />
        </Svg>
      </Animated.View>
    </View>
  );
}

export function computeFlightBearingDeg(
  fromLat: number,
  fromLng: number,
  toLat: number,
  toLng: number
): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const toDeg = (r: number) => (r * 180) / Math.PI;
  const dLat = toLat - fromLat;
  const dLng = toLng - fromLng;
  if (Math.abs(dLat) < 1e-6 && Math.abs(dLng) < 1e-6) return 35; // Varsayılan zarif kuzeydoğu açısı
  const phi1 = toRad(fromLat);
  const phi2 = toRad(toLat);
  const lam = toRad(toLng - fromLng);
  const y = Math.sin(lam) * Math.cos(phi2);
  const x = Math.cos(phi1) * Math.sin(phi2) - Math.sin(phi1) * Math.cos(phi2) * Math.cos(lam);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

export function haversineKmMap(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

const styles = StyleSheet.create({
  overlay: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: "center",
    justifyContent: "center",
    zIndex: 35,
  },
  globeRing: {
    position: "absolute",
    width: 170,
    height: 170,
    borderRadius: 85,
    borderWidth: 1.5,
    borderColor: "rgba(167, 139, 250, 0.45)",
    backgroundColor: "rgba(167, 139, 250, 0.06)",
    borderStyle: "dashed",
  },
  planeRig: {
    alignItems: "center",
    justifyContent: "center",
  },
  glowHalo: {
    position: "absolute",
    width: 78,
    height: 78,
    borderRadius: 39,
    backgroundColor: "rgba(255, 0, 127, 0.24)",
  },
  contrailWrap: {
    position: "absolute",
    top: 26,
    alignItems: "center",
  },
  planeSvg: {
    zIndex: 2,
  },
});
