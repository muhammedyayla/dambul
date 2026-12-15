import React, { useCallback, useEffect, useId, useMemo, useState } from "react";
import {
  View,
  Text,
  ScrollView,
  Image,
  Pressable,
  Alert,
  Modal,
  Platform,
  useWindowDimensions,
} from "react-native";
import * as Haptics from "expo-haptics";
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import Svg, {
  Circle,
  Defs,
  LinearGradient,
  Rect,
  Stop,
} from "react-native-svg";
import {
  MapPin,
  Sparkles,
  Wine,
  Cigarette,
  MessageSquare,
  Compass,
  GraduationCap,
  PawPrint,
  Smile,
  Globe,
  Ban,
  Flag,
  Check,
  X,
  Heart,
  BadgeCheck,
  Zap,
  Dna,
} from "lucide-react-native";
import { apiPost } from "../api";
import { useUser } from "../context/UserContext";
import { useI18n } from "../i18n";
import { translateProfileOption } from "../i18n/profileOptionTranslations";
import { optimizeImageUrl } from "../lib/imageUrl";
import {
  computeVibeCompatibility,
  getZodiacElementLabel,
} from "../lib/vibeCompatibility";
import { VibeRadarChart } from "./VibeRadarChart";
import { AppLoader } from "./AppLoader";
import {
  AnimatedProgressBar,
  FadeSlideIn,
  GlowPulseBadge,
  SpringPressable,
} from "./MotionPrimitives";

export type ProfileDetailUser = {
  id: string;
  name: string;
  avatar_url: string | null;
  city: string | null;
  age: number | null;
  bio: string | null;
  height?: number | null;
  distance_km?: number | null;
  photos?: string[] | null;
  first_photo?: string | null;
  languages?: string[] | null;
  looking_for?: string | null;
  live_vibe?: string | null;
  personality_type?: string | null;
  alcohol_habit?: string | null;
  smoking_habit?: string | null;
  education_level?: string | null;
  family_plans?: string | null;
  communication_style?: string | null;
  pets?: string | null;
  zodiac_sign?: string | null;
  lifestyle_tags?: string[] | null;
  favorite_activities?: string[] | null;
  sports?: string[] | null;
  personality_humor?: number;
  personality_energy?: number;
  personality_lifestyle?: number;
  personality_first_step?: number;
  personality_love_language?: number;
  personality_weekend?: number;
  existing_vote?: "like" | "pass" | null;
  is_verified?: boolean;
  last_active_at?: string | null;
  active_responder?: boolean;
  crossing?: {
    count?: number;
    crossing_count?: number;
    last_location_name: string | null;
    spots?: Array<{ location_name: string; crossed_at: string; lat?: number; lng?: number }>;
    last_crossed_at?: string | null;
  } | null;
  free_now_until?: string | null;
  free_now_activity?: string | null;
};

export type ProfileDetailViewProps = {
  user: ProfileDetailUser;
  onBlockSuccess?: () => void;
  onReportSuccess?: () => void;
  existingVote?: "like" | "pass" | null;
  onReVote?: (type: "like" | "pass") => void;
  contentPaddingBottom?: number;
  scrollEnabled?: boolean;
  isPreview?: boolean;
};

function normalizeMatch(val: string | null | undefined): string {
  return (val || "")
    .toLocaleLowerCase("tr-TR")
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, "")
    .split("(")[0]
    .replace(/\s+/g, " ")
    .trim();
}

export const ProfileDetailView = React.memo(function ProfileDetailView({
  user,
  onBlockSuccess,
  onReportSuccess,
  existingVote,
  onReVote,
  contentPaddingBottom = 110,
  scrollEnabled = true,
  isPreview = false,
}: ProfileDetailViewProps) {
  const { user: currentUser, showToast } = useUser();
  const { t, lang } = useI18n();
  const { height: winHeight } = useWindowDimensions();
  const rawUid = useId();
  const svgUid = rawUid.replace(/[^a-zA-Z0-9_-]/g, "");

  const photoHeight = Math.max(460, Math.min(520, Math.round(winHeight * 0.56)));

  const compatibility = useMemo(
    () => computeVibeCompatibility(currentUser, user),
    [currentUser, user]
  );

  // Normalized lookup sets for glowing ✨ shared highlights across sections
  const sharedSets = useMemo(() => {
    const langs = new Set((currentUser?.languages || []).map(normalizeMatch));
    const lifestyle = new Set((currentUser?.lifestyle_tags || []).map(normalizeMatch));
    const activities = new Set((currentUser?.favorite_activities || []).map(normalizeMatch));
    const sports = new Set((currentUser?.sports || []).map(normalizeMatch));
    return {
      langs,
      lifestyle,
      activities,
      sports,
      lookingFor: normalizeMatch(currentUser?.looking_for),
      alcohol: normalizeMatch(currentUser?.alcohol_habit),
      smoking: normalizeMatch(currentUser?.smoking_habit),
      communication: normalizeMatch(currentUser?.communication_style),
      pets: normalizeMatch(currentUser?.pets),
      zodiac: normalizeMatch(currentUser?.zodiac_sign),
    };
  }, [currentUser]);

  const isRecentlyActive = useMemo(() => {
    if (!user.last_active_at) return false;
    const diffMs = Date.now() - new Date(user.last_active_at).getTime();
    return diffMs >= 0 && diffMs < 24 * 60 * 60 * 1000;
  }, [user.last_active_at]);

  const isFreeNow = useMemo(() => {
    if (!user.free_now_until) return false;
    return new Date(user.free_now_until).getTime() > Date.now();
  }, [user.free_now_until]);

  // Fix backend mismatch: support both crossing.count and crossing.crossing_count
  const crossingCount = useMemo(() => {
    if (!user.crossing) return 0;
    return Number(user.crossing.count ?? user.crossing.crossing_count ?? 0);
  }, [user.crossing]);

  const reportReasons = useMemo(
    () => [
      t("profile.reportReason1"),
      t("profile.reportReason2"),
      t("profile.reportReason3"),
      t("profile.reportReason4"),
      t("profile.reportReason5"),
      t("profile.reportReason6"),
    ],
    [t]
  );

  const [photoIndex, setPhotoIndex] = useState(0);
  const [prevPhotoUri, setPrevPhotoUri] = useState<string | null>(null);
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [selectedReason, setSelectedReason] = useState(reportReasons[0]);
  const [submittingReport, setSubmittingReport] = useState(false);

  // Reanimated values for smooth directional photo switching & subtle edge tap feedback
  const photoTranslateX = useSharedValue(0);
  const photoOpacity = useSharedValue(1);
  const photoScale = useSharedValue(1);
  const leftEdgeFlash = useSharedValue(0);
  const rightEdgeFlash = useSharedValue(0);

  const userPhotos = useMemo(() => {
    const raw =
      user.photos && user.photos.length > 0
        ? user.photos
        : user.first_photo
          ? [user.first_photo]
          : user.avatar_url
            ? [user.avatar_url]
            : ["https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=600"];
    return raw.map((url) => optimizeImageUrl(url, "detail") || url);
  }, [user.photos, user.first_photo, user.avatar_url]);

  const safePhotoIndex = Math.min(photoIndex, Math.max(0, userPhotos.length - 1));
  const activePhoto = userPhotos[safePhotoIndex] || userPhotos[0];

  // Reset gallery cleanly when user changes
  useEffect(() => {
    setPhotoIndex(0);
    setPrevPhotoUri(null);
    cancelAnimation(photoTranslateX);
    cancelAnimation(photoOpacity);
    cancelAnimation(photoScale);
    photoTranslateX.value = 0;
    photoOpacity.value = 1;
    photoScale.value = 1;
  }, [user.id, photoTranslateX, photoOpacity, photoScale]);

  useEffect(() => {
    setSelectedReason(reportReasons[0]);
  }, [reportReasons]);

  // Prefetch next & previous photo for instant zero-lag switching
  useEffect(() => {
    if (isPreview || userPhotos.length <= 1) return;
    const nextIdx = (safePhotoIndex + 1) % userPhotos.length;
    const prevIdx = (safePhotoIndex - 1 + userPhotos.length) % userPhotos.length;
    for (const idx of [nextIdx, prevIdx]) {
      const uri = userPhotos[idx];
      if (uri) Image.prefetch(uri).catch(() => undefined);
    }
  }, [safePhotoIndex, userPhotos, isPreview]);

  const switchToPhoto = useCallback(
    (nextIdx: number, direction: 1 | -1) => {
      if (userPhotos.length <= 1 || nextIdx === safePhotoIndex) return;
      setPrevPhotoUri(activePhoto);
      setPhotoIndex(nextIdx);

      cancelAnimation(photoTranslateX);
      cancelAnimation(photoOpacity);
      cancelAnimation(photoScale);

      photoTranslateX.value = direction * 26;
      photoOpacity.value = 0.55;
      photoScale.value = 1.028;

      photoTranslateX.value = withTiming(0, {
        duration: 210,
        easing: Easing.out(Easing.cubic),
      });
      photoOpacity.value = withTiming(1, {
        duration: 190,
        easing: Easing.out(Easing.quad),
      });
      photoScale.value = withTiming(1, {
        duration: 220,
        easing: Easing.out(Easing.cubic),
      });

      const flashVal = direction === 1 ? rightEdgeFlash : leftEdgeFlash;
      cancelAnimation(flashVal);
      flashVal.value = withSequence(
        withTiming(0.24, { duration: 75 }),
        withTiming(0, { duration: 185, easing: Easing.out(Easing.quad) })
      );

      if (Platform.OS !== "web" && currentUser?.vibration_enabled !== false) {
        Haptics.selectionAsync().catch(() => undefined);
      }
    },
    [
      userPhotos.length,
      safePhotoIndex,
      activePhoto,
      photoTranslateX,
      photoOpacity,
      photoScale,
      rightEdgeFlash,
      leftEdgeFlash,
      currentUser?.vibration_enabled,
    ]
  );

  const handleNextPhoto = useCallback(() => {
    if (userPhotos.length <= 1) return;
    const nextIdx = (safePhotoIndex + 1) % userPhotos.length;
    switchToPhoto(nextIdx, 1);
  }, [userPhotos.length, safePhotoIndex, switchToPhoto]);

  const handlePrevPhoto = useCallback(() => {
    if (userPhotos.length <= 1) return;
    const prevIdx = (safePhotoIndex - 1 + userPhotos.length) % userPhotos.length;
    switchToPhoto(prevIdx, -1);
  }, [userPhotos.length, safePhotoIndex, switchToPhoto]);

  const activePhotoStyle = useAnimatedStyle(() => ({
    opacity: photoOpacity.value,
    transform: [{ translateX: photoTranslateX.value }, { scale: photoScale.value }],
  }));

  const leftFlashStyle = useAnimatedStyle(() => ({
    opacity: leftEdgeFlash.value,
  }));

  const rightFlashStyle = useAnimatedStyle(() => ({
    opacity: rightEdgeFlash.value,
  }));

  const performBlock = async () => {
    try {
      await apiPost("/api/blocks", { blocked_user_id: user.id });
      showToast(`${user.name} · ${t("common.done")}`, "info");
      onBlockSuccess?.();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Error", "error");
    }
  };

  const handleBlockUser = () => {
    if (typeof window !== "undefined" && typeof window.confirm === "function") {
      if (window.confirm(`${t("profile.block")}: ${user.name}?`)) {
        void performBlock();
      }
      return;
    }
    Alert.alert(t("profile.block"), `${user.name}?`, [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("profile.block"), style: "destructive", onPress: () => void performBlock() },
    ]);
  };

  const handleSubmitReport = async () => {
    setSubmittingReport(true);
    try {
      await apiPost("/api/reports", {
        target_user_id: user.id,
        reason: selectedReason,
      });
      setReportModalOpen(false);
      showToast(t("common.done"), "success");
      onReportSuccess?.();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Error", "error");
    } finally {
      setSubmittingReport(false);
    }
  };

  // Chemistry Gauge metrics
  const gaugeSize = 64;
  const gaugeStroke = 5;
  const gaugeRadius = (gaugeSize - gaugeStroke * 2) / 2;
  const gaugeCircumference = 2 * Math.PI * gaugeRadius;
  const gaugeDashOffset = gaugeCircumference * (1 - compatibility.score / 100);

  const chemistryHeadline = useMemo(() => {
    if (compatibility.score >= 90) {
      return lang === "tr" ? "Kozmik Çekim!" : "Cosmic Chemistry!";
    }
    if (compatibility.score >= 82) {
      return lang === "tr" ? "Yüksek Kıvılcım" : "Electric Spark";
    }
    if (compatibility.score >= 72) {
      return lang === "tr" ? "Güçlü Uyum" : "Strong Harmony";
    }
    return lang === "tr" ? "Keşfetmeye Değer" : "Worth Exploring";
  }, [compatibility.score, lang]);

  const compareAxes = useMemo(() => {
    if (!currentUser || currentUser.id === user.id) return null;
    return {
      humor: currentUser.personality_humor ?? 50,
      energy: currentUser.personality_energy ?? 50,
      lifestyle: currentUser.personality_lifestyle ?? 50,
      weekend: currentUser.personality_weekend ?? 50,
      loveLanguage: currentUser.personality_love_language ?? 50,
      firstStep: currentUser.personality_first_step ?? 50,
    };
  }, [currentUser, user.id]);

  const bottomGradId = `photoGrad_${svgUid}`;
  const topGradId = `photoTopGrad_${svgUid}`;
  const gaugeGradId = `chemGauge_${svgUid}`;

  const isTr = lang === "tr";

  return (
    <>
      <ScrollView
        style={{ flex: 1 }}
        scrollEnabled={scrollEnabled}
        nestedScrollEnabled
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ padding: 12, paddingBottom: contentPaddingBottom, gap: 14 }}
        bounces={false}
      >
        {/* FİKRİN Mİ DEĞİŞTİ? */}
        {existingVote && onReVote ? (
          <FadeSlideIn delay={0} duration={260} triggerKey={user.id}>
            <View className="p-4 rounded-2xl border border-violet-500/50 bg-violet-950/30">
              <View className="flex-row items-center gap-2 mb-2">
                <Sparkles size={15} color="#c4b5fd" />
                <Text className="text-sm font-black text-white">{t("profile.changedMind")}</Text>
              </View>
              <View className="flex-row items-center justify-center gap-3">
                <SpringPressable
                  onPress={() => onReVote("pass")}
                  haptic="light"
                  className={`flex-1 h-11 flex-row items-center justify-center rounded-xl border ${
                    existingVote === "pass"
                      ? "border-rose-500 bg-rose-950/60"
                      : "border-zinc-800 bg-zinc-900"
                  }`}
                >
                  <X size={16} color="#f43f5e" strokeWidth={2.5} />
                  <Text className="text-xs font-bold text-white ml-2">{t("profile.pass")}</Text>
                </SpringPressable>

                <SpringPressable
                  onPress={() => onReVote("like")}
                  haptic="light"
                  className={`flex-1 h-11 flex-row items-center justify-center rounded-xl border ${
                    existingVote === "like"
                      ? "border-[#FF007F] bg-[#FF007F]/20"
                      : "border-zinc-800 bg-zinc-900"
                  }`}
                >
                  <Heart
                    size={16}
                    color="#FF007F"
                    fill={existingVote === "like" ? "#FF007F" : "none"}
                  />
                  <Text className="text-xs font-bold text-white ml-2">{t("profile.like")}</Text>
                </SpringPressable>
              </View>
            </View>
          </FadeSlideIn>
        ) : null}

        {/* 1. TEMİZ, GENİŞ, DOKUNARAK GEÇİŞLİ FOTOĞRAF GALERİSİ */}
        <View
          style={{
            position: "relative",
            width: "100%",
            height: photoHeight,
            overflow: "hidden",
            borderRadius: 20,
            backgroundColor: "#18181b",
            borderWidth: 1,
            borderColor: "rgba(63, 63, 70, 0.55)",
          }}
        >
          {/* Önceki fotoğraf arkada kısa süre tutularak geçişte siyah kırpışma sıfırlanır */}
          {prevPhotoUri ? (
            <Image
              source={{ uri: prevPhotoUri }}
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
              fadeDuration={0}
            />
          ) : null}

          {/* Aktif Fotoğraf (Reanimated yönlü geçiş) */}
          <Animated.View
            style={[
              {
                position: "absolute",
                top: 0,
                left: 0,
                right: 0,
                bottom: 0,
              },
              activePhotoStyle,
            ]}
          >
            <Image
              source={{ uri: activePhoto }}
              style={{ width: "100%", height: "100%" }}
              resizeMode="cover"
              fadeDuration={0}
            />
          </Animated.View>

          {/* Çok ince üst okunabilirlik gölgesi (sadece üst hikaye çubuğu için) */}
          <View
            pointerEvents="none"
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              right: 0,
              height: 64,
              zIndex: 8,
            }}
          >
            <Svg width="100%" height="100%" preserveAspectRatio="none" viewBox="0 0 100 100">
              <Defs>
                <LinearGradient id={topGradId} x1="0%" y1="0%" x2="0%" y2="100%">
                  <Stop offset="0%" stopColor="#09090b" stopOpacity="0.45" />
                  <Stop offset="100%" stopColor="#09090b" stopOpacity="0" />
                </LinearGradient>
              </Defs>
              <Rect x="0" y="0" width="100" height="100" fill={`url(#${topGradId})`} />
            </Svg>
          </View>

          {/* Yumuşak Tüylü Alt Gradient (%0-%55 tamamen şeffaf, sadece en altta %25 hafif kararır!) */}
          <View
            pointerEvents="none"
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              zIndex: 9,
            }}
          >
            <Svg width="100%" height="100%" preserveAspectRatio="none" viewBox="0 0 100 100">
              <Defs>
                <LinearGradient id={bottomGradId} x1="0%" y1="0%" x2="0%" y2="100%">
                  <Stop offset="0%" stopColor="#09090b" stopOpacity="0" />
                  <Stop offset="56%" stopColor="#09090b" stopOpacity="0" />
                  <Stop offset="75%" stopColor="#09090b" stopOpacity="0.28" />
                  <Stop offset="89%" stopColor="#09090b" stopOpacity="0.68" />
                  <Stop offset="100%" stopColor="#09090b" stopOpacity="0.88" />
                </LinearGradient>
              </Defs>
              <Rect x="0" y="0" width="100" height="100" fill={`url(#${bottomGradId})`} />
            </Svg>
          </View>

          {/* Kenar Dokunma Parıltı Geri Bildirimi (Kalıcı ok yok, sadece anlık mikro parıltı) */}
          <Animated.View
            pointerEvents="none"
            style={[
              {
                position: "absolute",
                top: 0,
                left: 0,
                bottom: 0,
                width: 44,
                backgroundColor: "rgba(255, 255, 255, 0.4)",
                zIndex: 12,
              },
              leftFlashStyle,
            ]}
          />
          <Animated.View
            pointerEvents="none"
            style={[
              {
                position: "absolute",
                top: 0,
                right: 0,
                bottom: 0,
                width: 44,
                backgroundColor: "rgba(255, 255, 255, 0.4)",
                zIndex: 12,
              },
              rightFlashStyle,
            ]}
          />

          {/* Doğrudan Dokun-Geç Alanları: Sol %38 Önceki / Sağ %62 Sonraki */}
          {userPhotos.length > 1 ? (
            <View
              style={{
                position: "absolute",
                top: 0,
                left: 0,
                right: 0,
                bottom: 0,
                flexDirection: "row",
                zIndex: 15,
              }}
            >
              <Pressable
                onPress={handlePrevPhoto}
                style={{ width: "38%", height: "100%" }}
                accessibilityLabel={isTr ? "Önceki fotoğraf" : "Previous photo"}
              />
              <Pressable
                onPress={handleNextPhoto}
                style={{ width: "62%", height: "100%" }}
                accessibilityLabel={isTr ? "Sonraki fotoğraf" : "Next photo"}
              />
            </View>
          ) : null}

          {/* Üst Hikaye İlerleme Çubukları + Sağ Üst Fotoğraf Sayacı */}
          {userPhotos.length > 1 ? (
            <View
              style={{
                position: "absolute",
                top: 12,
                left: 12,
                right: 12,
                zIndex: 25,
                gap: 8,
              }}
              pointerEvents="box-none"
            >
              <View style={{ flexDirection: "row", gap: 5 }}>
                {userPhotos.map((_, idx) => {
                  const isActive = idx === safePhotoIndex;
                  const isPassed = idx < safePhotoIndex;
                  return (
                    <Pressable
                      key={`bar-${idx}`}
                      hitSlop={8}
                      onPress={() => switchToPhoto(idx, idx > safePhotoIndex ? 1 : -1)}
                      style={{
                        flex: 1,
                        height: isActive ? 4 : 3,
                        borderRadius: 999,
                        backgroundColor: isActive
                          ? "#ffffff"
                          : isPassed
                            ? "rgba(255, 255, 255, 0.65)"
                            : "rgba(255, 255, 255, 0.28)",
                        alignSelf: "center",
                      }}
                    />
                  );
                })}
              </View>

              <View
                pointerEvents="none"
                style={{ flexDirection: "row", justifyContent: "flex-end" }}
              >
                <View
                  style={{
                    paddingHorizontal: 9,
                    paddingVertical: 3,
                    borderRadius: 999,
                    backgroundColor: "rgba(9, 9, 11, 0.56)",
                    borderWidth: 1,
                    borderColor: "rgba(255, 255, 255, 0.16)",
                  }}
                >
                  <Text style={{ fontSize: 11, fontWeight: "800", color: "#f4f4f5" }}>
                    {safePhotoIndex + 1} / {userPhotos.length}
                  </Text>
                </View>
              </View>
            </View>
          ) : null}

          {/* Kompakt Alt Kimlik Katmanı (~72px: SADECE İsim, Yaş, Doğrulama, Şehir, Mesafe, Boy) */}
          <View
            pointerEvents="none"
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              bottom: 0,
              paddingHorizontal: 16,
              paddingBottom: 14,
              paddingTop: 10,
              zIndex: 20,
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 7, flexWrap: "wrap" }}>
              <Text
                numberOfLines={1}
                style={{
                  fontSize: 28,
                  fontWeight: "900",
                  color: "#ffffff",
                  letterSpacing: -0.4,
                  textShadowColor: "rgba(0, 0, 0, 0.65)",
                  textShadowOffset: { width: 0, height: 1 },
                  textShadowRadius: 6,
                }}
              >
                {user.name}
              </Text>
              {user.age != null ? (
                <Text
                  style={{
                    fontSize: 23,
                    fontWeight: "700",
                    color: "#e4e4e7",
                    textShadowColor: "rgba(0, 0, 0, 0.55)",
                    textShadowOffset: { width: 0, height: 1 },
                    textShadowRadius: 4,
                  }}
                >
                  {user.age}
                </Text>
              ) : null}
              {user.is_verified ? <BadgeCheck size={21} color="#38bdf8" /> : null}
            </View>

            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 6,
                marginTop: 3,
                flexWrap: "wrap",
              }}
            >
              <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                <MapPin size={14} color="#FF007F" />
                <Text style={{ fontSize: 13, fontWeight: "700", color: "#f4f4f5" }}>
                  {user.city || "İstanbul"}
                </Text>
              </View>
              {user.distance_km != null ? (
                <Text style={{ fontSize: 12, fontWeight: "800", color: "#c4b5fd" }}>
                  · {t("profile.distanceKm", { km: user.distance_km })}
                </Text>
              ) : null}
              {user.height != null ? (
                <Text style={{ fontSize: 12, fontWeight: "600", color: "#d4d4d8" }}>
                  · {user.height} cm
                </Text>
              ) : null}
            </View>
          </View>
        </View>

        {/* 1B. DURUM & VİBE ŞERİDİ (Fotoğrafın HEMEN ALTINDA — fotoğrafı kapatmaz!) */}
        <View className="flex-row flex-wrap items-center gap-2 px-0.5">
          <GlowPulseBadge
            color="#a78bfa"
            backgroundColor="rgba(139, 92, 246, 0.16)"
            borderColor="rgba(167, 139, 250, 0.55)"
            pulse={!isPreview}
          >
            <Sparkles size={12} color="#ddd6fe" />
            <Text style={{ fontSize: 11, fontWeight: "900", color: "#ede9fe" }}>
              %{compatibility.score} {isTr ? "Vibe Uyumu" : "Vibe Match"}
            </Text>
          </GlowPulseBadge>

          {isFreeNow ? (
            <GlowPulseBadge
              color="#10b981"
              backgroundColor="rgba(16, 185, 129, 0.18)"
              borderColor="rgba(52, 211, 153, 0.65)"
              pulse={!isPreview}
              showDot
            >
              <Zap size={11} color="#6ee7b7" />
              <Text style={{ fontSize: 11, fontWeight: "900", color: "#d1fae5" }}>
                {isTr ? "Şu An Müsait" : "Free Now"}
                {user.free_now_activity ? ` · ${user.free_now_activity}` : ""}
              </Text>
            </GlowPulseBadge>
          ) : null}

          {isRecentlyActive ? (
            <View className="flex-row items-center gap-1.5 rounded-full border border-emerald-400/40 bg-emerald-950/60 px-2.5 py-1.5">
              <View className="h-2 w-2 rounded-full bg-emerald-400" />
              <Text className="text-[11px] font-bold text-emerald-200">
                {isTr ? "Bugün aktif" : "Active today"}
              </Text>
            </View>
          ) : null}

          {user.active_responder ? (
            <View className="flex-row items-center gap-1 rounded-full border border-amber-400/45 bg-amber-950/55 px-2.5 py-1.5">
              <Text className="text-[11px] font-bold text-amber-200">
                ⚡ {isTr ? "Cevap Veren" : "Responsive"}
              </Text>
            </View>
          ) : null}

          {user.live_vibe ? (
            <View className="flex-row items-center gap-1.5 rounded-full border border-pink-400/50 bg-pink-950/65 px-3 py-1.5">
              <Text className="text-[10px] font-black tracking-wider text-pink-300">
                {t("settings.liveVibeBadge")}
              </Text>
              <Text className="text-[11px] font-bold text-white">
                {translateProfileOption(user.live_vibe, lang)}
              </Text>
            </View>
          ) : null}
        </View>

        {/* Küçük Thumbnail Şeridi (2+ fotoğraf varsa hızlı dokunmatik geçiş) */}
        {userPhotos.length > 1 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 8 }}
          >
            {userPhotos.map((uri, idx) => {
              const isSelected = idx === safePhotoIndex;
              return (
                <SpringPressable
                  key={`thumb-${idx}`}
                  onPress={() => switchToPhoto(idx, idx > safePhotoIndex ? 1 : -1)}
                  scaleTo={0.92}
                  style={{
                    width: 54,
                    height: 66,
                    borderRadius: 12,
                    overflow: "hidden",
                    borderWidth: 2,
                    borderColor: isSelected ? "#FF007F" : "#27272a",
                    opacity: isSelected ? 1 : 0.72,
                  }}
                >
                  <Image
                    source={{ uri: optimizeImageUrl(uri, "avatar") || uri }}
                    style={{ width: "100%", height: "100%" }}
                    resizeMode="cover"
                  />
                </SpringPressable>
              );
            })}
          </ScrollView>
        ) : null}

        {/* KESİŞEN YOLLAR KARTI (count & crossing_count her ikisini de destekler) */}
        {user.crossing && crossingCount > 0 ? (
          <FadeSlideIn delay={40} duration={280} triggerKey={user.id}>
            <View className="rounded-2xl border border-cyan-500/45 bg-cyan-950/30 p-4">
              <View className="flex-row items-center gap-2.5">
                <View className="h-10 w-10 items-center justify-center rounded-xl bg-cyan-500/20 border border-cyan-400/40">
                  <Compass size={20} color="#22d3ee" />
                </View>
                <View className="flex-1">
                  <Text className="text-sm font-black text-cyan-100">
                    {isTr
                      ? `Yollarınız ${crossingCount} kez kesişti!`
                      : `You crossed paths ${crossingCount} times!`}
                  </Text>
                  {user.crossing.last_location_name ? (
                    <Text className="text-xs text-cyan-300/90 mt-0.5">
                      {isTr ? "Son nokta:" : "Last spot:"} {user.crossing.last_location_name}
                    </Text>
                  ) : null}
                </View>
              </View>
              {user.crossing.spots && user.crossing.spots.length > 0 ? (
                <View className="flex-row flex-wrap gap-1.5 mt-3">
                  {user.crossing.spots.slice(0, 4).map((sp, i) => (
                    <View
                      key={`spot-${i}`}
                      className="flex-row items-center gap-1 rounded-full border border-cyan-500/35 bg-zinc-950/70 px-2.5 py-1"
                    >
                      <MapPin size={10} color="#22d3ee" />
                      <Text className="text-[11px] font-semibold text-cyan-200">
                        {sp.location_name}
                      </Text>
                    </View>
                  ))}
                </View>
              ) : null}
            </View>
          </FadeSlideIn>
        ) : null}

        {/* 2. BİLGİ BLOĞU 1 — HAKKINDA, DİLLER, ALIŞKANLIKLAR */}
        <FadeSlideIn delay={70} duration={300} triggerKey={user.id}>
          <View className="rounded-2xl border border-zinc-800/80 bg-zinc-900/90 p-4 gap-3.5">
            {user.bio ? (
              <View className="rounded-xl border border-zinc-800 bg-zinc-950/65 p-3.5">
                <Text className="text-[10px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                  {t("profile.about")}
                </Text>
                <Text className="text-sm leading-relaxed text-zinc-100">{user.bio}</Text>
              </View>
            ) : null}

            {user.languages && user.languages.length > 0 ? (
              <View>
                <View className="flex-row items-center gap-1.5 mb-2">
                  <Globe size={14} color="#38bdf8" />
                  <Text className="text-xs font-bold uppercase tracking-wider text-zinc-300">
                    {t("profile.languages")}
                  </Text>
                </View>
                <View className="flex-row flex-wrap gap-2">
                  {user.languages.map((langItem, idx) => {
                    const isShared = sharedSets.langs.has(normalizeMatch(langItem));
                    return (
                      <View
                        key={`lang-${idx}`}
                        className={`flex-row items-center gap-1 rounded-full border px-3 py-1 ${
                          isShared
                            ? "border-emerald-400/65 bg-emerald-500/15"
                            : "border-sky-500/30 bg-sky-950/30"
                        }`}
                      >
                        {isShared ? <Text className="text-[10px]">✨</Text> : null}
                        <Text
                          className={`text-xs font-semibold ${
                            isShared ? "text-emerald-200" : "text-sky-200"
                          }`}
                        >
                          {translateProfileOption(langItem, lang)}
                        </Text>
                      </View>
                    );
                  })}
                </View>
              </View>
            ) : null}

            {user.alcohol_habit || user.smoking_habit || user.communication_style ? (
              <View className="pt-2 border-t border-zinc-800/60">
                <Text className="text-[10px] font-bold uppercase tracking-wider text-zinc-400 mb-2">
                  {t("profile.habitsComm")}
                </Text>
                <View className="flex-row flex-wrap gap-2">
                  {user.alcohol_habit ? (
                    <View
                      className={`flex-row items-center gap-1.5 rounded-full border px-3 py-1.5 ${
                        sharedSets.alcohol &&
                        sharedSets.alcohol === normalizeMatch(user.alcohol_habit)
                          ? "border-emerald-400/70 bg-emerald-500/20"
                          : "border-emerald-500/30 bg-emerald-950/30"
                      }`}
                    >
                      <Wine size={13} color="#6ee7b7" />
                      <Text className="text-xs font-semibold text-emerald-200">
                        {t("profile.alcohol")}: {translateProfileOption(user.alcohol_habit, lang)}
                        {sharedSets.alcohol &&
                        sharedSets.alcohol === normalizeMatch(user.alcohol_habit)
                          ? " ✨"
                          : ""}
                      </Text>
                    </View>
                  ) : null}

                  {user.smoking_habit ? (
                    <View
                      className={`flex-row items-center gap-1.5 rounded-full border px-3 py-1.5 ${
                        sharedSets.smoking &&
                        sharedSets.smoking === normalizeMatch(user.smoking_habit)
                          ? "border-emerald-400/70 bg-emerald-500/20"
                          : "border-zinc-700 bg-zinc-800/80"
                      }`}
                    >
                      <Cigarette
                        size={13}
                        color={
                          sharedSets.smoking &&
                          sharedSets.smoking === normalizeMatch(user.smoking_habit)
                            ? "#6ee7b7"
                            : "#a1a1aa"
                        }
                      />
                      <Text
                        className={`text-xs font-semibold ${
                          sharedSets.smoking &&
                          sharedSets.smoking === normalizeMatch(user.smoking_habit)
                            ? "text-emerald-200"
                            : "text-zinc-300"
                        }`}
                      >
                        {t("profile.smoking")}: {translateProfileOption(user.smoking_habit, lang)}
                        {sharedSets.smoking &&
                        sharedSets.smoking === normalizeMatch(user.smoking_habit)
                          ? " ✨"
                          : ""}
                      </Text>
                    </View>
                  ) : null}

                  {user.communication_style ? (
                    <View
                      className={`flex-row items-center gap-1.5 rounded-full border px-3 py-1.5 ${
                        sharedSets.communication &&
                        sharedSets.communication === normalizeMatch(user.communication_style)
                          ? "border-emerald-400/70 bg-emerald-500/20"
                          : "border-sky-500/30 bg-sky-950/30"
                      }`}
                    >
                      <MessageSquare size={13} color="#7dd3fc" />
                      <Text className="text-xs font-semibold text-sky-200">
                        {translateProfileOption(user.communication_style, lang)}
                        {sharedSets.communication &&
                        sharedSets.communication === normalizeMatch(user.communication_style)
                          ? " ✨"
                          : ""}
                      </Text>
                    </View>
                  ) : null}
                </View>
              </View>
            ) : null}
          </View>
        </FadeSlideIn>

        {/* 3. 🧬 KİMYA LABORATUVARI / CHEMISTRY LAB */}
        <FadeSlideIn delay={110} duration={320} triggerKey={user.id}>
          <View
            style={{
              borderRadius: 20,
              borderWidth: 1,
              borderColor: "rgba(255, 0, 127, 0.32)",
              backgroundColor: "#111118",
              padding: 16,
              gap: 14,
            }}
          >
            {/* Lab Header + Circular Vibe Match Gauge */}
            <View className="flex-row items-center justify-between gap-3">
              <View className="flex-1">
                <View className="flex-row items-center gap-2">
                  <View
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: 9,
                      backgroundColor: "rgba(255, 0, 127, 0.16)",
                      borderWidth: 1,
                      borderColor: "rgba(255, 0, 127, 0.45)",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Dna size={15} color="#FF007F" />
                  </View>
                  <Text className="text-sm font-black text-white tracking-wide">
                    {isTr ? "🧬 Kimya Laboratuvarı" : "🧬 Chemistry Lab"}
                  </Text>
                </View>
                <Text className="text-xs font-bold text-pink-300 mt-1.5">
                  {chemistryHeadline}
                </Text>
                <Text className="text-[11px] text-zinc-400 mt-0.5">
                  {isTr
                    ? "6 eksenli kişilik radarı, burç elementi & ortak zevk analizi"
                    : "6-axis radar overlay, zodiac element & shared traits analysis"}
                </Text>
              </View>

              {/* Compact SVG Circular Match Gauge */}
              <View
                style={{
                  width: gaugeSize,
                  height: gaugeSize,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Svg width={gaugeSize} height={gaugeSize}>
                  <Defs>
                    <LinearGradient id={gaugeGradId} x1="0%" y1="0%" x2="100%" y2="100%">
                      <Stop offset="0%" stopColor="#FF007F" />
                      <Stop offset="55%" stopColor="#a78bfa" />
                      <Stop offset="100%" stopColor="#38bdf8" />
                    </LinearGradient>
                  </Defs>
                  <Circle
                    cx={gaugeSize / 2}
                    cy={gaugeSize / 2}
                    r={gaugeRadius}
                    stroke="rgba(255, 255, 255, 0.09)"
                    strokeWidth={gaugeStroke}
                    fill="none"
                  />
                  <Circle
                    cx={gaugeSize / 2}
                    cy={gaugeSize / 2}
                    r={gaugeRadius}
                    stroke={`url(#${gaugeGradId})`}
                    strokeWidth={gaugeStroke}
                    strokeLinecap="round"
                    strokeDasharray={`${gaugeCircumference.toFixed(1)} ${gaugeCircumference.toFixed(1)}`}
                    strokeDashoffset={gaugeDashOffset}
                    rotation="-90"
                    origin={`${gaugeSize / 2}, ${gaugeSize / 2}`}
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
                  <Text style={{ fontSize: 15, fontWeight: "900", color: "#ffffff" }}>
                    %{compatibility.score}
                  </Text>
                </View>
              </View>
            </View>

            {/* Burç Element Kimyası Rozeti */}
            {compatibility.zodiacChemistry ? (
              <View
                style={{
                  borderRadius: 14,
                  borderWidth: 1,
                  borderColor: "rgba(167, 139, 250, 0.35)",
                  backgroundColor: "rgba(139, 92, 246, 0.11)",
                  padding: 12,
                  gap: 5,
                }}
              >
                <View className="flex-row items-center justify-between gap-2">
                  <View className="flex-row items-center gap-1.5 flex-1 flex-wrap">
                    <Text style={{ fontSize: 15 }}>{compatibility.zodiacChemistry.emoji}</Text>
                    <Text className="text-xs font-black text-violet-100">
                      {translateProfileOption(compatibility.zodiacChemistry.mySign, lang)} ×{" "}
                      {translateProfileOption(compatibility.zodiacChemistry.theirSign, lang)}
                    </Text>
                    <View className="rounded-full bg-violet-500/20 border border-violet-400/35 px-2 py-0.5">
                      <Text className="text-[10px] font-bold text-violet-200">
                        {getZodiacElementLabel(compatibility.zodiacChemistry.myElement, lang)} &{" "}
                        {getZodiacElementLabel(compatibility.zodiacChemistry.theirElement, lang)}
                      </Text>
                    </View>
                  </View>
                  <View className="rounded-full bg-pink-500/20 border border-pink-400/45 px-2.5 py-0.5">
                    <Text className="text-[11px] font-black text-pink-200">
                      %{compatibility.zodiacChemistry.score}
                    </Text>
                  </View>
                </View>
                <Text className="text-xs leading-5 text-violet-200/90">
                  {isTr
                    ? compatibility.zodiacChemistry.summary_tr
                    : compatibility.zodiacChemistry.summary_en}
                </Text>
              </View>
            ) : null}

            {/* Ortak Noktalarınız / What You Share */}
            {compatibility.sharedTraits.length > 0 ? (
              <View className="gap-2">
                <Text className="text-[10px] font-black uppercase tracking-wider text-emerald-300">
                  ✨ {isTr ? "Ortak Noktalarınız" : "What You Share"} (
                  {compatibility.sharedTraits.length})
                </Text>
                <View className="flex-row flex-wrap gap-1.5">
                  {compatibility.sharedTraits.slice(0, 8).map((trait, idx) => {
                    const isGoal = trait.category === "looking_for";
                    return (
                      <View
                        key={`shared-${trait.category}-${idx}`}
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 5,
                          paddingHorizontal: 10,
                          paddingVertical: 5,
                          borderRadius: 999,
                          borderWidth: 1,
                          borderColor: isGoal
                            ? "rgba(255, 0, 127, 0.55)"
                            : "rgba(52, 211, 153, 0.5)",
                          backgroundColor: isGoal
                            ? "rgba(255, 0, 127, 0.14)"
                            : "rgba(16, 185, 129, 0.13)",
                        }}
                      >
                        <Text style={{ fontSize: 11 }}>{trait.emoji}</Text>
                        <Text
                          style={{
                            fontSize: 11,
                            fontWeight: "700",
                            color: isGoal ? "#fbcfe8" : "#d1fae5",
                          }}
                        >
                          {isTr ? trait.label_tr : trait.label_en}
                        </Text>
                      </View>
                    );
                  })}
                </View>
              </View>
            ) : null}

            {/* Çift Katmanlı Vibe Radarı (Senin Poligonun #38bdf8 + Onun Poligonu #FF007F) */}
            <View className="items-center py-1">
              <VibeRadarChart
                humor={user.personality_humor ?? 50}
                energy={user.personality_energy ?? 50}
                lifestyle={user.personality_lifestyle ?? 50}
                weekend={user.personality_weekend ?? 50}
                loveLanguage={user.personality_love_language ?? 50}
                firstStep={user.personality_first_step ?? 50}
                compareWith={compareAxes}
                primaryLabel={user.name}
                compareLabel={isTr ? "Sen" : "You"}
                size={252}
                glow={false}
              />
            </View>

            {/* Animasyonlu 6 Eksen Uyum Çubukları */}
            <View className="gap-2.5 pt-2 border-t border-zinc-800/70">
              <Text className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                {isTr ? "6 Eksen Uyum Detayı" : "6-Axis Harmony Breakdown"}
              </Text>
              <View className="gap-2.5">
                {compatibility.axes.map((ax, idx) => {
                  const barColor =
                    ax.matchPct >= 85
                      ? "#10b981"
                      : ax.matchPct >= 70
                        ? "#FF007F"
                        : "#a78bfa";
                  return (
                    <View key={ax.key} className="gap-1">
                      <View className="flex-row items-center justify-between">
                        <Text className="text-xs font-bold text-zinc-200">
                          {isTr ? ax.label_tr : ax.label_en}
                        </Text>
                        <Text
                          style={{
                            fontSize: 11,
                            fontWeight: "900",
                            color: barColor,
                          }}
                        >
                          %{ax.matchPct}
                        </Text>
                      </View>
                      <AnimatedProgressBar
                        value={ax.matchPct}
                        height={7}
                        color={barColor}
                        delay={isPreview ? 0 : idx * 55}
                        duration={isPreview ? 0 : 480}
                      />
                    </View>
                  );
                })}
              </View>
            </View>
          </View>
        </FadeSlideIn>

        {/* 4. BİLGİ BLOĞU 2 — KİŞİSEL HEDEFLER, YAŞAM TARZI, AKTİVİTELER & SPOR */}
        <FadeSlideIn delay={150} duration={320} triggerKey={user.id}>
          <View className="rounded-2xl border border-zinc-800/80 bg-zinc-900/90 p-4 gap-3.5">
            <View>
              <Text className="text-xs font-bold uppercase tracking-wider text-zinc-400 mb-2">
                {t("profile.personalGoals")}
              </Text>
              <View className="flex-row flex-wrap gap-2">
                {user.looking_for ? (
                  <View
                    className={`flex-row items-center gap-1.5 rounded-full border px-3 py-1.5 ${
                      sharedSets.lookingFor &&
                      sharedSets.lookingFor === normalizeMatch(user.looking_for)
                        ? "border-[#FF007F]/70 bg-[#FF007F]/15"
                        : "border-amber-500/30 bg-amber-950/30"
                    }`}
                  >
                    <Compass
                      size={13}
                      color={
                        sharedSets.lookingFor &&
                        sharedSets.lookingFor === normalizeMatch(user.looking_for)
                          ? "#f9a8d4"
                          : "#fcd34d"
                      }
                    />
                    <Text
                      className={`text-xs font-semibold ${
                        sharedSets.lookingFor &&
                        sharedSets.lookingFor === normalizeMatch(user.looking_for)
                          ? "text-pink-200"
                          : "text-amber-200"
                      }`}
                    >
                      {translateProfileOption(user.looking_for, lang)}
                      {sharedSets.lookingFor &&
                      sharedSets.lookingFor === normalizeMatch(user.looking_for)
                        ? " ✨"
                        : ""}
                    </Text>
                  </View>
                ) : null}

                {user.personality_type ? (
                  <View className="flex-row items-center gap-1.5 rounded-full border border-violet-500/30 bg-violet-950/30 px-3 py-1.5">
                    <Sparkles size={13} color="#c4b5fd" />
                    <Text className="text-xs font-semibold text-violet-200">
                      {translateProfileOption(user.personality_type, lang)}
                    </Text>
                  </View>
                ) : null}

                {user.education_level ? (
                  <View className="flex-row items-center gap-1.5 rounded-full border border-indigo-500/30 bg-indigo-950/30 px-3 py-1.5">
                    <GraduationCap size={13} color="#a5b4fc" />
                    <Text className="text-xs font-semibold text-indigo-200">
                      {translateProfileOption(user.education_level, lang)}
                    </Text>
                  </View>
                ) : null}

                {user.zodiac_sign ? (
                  <View
                    className={`flex-row items-center gap-1.5 rounded-full border px-3 py-1.5 ${
                      sharedSets.zodiac &&
                      sharedSets.zodiac === normalizeMatch(user.zodiac_sign)
                        ? "border-emerald-400/70 bg-emerald-500/20"
                        : "border-fuchsia-500/30 bg-fuchsia-950/30"
                    }`}
                  >
                    <Smile size={13} color="#f0abfc" />
                    <Text className="text-xs font-semibold text-fuchsia-200">
                      {t("profile.zodiac")}: {translateProfileOption(user.zodiac_sign, lang)}
                      {sharedSets.zodiac &&
                      sharedSets.zodiac === normalizeMatch(user.zodiac_sign)
                        ? " ✨"
                        : ""}
                    </Text>
                  </View>
                ) : null}

                {user.pets ? (
                  <View
                    className={`flex-row items-center gap-1.5 rounded-full border px-3 py-1.5 ${
                      sharedSets.pets && sharedSets.pets === normalizeMatch(user.pets)
                        ? "border-emerald-400/70 bg-emerald-500/20"
                        : "border-orange-500/30 bg-orange-950/30"
                    }`}
                  >
                    <PawPrint size={13} color="#fdba74" />
                    <Text className="text-xs font-semibold text-orange-200">
                      {t("profile.pets")}: {translateProfileOption(user.pets, lang)}
                      {sharedSets.pets && sharedSets.pets === normalizeMatch(user.pets)
                        ? " ✨"
                        : ""}
                    </Text>
                  </View>
                ) : null}
              </View>
            </View>

            {user.lifestyle_tags && user.lifestyle_tags.length > 0 ? (
              <View className="pt-2 border-t border-zinc-800/60">
                <Text className="text-xs font-bold uppercase tracking-wider text-zinc-400 mb-2">
                  {t("profile.lifestyle")}
                </Text>
                <View className="flex-row flex-wrap gap-2">
                  {user.lifestyle_tags.map((tag, idx) => {
                    const isShared = sharedSets.lifestyle.has(normalizeMatch(tag));
                    return (
                      <View
                        key={`tag-${idx}`}
                        className={`flex-row items-center gap-1 rounded-full border px-3 py-1 ${
                          isShared
                            ? "border-[#FF007F]/65 bg-[#FF007F]/15"
                            : "border-zinc-700/80 bg-zinc-800/70"
                        }`}
                      >
                        {isShared ? <Text className="text-[10px]">✨</Text> : null}
                        <Text
                          className={`text-xs font-medium ${
                            isShared ? "text-pink-200 font-bold" : "text-zinc-200"
                          }`}
                        >
                          #{translateProfileOption(tag, lang)}
                        </Text>
                      </View>
                    );
                  })}
                </View>
              </View>
            ) : null}

            {(user.favorite_activities && user.favorite_activities.length > 0) ||
            (user.sports && user.sports.length > 0) ? (
              <View className="pt-2 border-t border-zinc-800/60">
                <Text className="text-xs font-bold uppercase tracking-wider text-zinc-400 mb-2">
                  {t("profile.activitiesSports")}
                </Text>
                <View className="flex-row flex-wrap gap-2">
                  {(user.favorite_activities || []).map((act, i) => {
                    const isShared = sharedSets.activities.has(normalizeMatch(act));
                    return (
                      <View
                        key={`act-${i}`}
                        className={`flex-row items-center gap-1 rounded-full border px-3 py-1 ${
                          isShared
                            ? "border-[#FF007F]/70 bg-[#FF007F]/18"
                            : "border-rose-500/30 bg-rose-950/30"
                        }`}
                      >
                        {isShared ? <Text className="text-[10px]">✨</Text> : null}
                        <Text
                          className={`text-xs ${
                            isShared ? "font-bold text-pink-100" : "font-medium text-rose-200"
                          }`}
                        >
                          {translateProfileOption(act, lang)}
                        </Text>
                      </View>
                    );
                  })}
                  {(user.sports || []).map((sp, i) => {
                    const isShared = sharedSets.sports.has(normalizeMatch(sp));
                    return (
                      <View
                        key={`sp-${i}`}
                        className={`flex-row items-center gap-1 rounded-full border px-3 py-1 ${
                          isShared
                            ? "border-emerald-400/70 bg-emerald-500/18"
                            : "border-teal-500/30 bg-teal-950/30"
                        }`}
                      >
                        {isShared ? <Text className="text-[10px]">✨</Text> : null}
                        <Text
                          className={`text-xs ${
                            isShared ? "font-bold text-emerald-100" : "font-medium text-teal-200"
                          }`}
                        >
                          {translateProfileOption(sp, lang)}
                        </Text>
                      </View>
                    );
                  })}
                </View>
              </View>
            ) : null}
          </View>
        </FadeSlideIn>

        {/* ENGELLE & BİLDİR */}
        <View className="flex-row items-center justify-center gap-3 pt-2 pb-2">
          <SpringPressable
            onPress={handleBlockUser}
            haptic="light"
            className="flex-1 flex-row items-center justify-center gap-2 h-12 rounded-2xl border border-zinc-800 bg-zinc-900/80 active:bg-rose-950/30"
          >
            <Ban size={15} color="#a1a1aa" />
            <Text className="text-xs font-bold text-zinc-300">{t("profile.block")}</Text>
          </SpringPressable>

          <SpringPressable
            onPress={() => setReportModalOpen(true)}
            haptic="light"
            className="flex-1 flex-row items-center justify-center gap-2 h-12 rounded-2xl border border-zinc-800 bg-zinc-900/80 active:bg-amber-950/30"
          >
            <Flag size={15} color="#f59e0b" />
            <Text className="text-xs font-bold text-amber-400">{t("profile.report")}</Text>
          </SpringPressable>
        </View>
      </ScrollView>

      {/* REPORT MODAL */}
      <Modal
        visible={reportModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setReportModalOpen(false)}
      >
        <Pressable
          onPress={() => setReportModalOpen(false)}
          className="flex-1 bg-black/75 justify-center items-center p-5"
        >
          <Pressable
            onPress={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl border border-zinc-800 bg-zinc-950 p-6"
          >
            <FadeSlideIn duration={240} distance={10}>
              <View className="flex-row items-center justify-between pb-3 border-b border-zinc-900 mb-4">
                <Text className="text-base font-black text-white flex-1 pr-2">
                  {t("profile.reportQuestion", { name: user.name })}
                </Text>
                <Pressable
                  onPress={() => setReportModalOpen(false)}
                  className="h-8 w-8 items-center justify-center rounded-full bg-zinc-900"
                >
                  <X size={16} color="#a1a1aa" />
                </Pressable>
              </View>

              <Text className="text-xs text-zinc-400 mb-3">{t("profile.reportSelect")}</Text>

              <View className="gap-2 mb-6">
                {reportReasons.map((reason) => {
                  const isSel = selectedReason === reason;
                  return (
                    <Pressable
                      key={reason}
                      onPress={() => setSelectedReason(reason)}
                      className={`flex-row items-center justify-between p-3 rounded-xl border ${
                        isSel
                          ? "border-amber-500/70 bg-amber-950/25"
                          : "border-zinc-800/80 bg-zinc-900/60"
                      }`}
                    >
                      <Text
                        className={`text-xs font-semibold flex-1 pr-2 ${
                          isSel ? "text-amber-300" : "text-zinc-300"
                        }`}
                      >
                        {reason}
                      </Text>
                      {isSel ? <Check size={16} color="#f59e0b" /> : null}
                    </Pressable>
                  );
                })}
              </View>

              <View className="flex-row gap-3">
                <SpringPressable
                  onPress={() => setReportModalOpen(false)}
                  className="flex-1 h-12 items-center justify-center rounded-xl bg-zinc-900 border border-zinc-800"
                >
                  <Text className="text-xs font-bold text-zinc-400">{t("common.cancel")}</Text>
                </SpringPressable>

                <SpringPressable
                  onPress={handleSubmitReport}
                  disabled={submittingReport}
                  className="flex-1 h-12 items-center justify-center rounded-xl bg-amber-600"
                >
                  {submittingReport ? (
                    <AppLoader size="xs" accentColor="#ffffff" />
                  ) : (
                    <Text className="text-xs font-black text-white">
                      {t("profile.reportConfirm")}
                    </Text>
                  )}
                </SpringPressable>
              </View>
            </FadeSlideIn>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
});
