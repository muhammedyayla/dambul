import React, { useCallback, useEffect, useState } from "react";
import {
  View,
  Text,
  FlatList,
  Pressable,
  Image,
  Platform,
  Switch,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import Animated, {
  Easing,
  FadeInDown,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import {
  ChevronLeft,
  Footprints,
  MapPin,
  BadgeCheck,
  MessageCircle,
  Hand,
  RefreshCw,
  Clock,
  Navigation,
  X as XIcon,
  Radio,
  ShieldCheck,
  Sparkles,
} from "lucide-react-native";
import { apiGet, apiPost } from "../src/api";
import { useUser } from "../src/context/UserContext";
import { useI18n } from "../src/i18n";
import { translateProfileOption } from "../src/i18n/profileOptionTranslations";
import { optimizeImageUrl } from "../src/lib/imageUrl";
import { formatRelativeTime } from "../src/lib/time";
import {
  getBackgroundTrackingStatus,
  startCrossedPathsBackgroundTracking,
  stopCrossedPathsBackgroundTracking,
  type BackgroundTrackingStatus,
} from "../src/lib/backgroundLocation";
import { LocationPermissionModal } from "../src/components/LocationPermissionModal";
import { AppLoader } from "../src/components/AppLoader";

type CrossingItem = {
  id: string;
  crossing_count: number;
  last_location_name: string | null;
  last_lat: number | null;
  last_lng: number | null;
  spots: { place: string; lat: number; lng: number; distance_m?: number | null; at: string }[];
  last_crossed_at: string;
  thread_id?: string | null;
  is_matched?: boolean;
  user: {
    id: string;
    name: string;
    age: number | null;
    city: string | null;
    is_verified: boolean;
    avatar_url: string | null;
    live_vibe: string | null;
  };
};

function SonarDot({ color = "#34d399", size = 7 }: { color?: string; size?: number }) {
  const pulse = useSharedValue(0);

  useEffect(() => {
    pulse.value = 0;
    pulse.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 1150, easing: Easing.out(Easing.quad) }),
        withTiming(0, { duration: 0 })
      ),
      -1,
      false
    );
    return () => cancelAnimation(pulse);
  }, [pulse]);

  const ringStyle = useAnimatedStyle(() => ({
    opacity: 0.75 * (1 - pulse.value),
    transform: [{ scale: 1 + pulse.value * 1.5 }],
  }));

  return (
    <View
      style={{
        width: size + 6,
        height: size + 6,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Animated.View
        pointerEvents="none"
        style={[
          {
            position: "absolute",
            width: size,
            height: size,
            borderRadius: size / 2,
            backgroundColor: color,
          },
          ringStyle,
        ]}
      />
      <View
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: color,
        }}
      />
    </View>
  );
}

function SpringAction({
  onPress,
  disabled,
  className,
  style,
  children,
}: {
  onPress: () => void;
  disabled?: boolean;
  className?: string;
  style?: any;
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
          scale.value = withSpring(0.95, { damping: 16, stiffness: 320 });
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

function AnimatedEmptyCrossings({
  title,
  subtitle,
  ctaLabel,
  onScan,
}: {
  title: string;
  subtitle: string;
  ctaLabel: string;
  onScan: () => void;
}) {
  const breathe = useSharedValue(0);

  useEffect(() => {
    breathe.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 1450, easing: Easing.inOut(Easing.sin) }),
        withTiming(0, { duration: 1450, easing: Easing.inOut(Easing.sin) })
      ),
      -1,
      false
    );
    return () => cancelAnimation(breathe);
  }, [breathe]);

  const haloStyle = useAnimatedStyle(() => ({
    opacity: 0.22 + breathe.value * 0.3,
    transform: [{ scale: 0.94 + breathe.value * 0.18 }],
  }));

  return (
    <Animated.View entering={FadeInDown.duration(380)} className="py-20 items-center px-6">
      <View
        style={{ width: 96, height: 96, alignItems: "center", justifyContent: "center" }}
        className="mb-4"
      >
        <Animated.View
          pointerEvents="none"
          style={[
            {
              position: "absolute",
              width: 96,
              height: 96,
              borderRadius: 48,
              backgroundColor: "rgba(255, 0, 127, 0.2)",
              borderWidth: 1,
              borderColor: "rgba(255, 0, 127, 0.45)",
            },
            haloStyle,
          ]}
        />
        <View className="h-16 w-16 rounded-full bg-pink-500/15 border border-pink-500/45 items-center justify-center">
          <Footprints size={28} color="#FF007F" />
        </View>
      </View>
      <Text className="text-white text-base font-black text-center">{title}</Text>
      <Text className="text-zinc-400 text-xs text-center mt-1.5 max-w-xs leading-5">
        {subtitle}
      </Text>
      <SpringAction
        onPress={onScan}
        style={{
          marginTop: 20,
          shadowColor: "#FF007F",
          shadowOpacity: 0.38,
          shadowRadius: 12,
          elevation: 5,
        }}
        className="rounded-2xl bg-[#FF007F] px-6 py-3.5"
      >
        <Text className="text-xs font-black text-white">{ctaLabel}</Text>
      </SpringAction>
    </Animated.View>
  );
}

export default function CrossedPathsScreen() {
  const router = useRouter();
  const { setUser, showToast } = useUser();
  const { lang } = useI18n();
  const isTr = lang === "tr";

  const [rows, setRows] = useState<CrossingItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [locModalOpen, setLocModalOpen] = useState(false);
  const [connectingId, setConnectingId] = useState<string | null>(null);
  const [bgStatus, setBgStatus] = useState<BackgroundTrackingStatus>({
    supported: Platform.OS !== "web",
    foregroundGranted: false,
    backgroundGranted: false,
    isRunning: false,
    optedIn: false,
  });
  const [bgBusy, setBgBusy] = useState(false);

  const refreshBgStatus = useCallback(async () => {
    const st = await getBackgroundTrackingStatus();
    setBgStatus(st);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const list = await apiGet<CrossingItem[]>("/api/crossings");
      setRows(list);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Error", "error");
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void load();
    void refreshBgStatus();
  }, [load, refreshBgStatus]);

  const handleToggleBackground = async (next: boolean) => {
    if (bgBusy) return;
    setBgBusy(true);
    try {
      if (next) {
        const res = await startCrossedPathsBackgroundTracking({ requestPermissions: true });
        if (res.ok) {
          showToast(
            isTr
              ? "Arka plan Kesişen Yollar takibi açıldı (pil dostu · 150m / 5 dk)"
              : "Background Crossed Paths enabled (battery-friendly · 150m / 5m)",
            "success"
          );
        } else if (res.reason === "background_denied") {
          showToast(
            isTr
              ? "Arka plan takibi için cihaz ayarlarından konumu 'Her Zaman' olarak seçmelisin."
              : "Choose 'Always' location access in device settings for background tracking.",
            "error"
          );
        } else if (res.reason === "foreground_denied") {
          showToast(
            isTr ? "Önce konum izni vermelisin." : "Please grant location permission first.",
            "error"
          );
        } else {
          showToast(
            res.message ||
              (isTr ? "Arka plan takibi başlatılamadı." : "Could not start tracking."),
            "error"
          );
        }
      } else {
        await stopCrossedPathsBackgroundTracking();
        showToast(
          isTr ? "Arka plan konum takibi kapatıldı." : "Background location tracking turned off.",
          "info"
        );
      }
    } finally {
      await refreshBgStatus();
      setBgBusy(false);
    }
  };

  const handleChat = async (item: CrossingItem) => {
    if (connectingId) return;
    setConnectingId(item.id);
    try {
      const res = await apiPost<{ ok: boolean; matched: boolean; thread_id: string }>(
        `/api/crossings/${item.id}/connect`,
        {}
      );
      if (res.thread_id) {
        router.push(`/chat/${res.thread_id}` as any);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Error", "error");
    } finally {
      setConnectingId(null);
    }
  };

  const handleWave = async (targetId: string, name: string) => {
    try {
      await apiPost("/api/wave", { target_user_id: targetId });
      showToast(isTr ? `${name} kişisine el salladın! 👋` : `Waved at ${name}! 👋`, "success");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Error", "error");
    }
  };

  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: "#09090b" }}>
      {/* Header */}
      <Animated.View
        entering={FadeInDown.duration(300)}
        className="flex-row items-center justify-between px-4 py-3 border-b border-zinc-900"
      >
        <View className="flex-row items-center gap-2.5 flex-1 min-w-0 pr-2">
          <Pressable
            onPress={() =>
              router.canGoBack() ? router.back() : router.replace("/(tabs)/pulse" as any)
            }
            className="h-10 w-10 items-center justify-center rounded-full bg-zinc-900 border border-zinc-800 active:bg-zinc-800"
          >
            <ChevronLeft size={22} color="#ffffff" />
          </Pressable>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text className="text-lg font-black text-white" numberOfLines={1}>
              {isTr ? "🧭 Kesişen Yollar" : "🧭 Crossed Paths"}
            </Text>
            <Text className="text-xs text-zinc-400" numberOfLines={1}>
              {isTr
                ? "Gerçek hayatta yollarının kesiştiği kişiler & noktalar"
                : "People you crossed paths with & exact spots"}
            </Text>
          </View>
        </View>

        <SpringAction
          onPress={() => setLocModalOpen(true)}
          className="h-9 px-3.5 flex-row items-center gap-1.5 rounded-full bg-pink-500/20 border border-pink-500/50"
        >
          <RefreshCw size={13} color="#f472b6" />
          <Text className="text-[11px] font-black text-pink-200">
            {isTr ? "Tara" : "Scan"}
          </Text>
        </SpringAction>
      </Animated.View>

      {loading ? (
        <View className="flex-1 items-center justify-center">
          <AppLoader size="lg" accentColor="#FF007F" />
        </View>
      ) : (
        <FlatList
          style={{ flex: 1 }}
          data={rows}
          keyExtractor={(item) => item.id}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ padding: 14, paddingBottom: 40, gap: 12 }}
          ListHeaderComponent={
            <Animated.View
              entering={FadeInDown.delay(40).duration(340)}
              className={`rounded-3xl border p-4 gap-2.5 ${
                bgStatus.isRunning
                  ? "border-emerald-500/40 bg-emerald-950/15"
                  : "border-zinc-800/90 bg-zinc-900/80"
              }`}
            >
              <View className="flex-row items-center justify-between gap-3">
                <View className="flex-row items-center gap-2.5 flex-1 min-w-0">
                  <View
                    className={`h-10 w-10 rounded-2xl items-center justify-center border ${
                      bgStatus.isRunning
                        ? "bg-emerald-500/15 border-emerald-500/45"
                        : "bg-pink-500/15 border-pink-500/40"
                    }`}
                  >
                    <Radio size={18} color={bgStatus.isRunning ? "#34d399" : "#FF007F"} />
                  </View>
                  <View className="flex-1 min-w-0">
                    <View className="flex-row items-center gap-1.5 flex-wrap">
                      <SonarDot
                        color={bgStatus.isRunning ? "#34d399" : "#FF007F"}
                        size={6}
                      />
                      <Text className="text-xs font-black text-white" numberOfLines={1}>
                        {isTr
                          ? "Pil Dostu Arka Plan Takibi"
                          : "Battery-Friendly Background Tracking"}
                      </Text>
                      {bgStatus.isRunning ? (
                        <View className="rounded-full bg-emerald-500/20 border border-emerald-400/40 px-2 py-0.5">
                          <Text className="text-[9px] font-black text-emerald-200">
                            {isTr ? "AKTİF" : "LIVE"}
                          </Text>
                        </View>
                      ) : null}
                    </View>
                    <Text className="text-[11px] text-zinc-400 mt-0.5 leading-4">
                      {Platform.OS === "web"
                        ? isTr
                          ? "Arka plan GPS takibi iOS/Android uygulamasında çalışır. Web'de 'Tara' ile anlık konum paylaşabilirsin."
                          : "Background GPS tracking runs in iOS/Android builds. Use 'Scan' on web."
                        : isTr
                          ? "150m hareket / 5 dk aralıkla gerçek kesişimleri (250m · ±60 dk) otomatik yakalar."
                          : "Detects real intersections (250m · ±60m) every 150m / 5 min without draining battery."}
                    </Text>
                  </View>
                </View>
                {Platform.OS !== "web" ? (
                  <Switch
                    value={bgStatus.isRunning}
                    disabled={bgBusy}
                    onValueChange={(v) => void handleToggleBackground(v)}
                    trackColor={{ false: "#27272a", true: "#FF007F" }}
                    thumbColor="#ffffff"
                  />
                ) : null}
              </View>
              <View className="flex-row items-center gap-1.5 rounded-xl bg-zinc-950/85 border border-zinc-800/75 px-3 py-2">
                <ShieldCheck size={13} color="#34d399" />
                <Text className="text-[10px] text-zinc-400 flex-1">
                  {isTr
                    ? "Konum izlerin 7 gün sonra otomatik silinir; tam adresin asla diğer kullanıcılara gösterilmez."
                    : "Location breadcrumbs auto-expire after 7 days; exact addresses are never revealed."}
                </Text>
              </View>
            </Animated.View>
          }
          ListEmptyComponent={
            <AnimatedEmptyCrossings
              title={isTr ? "Henüz Kesişim Kaydı Yok" : "No Crossed Paths Yet"}
              subtitle={
                isTr
                  ? "Konum iznini açtığında yakınından geçtiğin Dambull kullanıcıları ve kesiştiğiniz mekanlar burada görünecek."
                  : "Enable location permission to discover people you pass by in real life."
              }
              ctaLabel={isTr ? "Konumumu Tara 📍" : "Scan My Location 📍"}
              onScan={() => setLocModalOpen(true)}
            />
          }
          renderItem={({ item, index }) => {
            const av = optimizeImageUrl(item.user.avatar_url, "avatar");
            const uniqueSpots = Array.from(
              new Set(
                [
                  item.last_location_name,
                  ...(item.spots || []).map((s) => s.place),
                ].filter(Boolean) as string[]
              )
            ).slice(0, 4);

            return (
              <Animated.View
                entering={FadeInDown.delay(Math.min(index, 8) * 55).duration(360)}
                style={{
                  shadowColor: "#FF007F",
                  shadowOpacity: 0.14,
                  shadowRadius: 14,
                  elevation: 3,
                }}
                className="rounded-3xl border border-pink-500/30 bg-zinc-900/85 p-4 gap-3"
              >
                <Pressable
                  onPress={() => router.push(`/profile/${item.user.id}` as any)}
                  className="flex-row items-center gap-3 active:opacity-85"
                >
                  <View className="relative">
                    <View
                      style={{
                        width: 60,
                        height: 60,
                        borderRadius: 18,
                        padding: 2,
                        borderWidth: 2,
                        borderColor: "#FF007F",
                        backgroundColor: "#09090b",
                      }}
                    >
                      {av ? (
                        <Image
                          source={{ uri: av }}
                          style={{ width: "100%", height: "100%", borderRadius: 14 }}
                          resizeMode="cover"
                        />
                      ) : (
                        <View className="w-full h-full rounded-2xl bg-zinc-800 items-center justify-center">
                          <Text className="text-lg font-black text-white">
                            {item.user.name.slice(0, 1)}
                          </Text>
                        </View>
                      )}
                    </View>
                    <View
                      style={{
                        position: "absolute",
                        bottom: -5,
                        right: -5,
                        borderRadius: 999,
                        backgroundColor: "#FF007F",
                        paddingHorizontal: 7,
                        paddingVertical: 2,
                        borderWidth: 2,
                        borderColor: "#18181b",
                      }}
                    >
                      <Text className="text-[10px] font-black text-white">
                        {item.crossing_count}x
                      </Text>
                    </View>
                  </View>

                  <View className="flex-1 min-w-0">
                    <View className="flex-row items-center gap-1.5">
                      <Text
                        className="text-base font-black text-white flex-shrink"
                        numberOfLines={1}
                      >
                        {item.user.name}
                        {item.user.age ? `, ${item.user.age}` : ""}
                      </Text>
                      {item.user.is_verified ? <BadgeCheck size={14} color="#38bdf8" /> : null}
                    </View>
                    <Text className="text-xs font-bold text-pink-300 mt-0.5">
                      {isTr
                        ? `Yollarınız ${item.crossing_count} kez kesişti!`
                        : `Crossed paths ${item.crossing_count} times!`}
                    </Text>
                    <View className="flex-row items-center gap-2 mt-0.5 flex-wrap">
                      <Text className="text-[11px] text-zinc-500">
                        {isTr ? "Son kesişim: " : "Last crossed: "}
                        {formatRelativeTime(item.last_crossed_at, lang)}
                      </Text>
                      {item.user.live_vibe ? (
                        <View className="flex-row items-center gap-1">
                          <Sparkles size={10} color="#f472b6" />
                          <Text className="text-[10px] font-semibold text-pink-200/85">
                            {translateProfileOption(item.user.live_vibe, lang)}
                          </Text>
                        </View>
                      ) : null}
                    </View>
                  </View>
                </Pressable>

                {/* Kesişilen Noktalar & Detaylı Konum Geçmişi */}
                <View className="rounded-2xl border border-pink-500/25 bg-zinc-950/90 p-3 gap-2">
                  <View className="flex-row items-center justify-between gap-2">
                    <View className="flex-row items-center gap-1.5 flex-1 min-w-0">
                      <View className="h-5 w-5 rounded-md bg-pink-600 items-center justify-center">
                        <XIcon size={11} color="#ffffff" strokeWidth={3} />
                      </View>
                      <Text
                        className="text-[11px] font-black uppercase tracking-wider text-pink-300"
                        numberOfLines={1}
                      >
                        {isTr ? "Kesişilen Mahalle & Noktalar" : "Exact Crossing Spots"}
                      </Text>
                    </View>
                    {item.last_lat != null && item.last_lng != null ? (
                      <SpringAction
                        onPress={() =>
                          router.push({
                            pathname: "/(tabs)/map",
                            params: {
                              focusLat: String(item.last_lat),
                              focusLng: String(item.last_lng),
                              focusCrossingId: item.id,
                            },
                          } as any)
                        }
                        className="flex-row items-center gap-1 rounded-full bg-pink-500/15 border border-pink-500/40 px-2.5 py-1"
                      >
                        <Navigation size={10} color="#f472b6" />
                        <Text className="text-[10px] font-black text-pink-200">
                          {isTr ? "Haritada Gör" : "View on Map"}
                        </Text>
                      </SpringAction>
                    ) : null}
                  </View>

                  {item.spots && item.spots.length > 0 ? (
                    <View className="gap-1.5">
                      {item.spots.slice(0, 5).map((sp, idx) => (
                        <View
                          key={`${sp.place}-${sp.at}-${idx}`}
                          className="flex-row items-center justify-between rounded-xl bg-zinc-900/90 px-3 py-2 border border-zinc-800/80"
                        >
                          <View className="flex-row items-center gap-2 flex-1 min-w-0 pr-2">
                            <MapPin size={12} color="#f472b6" />
                            <Text className="text-xs font-bold text-zinc-100" numberOfLines={1}>
                              {sp.place ||
                                item.last_location_name ||
                                item.user.city ||
                                "İstanbul"}
                            </Text>
                            {sp.distance_m ? (
                              <Text className="text-[10px] font-semibold text-amber-300">
                                ~
                                {sp.distance_m < 1000
                                  ? `${sp.distance_m}m`
                                  : `${(sp.distance_m / 1000).toFixed(1)}km`}
                              </Text>
                            ) : null}
                          </View>
                          <View className="flex-row items-center gap-1">
                            <Clock size={10} color="#71717a" />
                            <Text className="text-[10px] text-zinc-400">
                              {formatRelativeTime(sp.at, lang)}
                            </Text>
                          </View>
                        </View>
                      ))}
                    </View>
                  ) : uniqueSpots.length > 0 ? (
                    <View className="flex-row flex-wrap gap-1.5">
                      {uniqueSpots.map((spot) => (
                        <View
                          key={spot}
                          className="flex-row items-center gap-1 rounded-full bg-zinc-900 border border-pink-500/30 px-2.5 py-1"
                        >
                          <MapPin size={10} color="#f472b6" />
                          <Text className="text-[11px] font-semibold text-zinc-200">{spot}</Text>
                        </View>
                      ))}
                    </View>
                  ) : null}
                </View>

                {/* Aksiyonlar */}
                <View className="flex-row gap-2">
                  <SpringAction
                    onPress={() => void handleWave(item.user.id, item.user.name)}
                    style={{ flex: 1 }}
                    className="h-11 flex-row items-center justify-center gap-1.5 rounded-xl border border-violet-500/45 bg-violet-950/35"
                  >
                    <Hand size={14} color="#c4b5fd" />
                    <Text className="text-xs font-black text-violet-200">
                      {isTr ? "El Salla" : "Wave"}
                    </Text>
                  </SpringAction>
                  <SpringAction
                    onPress={() => void handleChat(item)}
                    disabled={connectingId === item.id}
                    style={{
                      flex: 1,
                      shadowColor: "#FF007F",
                      shadowOpacity: 0.32,
                      shadowRadius: 10,
                      elevation: 4,
                    }}
                    className="h-11 flex-row items-center justify-center gap-1.5 rounded-xl bg-[#FF007F]"
                  >
                    {connectingId === item.id ? (
                      <AppLoader size="xs" accentColor="#ffffff" />
                    ) : (
                      <>
                        <MessageCircle size={14} color="#ffffff" />
                        <Text className="text-xs font-black text-white">
                          {item.thread_id || item.is_matched
                            ? isTr
                              ? "Sohbete Git"
                              : "Open Chat"
                            : isTr
                              ? "Eşleş & Mesaj At"
                              : "Match & Message"}
                        </Text>
                      </>
                    )}
                  </SpringAction>
                </View>
              </Animated.View>
            );
          }}
        />
      )}

      <LocationPermissionModal
        visible={locModalOpen}
        onClose={() => setLocModalOpen(false)}
        onLocationUpdated={({ lat, lng, city }, updated) => {
          if (updated) setUser(updated);
          void apiPost("/api/location/ping", { lat, lng, location_name: city || undefined })
            .then(() => void load())
            .catch(() => void load());
        }}
      />
    </SafeAreaView>
  );
}
