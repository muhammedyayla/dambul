import React, { useEffect, useMemo, useState } from "react";
import {
  View,
  Text,
  ScrollView,
  Image,
  Pressable,
  ActivityIndicator,
  Alert,
  Modal,
  Linking,
} from "react-native";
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
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Globe,
  Ban,
  Flag,
  Check,
  X,
  Heart,
  BadgeCheck,
  Music,
  Zap,
  ExternalLink,
} from "lucide-react-native";
import { apiPost } from "../api";
import { useUser } from "../context/UserContext";
import { useI18n } from "../i18n";
import { translateProfileOption } from "../i18n/profileOptionTranslations";
import { optimizeImageUrl } from "../lib/imageUrl";
import { computeVibeCompatibility } from "../lib/vibeCompatibility";
import { VibeRadarChart } from "./VibeRadarChart";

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
    crossing_count: number;
    last_location_name: string | null;
    spots?: Array<{ location_name: string; crossed_at: string; lat?: number; lng?: number }>;
    last_crossed_at?: string | null;
  } | null;
  spotify_username?: string | null;
  favorite_song?: string | null;
  favorite_artist?: string | null;
  music_genres?: string[] | null;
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
};

export const ProfileDetailView = React.memo(function ProfileDetailView({
  user,
  onBlockSuccess,
  onReportSuccess,
  existingVote,
  onReVote,
  contentPaddingBottom = 110,
}: ProfileDetailViewProps) {
  const { user: currentUser, showToast } = useUser();
  const { t, lang } = useI18n();
  const compatibility = useMemo(
    () => computeVibeCompatibility(currentUser, user),
    [currentUser, user]
  );
  const isRecentlyActive = useMemo(() => {
    if (!user.last_active_at) return false;
    const diffMs = Date.now() - new Date(user.last_active_at).getTime();
    return diffMs >= 0 && diffMs < 24 * 60 * 60 * 1000;
  }, [user.last_active_at]);

  const isFreeNow = useMemo(() => {
    if (!user.free_now_until) return false;
    return new Date(user.free_now_until).getTime() > Date.now();
  }, [user.free_now_until]);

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
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [selectedReason, setSelectedReason] = useState(reportReasons[0]);
  const [submittingReport, setSubmittingReport] = useState(false);

  // Kullanıcı değiştiğinde fotoğraf indeksini sıfırla
  useEffect(() => {
    setPhotoIndex(0);
  }, [user.id]);

  useEffect(() => {
    setSelectedReason(reportReasons[0]);
  }, [reportReasons]);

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

  const activePhoto = userPhotos[Math.min(photoIndex, userPhotos.length - 1)] || userPhotos[0];

  // Sıradaki galeri fotoğrafını arka planda ön-yükle (dokununca sıfır bekleme)
  useEffect(() => {
    if (userPhotos.length <= 1) return;
    const nextIdx = (photoIndex + 1) % userPhotos.length;
    const nextUri = userPhotos[nextIdx];
    if (nextUri) {
      Image.prefetch(nextUri).catch(() => undefined);
    }
  }, [photoIndex, userPhotos]);

  const handleNextPhoto = () => {
    if (userPhotos.length <= 1) return;
    setPhotoIndex((prev) => (prev + 1) % userPhotos.length);
  };

  const handlePrevPhoto = () => {
    if (userPhotos.length <= 1) return;
    setPhotoIndex((prev) => (prev - 1 + userPhotos.length) % userPhotos.length);
  };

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

  return (
    <>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ padding: 12, paddingBottom: contentPaddingBottom, gap: 14 }}
        bounces={false}
      >
        {/* FİKRİN Mİ DEĞİŞTİ? */}
        {existingVote && onReVote && (
          <View className="p-4 rounded-2xl border border-violet-500/50 bg-violet-950/30">
            <View className="flex-row items-center gap-2 mb-2">
              <Sparkles size={15} color="#c4b5fd" />
              <Text className="text-sm font-black text-white">{t("profile.changedMind")}</Text>
            </View>
            <View className="flex-row items-center justify-center gap-3">
              <Pressable
                onPress={() => onReVote("pass")}
                className={`flex-1 h-11 flex-row items-center justify-center rounded-xl border ${
                  existingVote === "pass"
                    ? "border-rose-500 bg-rose-950/60"
                    : "border-zinc-800 bg-zinc-900"
                }`}
              >
                <X size={16} color="#f43f5e" strokeWidth={2.5} />
                <Text className="text-xs font-bold text-white ml-2">{t("profile.pass")}</Text>
              </Pressable>

              <Pressable
                onPress={() => onReVote("like")}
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
              </Pressable>
            </View>
          </View>
        )}

        {/* 1. KAYDIRILABİLİR / TIKLANABİLİR FOTOĞRAF GALERİSİ (TEK FOTOĞRAF RENDER -> 3x HIZ) */}
        <View className="relative w-full h-[460px] overflow-hidden rounded-2xl bg-zinc-900 border border-zinc-800/60">
          <Image
            source={{ uri: activePhoto }}
            className="h-full w-full"
            resizeMode="cover"
            fadeDuration={0}
          />

          {/* Üst Hikaye İlerleme Çubukları */}
          {userPhotos.length > 1 ? (
            <View className="absolute top-3 left-3 right-3 flex-row gap-1.5 z-20">
              {userPhotos.map((_, idx) => (
                <Pressable
                  key={idx}
                  onPress={() => setPhotoIndex(idx)}
                  className="flex-1 h-1.5 rounded-full"
                  style={{
                    backgroundColor:
                      idx === photoIndex ? "#ffffff" : "rgba(255,255,255,0.32)",
                  }}
                />
              ))}
            </View>
          ) : null}

          {/* Sol / Sağ Dokunma Alanları (Fotoğraf değiştirme) */}
          {userPhotos.length > 1 ? (
            <View className="absolute inset-0 flex-row z-10" pointerEvents="box-none">
              <Pressable onPress={handlePrevPhoto} className="flex-1 justify-center pl-2">
                <View className="h-9 w-9 rounded-full bg-black/45 items-center justify-center">
                  <ChevronLeft size={18} color="#ffffff" />
                </View>
              </Pressable>
              <Pressable onPress={handleNextPhoto} className="flex-1 justify-center items-end pr-2">
                <View className="h-9 w-9 rounded-full bg-black/45 items-center justify-center">
                  <ChevronRight size={18} color="#ffffff" />
                </View>
              </Pressable>
            </View>
          ) : null}

          {/* Alt Bilgi Katmanı */}
          <View
            pointerEvents="none"
            className="absolute inset-x-0 bottom-0 p-4 pt-12 justify-end z-20"
            style={{ backgroundColor: "rgba(9, 9, 11, 0.82)" }}
          >
            <View className="flex-row items-center gap-2 flex-wrap">
              <Text className="text-3xl font-black text-white tracking-tight">
                {user.name}
              </Text>
              {user.age != null && (
                <Text className="text-2xl font-bold text-zinc-300">{user.age}</Text>
              )}
              {user.is_verified ? <BadgeCheck size={22} color="#38bdf8" /> : null}
            </View>

            <View className="flex-row items-center gap-2 mt-1 flex-wrap">
              <View className="flex-row items-center gap-1">
                <MapPin size={15} color="#FF007F" />
                <Text className="text-sm font-semibold text-zinc-200">
                  {user.city || "İstanbul"}
                </Text>
              </View>
              {user.distance_km != null ? (
                <Text className="text-xs font-bold text-violet-300">
                  · {t("profile.distanceKm", { km: user.distance_km })}
                </Text>
              ) : null}
              {user.height != null ? (
                <Text className="text-xs font-semibold text-zinc-400">· {user.height} cm</Text>
              ) : null}
            </View>

            <View className="mt-2.5 flex-row flex-wrap items-center gap-1.5">
              {/* Vibe Uyum Skoru (Gerçek 6 eksenli radar + ortak ilgi alanları hesabı) */}
              <View className="flex-row items-center gap-1 rounded-full border border-violet-400/55 bg-violet-950/80 px-2.5 py-1">
                <Sparkles size={11} color="#c4b5fd" />
                <Text className="text-[11px] font-black text-violet-200">
                  %{compatibility.score} {lang === "tr" ? "Vibe Uyumu" : "Vibe Match"}
                </Text>
              </View>

              {isRecentlyActive ? (
                <View className="flex-row items-center gap-1 rounded-full border border-emerald-400/45 bg-emerald-950/75 px-2.5 py-1">
                  <View className="h-2 w-2 rounded-full bg-emerald-400" />
                  <Text className="text-[10px] font-bold text-emerald-200">
                    {lang === "tr" ? "Bugün aktif" : "Active today"}
                  </Text>
                </View>
              ) : null}

              {user.active_responder ? (
                <View className="flex-row items-center gap-1 rounded-full border border-amber-400/45 bg-amber-950/75 px-2.5 py-1">
                  <Text className="text-[10px] font-bold text-amber-200">
                    ⚡ {lang === "tr" ? "Cevap Veren" : "Responsive"}
                  </Text>
                </View>
              ) : null}

              {isFreeNow ? (
                <View className="flex-row items-center gap-1 rounded-full border border-emerald-400/70 bg-emerald-500/25 px-2.5 py-1">
                  <Zap size={11} color="#6ee7b7" />
                  <Text className="text-[10px] font-black text-emerald-100">
                    {lang === "tr" ? "Şu An Müsait" : "Free Now"}
                    {user.free_now_activity ? ` · ${user.free_now_activity}` : ""}
                  </Text>
                </View>
              ) : null}

              {user.live_vibe ? (
                <View className="flex-row items-center gap-1.5 rounded-full border border-pink-400/50 bg-pink-950/75 px-3 py-1">
                  <Text className="text-[10px] font-black tracking-wider text-pink-300">
                    {t("settings.liveVibeBadge")}
                  </Text>
                  <Text className="text-xs font-bold text-white">
                    {translateProfileOption(user.live_vibe, lang)}
                  </Text>
                </View>
              ) : null}
            </View>

            <View className="flex-row items-center justify-between mt-3 pt-2 border-t border-white/10">
              <Text className="text-[11px] text-zinc-400 font-medium">
                {t("profile.scrollHint")}
              </Text>
              <ChevronDown size={14} color="#a1a1aa" />
            </View>
          </View>
        </View>

        {/* Küçük Thumbnail Şeridi (2+ fotoğraf varsa hızlı geçiş) */}
        {userPhotos.length > 1 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {userPhotos.map((uri, idx) => (
              <Pressable
                key={`thumb-${idx}`}
                onPress={() => setPhotoIndex(idx)}
                style={{
                  width: 56,
                  height: 68,
                  borderRadius: 12,
                  overflow: "hidden",
                  borderWidth: 2,
                  borderColor: idx === photoIndex ? "#FF007F" : "#27272a",
                }}
              >
                <Image
                  source={{ uri: optimizeImageUrl(uri, "avatar") || uri }}
                  style={{ width: "100%", height: "100%" }}
                  resizeMode="cover"
                />
              </Pressable>
            ))}
          </ScrollView>
        ) : null}

        {/* KESİŞEN YOLLAR KARTI (Kullanıcıyla ortak noktalarda yollar kesiştiyse) */}
        {user.crossing && user.crossing.crossing_count > 0 ? (
          <View className="rounded-2xl border border-cyan-500/45 bg-cyan-950/30 p-4">
            <View className="flex-row items-center gap-2.5">
              <View className="h-10 w-10 items-center justify-center rounded-xl bg-cyan-500/20 border border-cyan-400/40">
                <Compass size={20} color="#22d3ee" />
              </View>
              <View className="flex-1">
                <Text className="text-sm font-black text-cyan-100">
                  {lang === "tr"
                    ? `Yollarınız ${user.crossing.crossing_count} kez kesişti!`
                    : `You crossed paths ${user.crossing.crossing_count} times!`}
                </Text>
                {user.crossing.last_location_name ? (
                  <Text className="text-xs text-cyan-300/90 mt-0.5">
                    {lang === "tr" ? "Son nokta:" : "Last spot:"} {user.crossing.last_location_name}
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
        ) : null}

        {/* SPOTIFY & MÜZİK KARTI */}
        {user.favorite_song || user.favorite_artist || user.spotify_username ? (
          <View className="rounded-2xl border border-emerald-500/35 bg-emerald-950/20 p-4 gap-2.5">
            <View className="flex-row items-center justify-between gap-2">
              <View className="flex-row items-center gap-2.5 flex-1 min-w-0">
                <View
                  className="h-10 w-10 items-center justify-center rounded-xl"
                  style={{ backgroundColor: "rgba(29, 185, 84, 0.2)", borderWidth: 1, borderColor: "rgba(29, 185, 84, 0.5)" }}
                >
                  <Music size={19} color="#1DB954" />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text className="text-[10px] font-black uppercase tracking-wider text-emerald-400">
                    {lang === "tr" ? "Müzik & Spotify" : "Music & Spotify"}
                  </Text>
                  <Text className="text-sm font-black text-white" numberOfLines={1}>
                    {user.favorite_song || user.favorite_artist || `@${user.spotify_username}`}
                  </Text>
                  {user.favorite_song && user.favorite_artist ? (
                    <Text className="text-xs text-zinc-400" numberOfLines={1}>
                      {user.favorite_artist}
                    </Text>
                  ) : null}
                </View>
              </View>
              {user.spotify_username ? (
                <Pressable
                  onPress={() => {
                    const clean = user.spotify_username!.replace(/^@/, "").trim();
                    if (clean) {
                      void Linking.openURL(`https://open.spotify.com/user/${encodeURIComponent(clean)}`);
                    }
                  }}
                  className="flex-row items-center gap-1 rounded-full border border-emerald-500/50 bg-emerald-500/15 px-3 py-1.5"
                >
                  <Text className="text-[11px] font-bold text-emerald-300">
                    @{user.spotify_username.replace(/^@/, "")}
                  </Text>
                  <ExternalLink size={11} color="#6ee7b7" />
                </Pressable>
              ) : null}
            </View>
            {user.music_genres && user.music_genres.length > 0 ? (
              <View className="flex-row flex-wrap gap-1.5">
                {user.music_genres.map((g, idx) => (
                  <View
                    key={`mg-${idx}`}
                    className="rounded-full border border-emerald-500/30 bg-zinc-950/60 px-2.5 py-0.5"
                  >
                    <Text className="text-[11px] font-semibold text-emerald-200">{g}</Text>
                  </View>
                ))}
              </View>
            ) : null}
          </View>
        ) : null}

        {/* 2. BİLGİ BLOĞU 1 */}
        <View className="rounded-2xl border border-zinc-800/80 bg-zinc-900/90 p-4 gap-3.5">
          {user.bio ? (
            <View className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-3.5">
              <Text className="text-[10px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                {t("profile.about")}
              </Text>
              <Text className="text-sm leading-relaxed text-zinc-200">{user.bio}</Text>
            </View>
          ) : null}

          {user.languages && user.languages.length > 0 && (
            <View>
              <View className="flex-row items-center gap-1.5 mb-2">
                <Globe size={14} color="#38bdf8" />
                <Text className="text-xs font-bold uppercase tracking-wider text-zinc-300">
                  {t("profile.languages")}
                </Text>
              </View>
              <View className="flex-row flex-wrap gap-2">
                {user.languages.map((langItem, idx) => (
                  <View
                    key={`lang-${idx}`}
                    className="rounded-full border border-sky-500/30 bg-sky-950/30 px-3 py-1"
                  >
                    <Text className="text-xs font-semibold text-sky-200">
                      {translateProfileOption(langItem, lang)}
                    </Text>
                  </View>
                ))}
              </View>
            </View>
          )}

          {(user.alcohol_habit || user.smoking_habit || user.communication_style) && (
            <View className="pt-2 border-t border-zinc-800/60">
              <Text className="text-[10px] font-bold uppercase tracking-wider text-zinc-400 mb-2">
                {t("profile.habitsComm")}
              </Text>
              <View className="flex-row flex-wrap gap-2">
                {user.alcohol_habit && (
                  <View className="flex-row items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-950/30 px-3 py-1.5">
                    <Wine size={13} color="#6ee7b7" />
                    <Text className="text-xs font-semibold text-emerald-200">
                      {t("profile.alcohol")}: {translateProfileOption(user.alcohol_habit, lang)}
                    </Text>
                  </View>
                )}

                {user.smoking_habit && (
                  <View className="flex-row items-center gap-1.5 rounded-full border border-zinc-700 bg-zinc-800/80 px-3 py-1.5">
                    <Cigarette size={13} color="#a1a1aa" />
                    <Text className="text-xs font-semibold text-zinc-300">
                      {t("profile.smoking")}: {translateProfileOption(user.smoking_habit, lang)}
                    </Text>
                  </View>
                )}

                {user.communication_style && (
                  <View className="flex-row items-center gap-1.5 rounded-full border border-sky-500/30 bg-sky-950/30 px-3 py-1.5">
                    <MessageSquare size={13} color="#7dd3fc" />
                    <Text className="text-xs font-semibold text-sky-200">
                      {translateProfileOption(user.communication_style, lang)}
                    </Text>
                  </View>
                )}
              </View>
            </View>
          )}
        </View>

        {/* 3. BİLGİ BLOĞU 2 */}
        <View className="rounded-2xl border border-zinc-800/80 bg-zinc-900/90 p-4 gap-3.5">
          <View>
            <Text className="text-xs font-bold uppercase tracking-wider text-zinc-400 mb-2">
              {t("profile.personalGoals")}
            </Text>
            <View className="flex-row flex-wrap gap-2">
              {user.looking_for && (
                <View className="flex-row items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-950/30 px-3 py-1.5">
                  <Compass size={13} color="#fcd34d" />
                  <Text className="text-xs font-semibold text-amber-200">
                    {translateProfileOption(user.looking_for, lang)}
                  </Text>
                </View>
              )}

              {user.personality_type && (
                <View className="flex-row items-center gap-1.5 rounded-full border border-violet-500/30 bg-violet-950/30 px-3 py-1.5">
                  <Sparkles size={13} color="#c4b5fd" />
                  <Text className="text-xs font-semibold text-violet-200">
                    {translateProfileOption(user.personality_type, lang)}
                  </Text>
                </View>
              )}

              {user.education_level && (
                <View className="flex-row items-center gap-1.5 rounded-full border border-indigo-500/30 bg-indigo-950/30 px-3 py-1.5">
                  <GraduationCap size={13} color="#a5b4fc" />
                  <Text className="text-xs font-semibold text-indigo-200">
                    {translateProfileOption(user.education_level, lang)}
                  </Text>
                </View>
              )}

              {user.zodiac_sign && (
                <View className="flex-row items-center gap-1.5 rounded-full border border-fuchsia-500/30 bg-fuchsia-950/30 px-3 py-1.5">
                  <Smile size={13} color="#f0abfc" />
                  <Text className="text-xs font-semibold text-fuchsia-200">
                    {t("profile.zodiac")}: {translateProfileOption(user.zodiac_sign, lang)}
                  </Text>
                </View>
              )}

              {user.pets && (
                <View className="flex-row items-center gap-1.5 rounded-full border border-orange-500/30 bg-orange-950/30 px-3 py-1.5">
                  <PawPrint size={13} color="#fdba74" />
                  <Text className="text-xs font-semibold text-orange-200">
                    {t("profile.pets")}: {translateProfileOption(user.pets, lang)}
                  </Text>
                </View>
              )}
            </View>
          </View>

          {user.lifestyle_tags && user.lifestyle_tags.length > 0 && (
            <View className="pt-2 border-t border-zinc-800/60">
              <Text className="text-xs font-bold uppercase tracking-wider text-zinc-400 mb-2">
                {t("profile.lifestyle")}
              </Text>
              <View className="flex-row flex-wrap gap-2">
                {user.lifestyle_tags.map((tag, idx) => (
                  <View
                    key={`tag-${idx}`}
                    className="rounded-full border border-zinc-700/80 bg-zinc-800/70 px-3 py-1"
                  >
                    <Text className="text-xs font-medium text-zinc-200">
                      #{translateProfileOption(tag, lang)}
                    </Text>
                  </View>
                ))}
              </View>
            </View>
          )}

          {((user.favorite_activities && user.favorite_activities.length > 0) ||
            (user.sports && user.sports.length > 0)) && (
            <View className="pt-2 border-t border-zinc-800/60">
              <Text className="text-xs font-bold uppercase tracking-wider text-zinc-400 mb-2">
                {t("profile.activitiesSports")}
              </Text>
              <View className="flex-row flex-wrap gap-2">
                {(user.favorite_activities || []).map((act, i) => (
                  <View
                    key={`act-${i}`}
                    className="rounded-full border border-rose-500/30 bg-rose-950/30 px-3 py-1"
                  >
                    <Text className="text-xs font-medium text-rose-200">
                      {translateProfileOption(act, lang)}
                    </Text>
                  </View>
                ))}
                {(user.sports || []).map((sp, i) => (
                  <View
                    key={`sp-${i}`}
                    className="rounded-full border border-teal-500/30 bg-teal-950/30 px-3 py-1"
                  >
                    <Text className="text-xs font-medium text-teal-200">
                      {translateProfileOption(sp, lang)}
                    </Text>
                  </View>
                ))}
              </View>
            </View>
          )}
        </View>

        {/* 4. VİBE RADARI */}
        <View className="rounded-2xl border border-zinc-800/80 bg-zinc-900/90 p-4 items-center">
          <View className="flex-row items-center gap-1.5 mb-2">
            <Sparkles size={16} color="#FF007F" />
            <Text className="text-sm font-black text-white tracking-wide">{t("radar.title")}</Text>
          </View>
          <View className="py-1">
            <VibeRadarChart
              humor={user.personality_humor ?? 50}
              energy={user.personality_energy ?? 50}
              lifestyle={user.personality_lifestyle ?? 50}
              weekend={user.personality_weekend ?? 50}
              loveLanguage={user.personality_love_language ?? 50}
              firstStep={user.personality_first_step ?? 50}
              size={250}
              glow={false}
            />
          </View>
        </View>

        {/* ENGELLE & BİLDİR */}
        <View className="flex-row items-center justify-center gap-3 pt-2 pb-2">
          <Pressable
            onPress={handleBlockUser}
            className="flex-1 flex-row items-center justify-center gap-2 h-12 rounded-2xl border border-zinc-800 bg-zinc-900/80 active:bg-rose-950/30"
          >
            <Ban size={15} color="#a1a1aa" />
            <Text className="text-xs font-bold text-zinc-300">{t("profile.block")}</Text>
          </Pressable>

          <Pressable
            onPress={() => setReportModalOpen(true)}
            className="flex-1 flex-row items-center justify-center gap-2 h-12 rounded-2xl border border-zinc-800 bg-zinc-900/80 active:bg-amber-950/30"
          >
            <Flag size={15} color="#f59e0b" />
            <Text className="text-xs font-bold text-amber-400">{t("profile.report")}</Text>
          </Pressable>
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
                    {isSel && <Check size={16} color="#f59e0b" />}
                  </Pressable>
                );
              })}
            </View>

            <View className="flex-row gap-3">
              <Pressable
                onPress={() => setReportModalOpen(false)}
                className="flex-1 h-12 items-center justify-center rounded-xl bg-zinc-900 border border-zinc-800"
              >
                <Text className="text-xs font-bold text-zinc-400">{t("common.cancel")}</Text>
              </Pressable>

              <Pressable
                onPress={handleSubmitReport}
                disabled={submittingReport}
                className="flex-1 h-12 items-center justify-center rounded-xl bg-amber-600"
              >
                {submittingReport ? (
                  <ActivityIndicator color="#ffffff" size="small" />
                ) : (
                  <Text className="text-xs font-black text-white">{t("profile.reportConfirm")}</Text>
                )}
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
});
