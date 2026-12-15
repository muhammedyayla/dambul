import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  View,
  Text,
  Pressable,
  Image,
  Modal,
  TextInput,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  useWindowDimensions,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import * as Location from "expo-location";
import {
  MapPin,
  Search,
  X,
  ChevronRight,
  Navigation,
  Globe,
  Building2,
  ChevronDown,
  Crosshair,
  Dices,
  SmilePlus,
  Check,
  Sparkles,
  Grid2X2,
  Map as MapIcon,
  Hand,
  Plus,
  ChevronLeft,
  BadgeCheck,
  Trash2,
  Heart,
  MessageCircle,
  Send,
  ShieldCheck,
} from "lucide-react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { apiDelete, apiGet, apiPost } from "../../src/api";
import { useUser } from "../../src/context/UserContext";
import { useI18n } from "../../src/i18n";
import { formatRelativeTime } from "../../src/lib/time";
import { openProfile } from "../../src/lib/openProfile";
import { optimizeImageUrl } from "../../src/lib/imageUrl";
import type { MapBounds } from "../../src/lib/mapCluster";
import { DiscoveryMap } from "../../src/components/DiscoveryMap";
import { EmojiChatModal } from "../../src/components/EmojiChatModal";
import { LocationPermissionModal } from "../../src/components/LocationPermissionModal";
import { ProfileDetailView, type ProfileDetailUser } from "../../src/components/ProfileDetailView";
import { AppLoader } from "../../src/components/AppLoader";
import { ProfileCompletionBanner } from "../../src/components/ProfileCompletionBanner";
import type {
  DestinationPin,
  DiscoveryMapHandle,
  MapCrossing,
  MapUser,
  MapVibe,
} from "../../src/components/DiscoveryMap.types";

type LocationOption = {
  id: string;
  title: string;
  subtitle: string;
  category: "district" | "city" | "world";
  lat: number;
  lng: number;
  delta: number;
};

type NominatimResult = {
  place_id: number;
  name?: string;
  display_name: string;
  lat: string;
  lon: string;
  type: string;
  addresstype?: string;
  address?: {
    country_code?: string;
  };
};

async function searchNominatimLocations(
  query: string,
  lang: string,
  signal: AbortSignal
): Promise<LocationOption[]> {
  const response = await fetch(
    `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query)}&addressdetails=1&limit=10&accept-language=${encodeURIComponent(lang)}`,
    { headers: { Accept: "application/json" }, signal }
  );
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }

  const results = (await response.json()) as NominatimResult[];
  return results.flatMap((result) => {
    const lat = Number(result.lat);
    const lng = Number(result.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return [];

    const address = result.address ?? {};
    const isCity =
      ["city", "town", "municipality", "village"].includes(result.type) ||
      ["city", "town", "municipality", "village"].includes(result.addresstype ?? "");
    const isWorld = Boolean(address.country_code && address.country_code !== "tr");
    const title = result.name?.trim() || result.display_name.split(",")[0];
    const subtitle = result.display_name.split(",").slice(1, 4).join(",").trim();

    return [
      {
        id: `nominatim-${result.place_id}`,
        title,
        subtitle,
        category: isWorld ? "world" : isCity ? "city" : "district",
        lat,
        lng,
        delta: isCity ? 0.14 : 0.04,
      } satisfies LocationOption,
    ];
  });
}

const POPULAR_LOCATIONS: LocationOption[] = [
  { id: "ist-all", title: "İstanbul", subtitle: "Marmara, Türkiye", category: "city", lat: 41.018, lng: 29.005, delta: 0.18 },
  { id: "ist-kadikoy", title: "Kadıköy", subtitle: "İstanbul", category: "district", lat: 40.9927, lng: 29.0277, delta: 0.045 },
  { id: "ist-moda", title: "Moda", subtitle: "Kadıköy, İstanbul", category: "district", lat: 40.9835, lng: 29.027, delta: 0.03 },
  { id: "ist-bagdat", title: "Bağdat Caddesi", subtitle: "Kadıköy, İstanbul", category: "district", lat: 40.965, lng: 29.072, delta: 0.04 },
  { id: "ist-besiktas", title: "Beşiktaş", subtitle: "İstanbul", category: "district", lat: 41.0428, lng: 29.0077, delta: 0.045 },
  { id: "ist-bebek", title: "Bebek", subtitle: "Beşiktaş, İstanbul", category: "district", lat: 41.0772, lng: 29.0435, delta: 0.03 },
  { id: "ist-ortakoy", title: "Ortaköy", subtitle: "Beşiktaş, İstanbul", category: "district", lat: 41.0478, lng: 29.0267, delta: 0.03 },
  { id: "ist-arnavutkoy", title: "Arnavutköy", subtitle: "Beşiktaş, İstanbul", category: "district", lat: 41.0672, lng: 29.0432, delta: 0.03 },
  { id: "ist-sisli", title: "Şişli", subtitle: "İstanbul", category: "district", lat: 41.0602, lng: 28.9877, delta: 0.045 },
  { id: "ist-nisantasi", title: "Nişantaşı", subtitle: "Şişli, İstanbul", category: "district", lat: 41.052, lng: 28.992, delta: 0.03 },
  { id: "ist-karakoy", title: "Karaköy", subtitle: "Beyoğlu, İstanbul", category: "district", lat: 41.0244, lng: 28.976, delta: 0.03 },
  { id: "ist-cihangir", title: "Cihangir", subtitle: "Beyoğlu, İstanbul", category: "district", lat: 41.0325, lng: 28.983, delta: 0.03 },
  { id: "ist-galata", title: "Galata", subtitle: "Beyoğlu, İstanbul", category: "district", lat: 41.0258, lng: 28.9742, delta: 0.03 },
  { id: "ist-maslak", title: "Maslak", subtitle: "Sarıyer, İstanbul", category: "district", lat: 41.1088, lng: 29.0205, delta: 0.045 },
  { id: "ist-tarabya", title: "Tarabya", subtitle: "Sarıyer, İstanbul", category: "district", lat: 41.1398, lng: 29.0562, delta: 0.04 },
  { id: "ist-kuzguncuk", title: "Kuzguncuk", subtitle: "Üsküdar, İstanbul", category: "district", lat: 41.0352, lng: 29.0306, delta: 0.03 },
  { id: "ist-uskudar", title: "Üsküdar", subtitle: "İstanbul", category: "district", lat: 41.0264, lng: 29.0157, delta: 0.045 },
  { id: "ist-bakirkoy", title: "Bakırköy", subtitle: "İstanbul", category: "district", lat: 40.978, lng: 28.8744, delta: 0.05 },
  { id: "ist-florya", title: "Florya", subtitle: "Bakırköy, İstanbul", category: "district", lat: 40.9723, lng: 28.7981, delta: 0.04 },
  { id: "ist-atasehir", title: "Ataşehir", subtitle: "İstanbul", category: "district", lat: 40.988, lng: 29.108, delta: 0.05 },
  { id: "city-ank", title: "Ankara", subtitle: "Türkiye", category: "city", lat: 39.9208, lng: 32.8541, delta: 0.1 },
  { id: "city-izm", title: "İzmir", subtitle: "Türkiye", category: "city", lat: 38.4237, lng: 27.1428, delta: 0.1 },
  { id: "city-ant", title: "Antalya", subtitle: "Türkiye", category: "city", lat: 36.8841, lng: 30.7056, delta: 0.1 },
  { id: "world-berlin", title: "Berlin", subtitle: "Germany", category: "world", lat: 52.52, lng: 13.405, delta: 0.12 },
  { id: "world-london", title: "London", subtitle: "UK", category: "world", lat: 51.5074, lng: -0.1278, delta: 0.12 },
  { id: "world-paris", title: "Paris", subtitle: "France", category: "world", lat: 48.8566, lng: 2.3522, delta: 0.12 },
];

const MAP_EMOJI_OPTIONS = [
  { emoji: "☕", category: "coffee" },
  { emoji: "🔥", category: "general" },
  { emoji: "🎉", category: "party" },
  { emoji: "🎶", category: "music" },
  { emoji: "🍕", category: "food" },
  { emoji: "💬", category: "chat" },
  { emoji: "🏃", category: "sport" },
  { emoji: "🌙", category: "nightlife" },
  { emoji: "🍻", category: "drink" },
  { emoji: "🎨", category: "art" },
  { emoji: "🌊", category: "beach" },
  { emoji: "🎮", category: "game" },
  { emoji: "❤️", category: "love" },
  { emoji: "✈️", category: "general" },
  { emoji: "🎬", category: "art" },
  { emoji: "🕺", category: "party" },
] as const;

const NearbyGridCard = React.memo(function NearbyGridCard({
  item,
  width,
  isWaved,
  onPress,
  onWave,
}: {
  item: MapUser;
  width: number;
  isWaved: boolean;
  onPress: (id: string) => void;
  onWave: (id: string, name: string) => void;
}) {
  const cardImg = optimizeImageUrl(item.avatar_url, "card");
  return (
    <Pressable
      onPress={() => onPress(item.id)}
      className="rounded-3xl border border-zinc-800/80 bg-zinc-900 overflow-hidden relative active:opacity-90"
      style={{ width, height: 220 }}
    >
      {cardImg ? (
        <Image
          source={{ uri: cardImg }}
          className="w-full h-full"
          resizeMode="cover"
          fadeDuration={0}
        />
      ) : (
        <View className="w-full h-full bg-zinc-800 items-center justify-center">
          <Text className="text-4xl font-black text-zinc-600">{item.name.slice(0, 1)}</Text>
        </View>
      )}

      <View
        className="absolute inset-x-0 bottom-0 p-2.5 pt-6 justify-end"
        style={{ backgroundColor: "rgba(9, 9, 11, 0.84)" }}
      >
        <View className="flex-row items-center gap-1">
          <Text className="text-white font-black text-sm flex-shrink" numberOfLines={1}>
            {item.name}
            {item.age ? `, ${item.age}` : ""}
          </Text>
          {item.is_verified ? <BadgeCheck size={13} color="#38bdf8" /> : null}
        </View>
        <View className="flex-row items-center gap-1 mt-0.5">
          <MapPin size={11} color="#a78bfa" />
          <Text className="text-zinc-300 text-[11px] font-medium flex-shrink" numberOfLines={1}>
            {item.city || "İstanbul"}
            {item.distance_km != null ? ` · ${item.distance_km} km` : ""}
          </Text>
        </View>
      </View>

      <Pressable
        onPress={(e) => {
          e.stopPropagation();
          onWave(item.id, item.name);
        }}
        className={`absolute top-2 right-2 h-9 w-9 items-center justify-center rounded-full border ${
          isWaved ? "bg-emerald-600 border-emerald-400" : "bg-black/70 border-violet-500/50"
        }`}
      >
        {isWaved ? (
          <Check size={16} color="#ffffff" strokeWidth={2.5} />
        ) : (
          <Hand size={16} color="#c4b5fd" strokeWidth={2.2} />
        )}
      </Pressable>
    </Pressable>
  );
});

export default function MapScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width: screenWidth } = useWindowDimensions();
  const mapRef = useRef<DiscoveryMapHandle>(null);
  const fetchAbortRef = useRef<AbortController | null>(null);
  const isAuthedRef = useRef(false);

  const { user, setUser, config, refreshUser, showToast } = useUser();
  const { t, lang } = useI18n();
  const [locationPromptOpen, setLocationPromptOpen] = useState(false);

  const [users, setUsers] = useState<MapUser[]>([]);
  const [vibePosts, setVibePosts] = useState<MapVibe[]>([]);
  const [viewMode, setViewMode] = useState<"map" | "grid">("map");
  const [wavedUsers, setWavedUsers] = useState<Record<string, boolean>>({});

  // Search Modal
  const [searchModalOpen, setSearchModalOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [geocodedLocations, setGeocodedLocations] = useState<LocationOption[]>([]);
  const [searchingLocations, setSearchingLocations] = useState(false);
  const [locationSearchError, setLocationSearchError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"all" | "district" | "city" | "world">("all");
  const [selectedLocationLabel, setSelectedLocationLabel] = useState<string | null>(null);
  const [destinationMarker, setDestinationMarker] = useState<DestinationPin | null>(null);

  // Emoji Drop & Vibe Modal
  const [vibeListOpen, setVibeListOpen] = useState(false);
  const [loadingVibes, setLoadingVibes] = useState(false);
  const [vibeSheet, setVibeSheet] = useState<"list" | "create" | "location">("list");
  const [vibeTitle, setVibeTitle] = useState("");
  const [vibeEmoji, setVibeEmoji] = useState<string>("☕");
  const [vibeCategory, setVibeCategory] = useState<string>("coffee");
  const [vibeLocation, setVibeLocation] = useState<string>("");
  const [vibeCoords, setVibeCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [pickerSearch, setPickerSearch] = useState("");
  const [pickerLocations, setPickerLocations] = useState<LocationOption[]>([]);
  const [searchingPickerLocations, setSearchingPickerLocations] = useState(false);
  const [pickerSearchError, setPickerSearchError] = useState<string | null>(null);
  const [submittingVibe, setSubmittingVibe] = useState(false);

  // Harita üzerinde herhangi bir noktaya dokunup doğrudan Emoji bırakma + anlık sohbet
  const [pickedSpot, setPickedSpot] = useState<{
    lat: number;
    lng: number;
    label: string;
    emoji: string;
  } | null>(null);
  const [quickSpotNote, setQuickSpotNote] = useState("");
  const [activeEmojiChatId, setActiveEmojiChatId] = useState<string | null>(null);
  const lastBoundsRef = useRef<MapBounds | null>(null);
  const destinationRef = useRef<DestinationPin | null>(null);
  destinationRef.current = destinationMarker;

  // Harita üzerinden açılan tam kaydırılabilir Profil Modalı
  const [selectedProfileId, setSelectedProfileId] = useState<string | null>(null);
  const [selectedProfile, setSelectedProfile] = useState<ProfileDetailUser | null>(null);
  const [loadingProfileModal, setLoadingProfileModal] = useState(false);

  // Kesişen Yollar ("✕" ikonları haritada)
  const routeParams = useLocalSearchParams<{
    focusLat?: string;
    focusLng?: string;
    focusCrossingId?: string;
  }>();
  const [crossings, setCrossings] = useState<MapCrossing[]>([]);
  const [selectedCrossing, setSelectedCrossing] = useState<MapCrossing | null>(null);
  const [openingCrossingChat, setOpeningCrossingChat] = useState(false);

  const loadCrossings = useCallback(async () => {
    try {
      const list = await apiGet<MapCrossing[]>("/api/crossings");
      setCrossings(Array.isArray(list) ? list : []);
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    const fLat = Number(routeParams.focusLat);
    const fLng = Number(routeParams.focusLng);
    if (Number.isFinite(fLat) && Number.isFinite(fLng)) {
      setViewMode("map");
      setTimeout(() => {
        mapRef.current?.flyTo(fLat, fLng, { zoom: 14.5 });
      }, 250);
    }
    if (routeParams.focusCrossingId && crossings.length > 0) {
      const found = crossings.find((c) => c.id === routeParams.focusCrossingId);
      if (found) setSelectedCrossing(found);
    }
  }, [routeParams.focusLat, routeParams.focusLng, routeParams.focusCrossingId, crossings]);

  const handleCrossingChat = useCallback(
    async (c: MapCrossing) => {
      if (openingCrossingChat) return;
      setOpeningCrossingChat(true);
      try {
        const res = await apiPost<{ thread_id: string }>(`/api/crossings/${c.id}/connect`, {});
        if (res.thread_id) {
          setSelectedCrossing(null);
          router.push(`/chat/${res.thread_id}` as any);
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : t("common.error"), "error");
      } finally {
        setOpeningCrossingChat(false);
      }
    },
    [openingCrossingChat, router, showToast, t]
  );

  const gridColumns = screenWidth >= 960 ? 4 : screenWidth >= 600 ? 3 : 2;
  const gridItemWidth = Math.max(
    130,
    Math.floor((screenWidth - 32 - 12 * (gridColumns - 1)) / gridColumns)
  );

  // Yalnızca görünür harita sınırları içindeki veriyi iptal edilebilir (AbortController) şekilde çeker
  const fetchViewportData = useCallback(async (bounds: MapBounds) => {
    lastBoundsRef.current = bounds;
    if (!isAuthedRef.current) return;
    fetchAbortRef.current?.abort();
    const controller = new AbortController();
    fetchAbortRef.current = controller;

    const padLat = Math.max(bounds.latitudeDelta * 0.25, 0.02);
    const padLng = Math.max(bounds.longitudeDelta * 0.25, 0.02);
    const params = new URLSearchParams({
      minLat: String((bounds.minLat - padLat).toFixed(5)),
      maxLat: String((bounds.maxLat + padLat).toFixed(5)),
      minLng: String((bounds.minLng - padLng).toFixed(5)),
      maxLng: String((bounds.maxLng + padLng).toFixed(5)),
    });
    if (destinationRef.current) {
      params.set("ignoreDistance", "1");
    }

    try {
      const [nearbyRes, vibesRes] = await Promise.all([
        apiGet<MapUser[]>(`/api/users/nearby?${params.toString()}`, {
          signal: controller.signal,
        }),
        apiGet<MapVibe[]>(`/api/vibe/posts?${params.toString()}`, {
          signal: controller.signal,
        }),
      ]);
      if (controller.signal.aborted) return;
      setUsers(nearbyRes.filter((u) => u.lat != null && u.lng != null));
      setVibePosts(vibesRes);
    } catch (err: any) {
      if (err?.name === "AbortError") return;
    }
  }, []);

  // Auth doğrulama + ilk yükleme
  useEffect(() => {
    let cancelled = false;

    async function initAuth() {
      const me = user || (await refreshUser({ silent: true }));
      if (cancelled) return;
      if (!me) {
        router.replace("/login");
        return;
      }
      if (!me.gender?.trim()) {
        router.replace("/gender");
        return;
      }
      isAuthedRef.current = true;
      const lat = me.lat ?? 41.018;
      const lng = me.lng ?? 29.005;
      const delta = 360 / Math.pow(2, config.default_map_zoom || 11);
      void fetchViewportData({
        minLat: lat - delta / 2,
        maxLat: lat + delta / 2,
        minLng: lng - delta / 2,
        maxLng: lng + delta / 2,
        latitudeDelta: delta,
        longitudeDelta: delta,
      });
      void loadCrossings();

      // İlk girişte kullanıcıya nazikçe konum izni sor (App Store / Play Store uyumlu)
      try {
        const prompted = await AsyncStorage.getItem("dambul_location_prompted");
        if (!prompted && !cancelled) {
          await AsyncStorage.setItem("dambul_location_prompted", "1");
          setTimeout(() => {
            if (!cancelled) setLocationPromptOpen(true);
          }, 900);
        }
      } catch {
        /* ignore */
      }
    }

    void initAuth();
    return () => {
      cancelled = true;
      fetchAbortRef.current?.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Preferences değiştiğinde haritadaki profilleri gerçek zamanlı yeniden filtrele
  const prefSignature = `${user?.pref_gender ?? ""}|${user?.pref_age_min ?? ""}|${user?.pref_age_max ?? ""}|${user?.pref_distance_km ?? ""}|${user?.pref_height_min ?? ""}|${user?.pref_height_max ?? ""}`;
  useEffect(() => {
    if (!isAuthedRef.current || !lastBoundsRef.current) return;
    void fetchViewportData(lastBoundsRef.current);
  }, [prefSignature, fetchViewportData]);

  // Haritada herhangi bir noktaya basılınca pini bırak & ters geocode yap
  const handleMapTap = useCallback(
    (coords: { lat: number; lng: number }) => {
      const coordLabel = `${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)}`;
      setQuickSpotNote("");
      setPickedSpot({ lat: coords.lat, lng: coords.lng, label: coordLabel, emoji: "🔥" });

      void (async () => {
        try {
          const res = await fetch(
            `https://nominatim.openstreetmap.org/reverse?format=json&lat=${coords.lat}&lon=${coords.lng}&zoom=16&accept-language=${encodeURIComponent(lang)}`,
            { headers: { Accept: "application/json" } }
          );
          if (!res.ok) return;
          const data = (await res.json()) as {
            name?: string;
            display_name?: string;
            address?: {
              neighbourhood?: string;
              suburb?: string;
              town?: string;
              city_district?: string;
              city?: string;
            };
          };
          const a = data.address || {};
          const parts = [
            data.name || a.neighbourhood || a.suburb,
            a.city_district || a.town,
            a.city,
          ].filter(Boolean);
          const niceLabel =
            parts.length > 0
              ? Array.from(new Set(parts)).slice(0, 2).join(", ")
              : data.display_name?.split(",").slice(0, 2).join(",").trim() || coordLabel;
          setPickedSpot((prev) =>
            prev && Math.abs(prev.lat - coords.lat) < 0.0001 && Math.abs(prev.lng - coords.lng) < 0.0001
              ? { ...prev, label: niceLabel }
              : prev
          );
        } catch {
          /* koordinat etiketiyle devam et */
        }
      })();
    },
    [lang]
  );

  const handleQuickDropEmoji = useCallback(async () => {
    if (!pickedSpot || submittingVibe) return;
    setSubmittingVibe(true);
    try {
      const matchedOpt = MAP_EMOJI_OPTIONS.find((e) => e.emoji === pickedSpot.emoji);
      const created = await apiPost<MapVibe>("/api/vibe/posts", {
        title: quickSpotNote.trim() || `${pickedSpot.emoji} ${pickedSpot.label}`,
        emoji: pickedSpot.emoji,
        location_tag: pickedSpot.label,
        lat: pickedSpot.lat,
        lng: pickedSpot.lng,
        category: matchedOpt?.category || "general",
      });
      setVibePosts((prev) => [created, ...prev.filter((p) => p.id !== created.id)]);
      setPickedSpot(null);
      setQuickSpotNote("");
      showToast(t("map.emojiDropped"), "success");
      setActiveEmojiChatId(created.id);
    } catch (err) {
      showToast(err instanceof Error ? err.message : t("common.error"), "error");
    } finally {
      setSubmittingVibe(false);
    }
  }, [pickedSpot, quickSpotNote, submittingVibe, showToast, t]);

  const initialLat = user?.lat ?? 41.018;
  const initialLng = user?.lng ?? 29.005;
  const initialZoom = config.default_map_zoom || 11;

  const filteredLocations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (q.length >= 2) {
      return geocodedLocations.filter(
        (loc) => activeTab === "all" || loc.category === activeTab
      );
    }
    return POPULAR_LOCATIONS.filter((loc) => {
      const matchTab = activeTab === "all" || loc.category === activeTab;
      if (!matchTab) return false;
      if (!q) return true;
      return (
        loc.title.toLowerCase().includes(q) || loc.subtitle.toLowerCase().includes(q)
      );
    });
  }, [searchQuery, activeTab, geocodedLocations]);

  useEffect(() => {
    const query = searchQuery.trim();
    if (query.length < 2) {
      setGeocodedLocations([]);
      setSearchingLocations(false);
      setLocationSearchError(null);
      return;
    }

    const controller = new AbortController();
    setSearchingLocations(true);
    setLocationSearchError(null);
    const timeout = setTimeout(() => {
      void (async () => {
        try {
          const locations = await searchNominatimLocations(query, lang, controller.signal);
          if (!controller.signal.aborted) setGeocodedLocations(locations);
        } catch (error) {
          if (!controller.signal.aborted) {
            setLocationSearchError(
              error instanceof Error ? error.message : t("map.noResults")
            );
          }
        } finally {
          if (!controller.signal.aborted) setSearchingLocations(false);
        }
      })();
    }, 350);

    return () => {
      clearTimeout(timeout);
      controller.abort();
    };
  }, [searchQuery, lang, t]);

  const filteredPickerLocations = useMemo(() => {
    const query = pickerSearch.trim().toLowerCase();
    if (query.length >= 2) return pickerLocations;
    if (!query) return POPULAR_LOCATIONS;
    return POPULAR_LOCATIONS.filter(
      (location) =>
        location.title.toLowerCase().includes(query) ||
        location.subtitle.toLowerCase().includes(query)
    );
  }, [pickerSearch, pickerLocations]);

  useEffect(() => {
    const query = pickerSearch.trim();
    if (query.length < 2) {
      setPickerLocations([]);
      setSearchingPickerLocations(false);
      setPickerSearchError(null);
      return;
    }

    const controller = new AbortController();
    setSearchingPickerLocations(true);
    setPickerSearchError(null);
    const timeout = setTimeout(() => {
      void (async () => {
        try {
          const locations = await searchNominatimLocations(query, lang, controller.signal);
          if (!controller.signal.aborted) setPickerLocations(locations);
        } catch (error) {
          if (!controller.signal.aborted) {
            setPickerSearchError(
              error instanceof Error ? error.message : t("map.noResults")
            );
          }
        } finally {
          if (!controller.signal.aborted) setSearchingPickerLocations(false);
        }
      })();
    }, 350);

    return () => {
      clearTimeout(timeout);
      controller.abort();
    };
  }, [pickerSearch, lang, t]);

  // Harita/Izgara pinine tıklayınca tam kaydırılabilir Profil Modalını aç (kendi profiliyse Ayarlar)
  const handleUserPress = useCallback(
    (targetId: string) => {
      if (user?.id && targetId === user.id) {
        router.push("/settings" as any);
        return;
      }
      setPickedSpot(null);
      setSelectedProfileId(targetId);
      setSelectedProfile(null);
      setLoadingProfileModal(true);

      void (async () => {
        try {
          const prof = await apiGet<ProfileDetailUser>(`/api/users/${targetId}`);
          setSelectedProfile(prof);
          void apiPost("/api/profile-views", { viewed_id: targetId }).catch(() => undefined);
        } catch (err) {
          showToast(err instanceof Error ? err.message : "Error", "error");
          setSelectedProfileId(null);
        } finally {
          setLoadingProfileModal(false);
        }
      })();
    },
    [router, user?.id, showToast]
  );

  const handleModalVote = useCallback(
    async (type: "like" | "pass") => {
      if (!selectedProfile) return;
      try {
        const res = await apiPost<{ matched?: boolean; thread_id?: string | null }>("/api/likes", {
          to_user: selectedProfile.id,
          type,
        });
        setSelectedProfile((prev) => (prev ? { ...prev, existing_vote: type } : prev));
        if (type === "like") {
          if (res.matched && res.thread_id) {
            showToast(t("swipe.newMatch", { name: selectedProfile.name }), "success");
            setSelectedProfileId(null);
            router.push(`/chat/${res.thread_id}` as any);
          } else {
            showToast(`${selectedProfile.name} · ${t("swipe.liked")}`, "success");
          }
        } else {
          showToast(`${selectedProfile.name} · ${t("swipe.passed")}`, "info");
          setSelectedProfileId(null);
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : "Error", "error");
      }
    },
    [selectedProfile, showToast, t, router]
  );

  const handleModalStartChat = useCallback(async () => {
    if (!selectedProfile) return;
    try {
      const res = await apiPost<{ thread_id: string }>("/api/chat/threads", {
        other_user_id: selectedProfile.id,
      });
      setSelectedProfileId(null);
      if (res.thread_id) router.push(`/chat/${res.thread_id}` as any);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Error", "error");
    }
  }, [selectedProfile, router, showToast]);

  const handleVibePinPress = useCallback((vibeId: string) => {
    setPickedSpot(null);
    setActiveEmojiChatId(vibeId);
  }, []);

  const handleEmojiChatMessageCount = useCallback((vibeId: string, count: number) => {
    setVibePosts((prev) =>
      prev.map((p) => (p.id === vibeId ? { ...p, message_count: count } : p))
    );
  }, []);

  const navigateToLocation = useCallback(
    (loc: LocationOption) => {
      setSelectedLocationLabel(
        loc.subtitle ? `${loc.title}, ${loc.subtitle.split(",")[0]}` : loc.title
      );
      setDestinationMarker({
        latitude: loc.lat,
        longitude: loc.lng,
        title: loc.title,
      });
      setSearchModalOpen(false);
      if (viewMode === "grid") setViewMode("map");
      setTimeout(() => {
        mapRef.current?.flyTo(loc.lat, loc.lng, { delta: loc.delta });
      }, 100);
    },
    [viewMode]
  );

  const returnToUserLocation = useCallback(async () => {
    let lat = user?.lat ?? 41.018;
    let lng = user?.lng ?? 29.005;
    setSelectedLocationLabel(user?.city || t("map.istanbulAll"));
    setDestinationMarker(null);
    setSearchModalOpen(false);
    if (viewMode === "grid") setViewMode("map");

    // İzin zaten verilmişse cihazın güncel gerçek GPS koordinatını hızlıca oku
    try {
      if (Platform.OS === "web") {
        if (typeof navigator !== "undefined" && navigator.geolocation) {
          const fresh = await new Promise<GeolocationPosition | null>((resolve) => {
            const timer = setTimeout(() => resolve(null), 1600);
            navigator.geolocation.getCurrentPosition(
              (pos) => {
                clearTimeout(timer);
                resolve(pos);
              },
              () => {
                clearTimeout(timer);
                resolve(null);
              },
              { enableHighAccuracy: false, timeout: 1500, maximumAge: 60000 }
            );
          });
          if (fresh) {
            lat = fresh.coords.latitude;
            lng = fresh.coords.longitude;
          }
        }
      } else {
        const perm = await Location.getForegroundPermissionsAsync();
        if (perm.status === "granted") {
          const quick =
            (await Location.getLastKnownPositionAsync({ maxAge: 120000 })) ||
            (await Promise.race([
              Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
              new Promise<null>((r) => setTimeout(() => r(null), 1800)),
            ]));
          if (quick) {
            lat = quick.coords.latitude;
            lng = quick.coords.longitude;
          }
        }
      }
    } catch {
      /* fallback to user profile coords */
    }

    const targetZoom = Math.max(13.5, initialZoom);
    setTimeout(() => {
      mapRef.current?.cinematicFlyToLocation(lat, lng, targetZoom);
    }, 80);
  }, [user?.lat, user?.lng, user?.city, viewMode, initialZoom, t]);

  const rollDiceRandomCity = useCallback(() => {
    const hotspots = POPULAR_LOCATIONS.filter(
      (l) => l.category === "district" || l.category === "city"
    );
    const rand = hotspots[Math.floor(Math.random() * hotspots.length)];
    setSelectedLocationLabel(`${rand.title}, ${rand.subtitle.split(",")[0]}`);
    setDestinationMarker({
      latitude: rand.lat,
      longitude: rand.lng,
      title: rand.title,
    });
    if (viewMode === "grid") setViewMode("map");
    setTimeout(() => {
      mapRef.current?.flyTo(rand.lat, rand.lng, { delta: rand.delta });
    }, 100);
  }, [viewMode]);

  const handleWave = useCallback(
    async (targetUserId: string, targetName: string) => {
      if (wavedUsers[targetUserId]) {
        showToast(t("map.alreadyWaved", { name: targetName }), "info");
        return;
      }
      setWavedUsers((prev) => ({ ...prev, [targetUserId]: true }));
      showToast(t("map.waved", { name: targetName }), "success");
      try {
        await apiPost("/api/wave", { target_user_id: targetUserId });
      } catch (err) {
        setWavedUsers((prev) => ({ ...prev, [targetUserId]: false }));
        showToast(err instanceof Error ? err.message : "Error", "error");
      }
    },
    [wavedUsers, showToast, t]
  );

  const loadAllVibes = useCallback(async () => {
    setLoadingVibes(true);
    try {
      const list = await apiGet<MapVibe[]>("/api/vibe/posts");
      setVibePosts(list);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Error", "error");
    } finally {
      setLoadingVibes(false);
    }
  }, [showToast]);

  const handleOpenVibeList = useCallback(() => {
    setVibeSheet("list");
    setVibeListOpen(true);
    void loadAllVibes();
  }, [loadAllVibes]);

  const openCreateVibe = useCallback(() => {
    setVibeTitle("");
    setVibeEmoji("☕");
    setVibeCategory("coffee");
    setVibeLocation(user?.city || "Kadıköy, İstanbul");
    setVibeCoords(
      user?.lat != null && user?.lng != null
        ? { lat: user.lat, lng: user.lng }
        : { lat: 40.9927, lng: 29.0277 }
    );
    setPickerSearch("");
    setVibeSheet("create");
  }, [user?.city, user?.lat, user?.lng]);

  const handleCreateVibe = useCallback(async () => {
    if (!vibeLocation.trim()) return;
    const cleanTitle = vibeTitle.trim() || `${vibeEmoji} ${vibeLocation.trim()}`;

    setSubmittingVibe(true);
    try {
      const created = await apiPost<MapVibe>("/api/vibe/posts", {
        title: cleanTitle,
        emoji: vibeEmoji,
        location_tag: vibeLocation.trim(),
        lat: vibeCoords?.lat ?? user?.lat ?? 41.0082,
        lng: vibeCoords?.lng ?? user?.lng ?? 28.9784,
        category: vibeCategory,
      });

      setVibePosts((prev) => [created, ...prev.filter((p) => p.id !== created.id)]);
      setVibeTitle("");
      setPickedSpot(null);
      setVibeListOpen(false);
      setVibeSheet("list");
      showToast(t("map.emojiDropped"), "success");

      if (created.lat != null && created.lng != null) {
        mapRef.current?.flyTo(created.lat, created.lng, { zoom: 13.5 });
      }
      setActiveEmojiChatId(created.id);
    } catch (err) {
      showToast(err instanceof Error ? err.message : t("common.error"), "error");
    } finally {
      setSubmittingVibe(false);
    }
  }, [vibeTitle, vibeEmoji, vibeLocation, vibeCoords, vibeCategory, user?.lat, user?.lng, showToast, t]);

  const handleDeleteVibe = useCallback(
    async (vibeId: string) => {
      try {
        await apiDelete(`/api/vibe/posts/${vibeId}`);
        setVibePosts((prev) => prev.filter((p) => p.id !== vibeId));
        showToast(t("map.vibeDeleted"), "info");
      } catch (err) {
        showToast(err instanceof Error ? err.message : "Error", "error");
      }
    },
    [showToast, t]
  );

  const myThumb = useMemo(() => optimizeImageUrl(user?.avatar_url, "avatar"), [user?.avatar_url]);

  return (
    <View className="flex-1 bg-zinc-950">
      {viewMode === "map" ? (
        <DiscoveryMap
          ref={mapRef}
          initialLat={initialLat}
          initialLng={initialLng}
          initialZoom={initialZoom}
          users={users}
          vibes={vibePosts}
          crossings={crossings}
          destinationMarker={destinationMarker}
          pickedSpot={pickedSpot}
          onUserPress={handleUserPress}
          onVibePress={handleVibePinPress}
          onCrossingPress={(c) => setSelectedCrossing(c)}
          onBoundsChange={fetchViewportData}
          onMapPress={handleMapTap}
        />
      ) : (
        <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: "#09090b" }}>
          <View className="px-4 pt-2 pb-3 flex-row items-center justify-between gap-3">
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text className="text-xl font-black text-white" numberOfLines={1}>
                {t("map.aroundYou")}
              </Text>
              <Text className="text-xs text-zinc-400 mt-0.5" numberOfLines={1}>
                {t("map.activeInArea", { count: users.length })}
              </Text>
            </View>
            <View className="flex-row items-center gap-2">
              {user?.role === "admin" ? (
                <Pressable
                  accessibilityLabel="Yönetici Paneli"
                  onPress={() => router.push("/admin" as any)}
                  className="h-11 px-3 flex-row items-center gap-1.5 rounded-full border border-violet-400/70 bg-violet-950/90 active:bg-violet-900"
                >
                  <ShieldCheck size={16} color="#c4b5fd" />
                  <Text className="text-xs font-black text-violet-100">Admin</Text>
                </Pressable>
              ) : null}
              <Pressable
                onPress={() => router.push("/settings" as any)}
                className="h-11 w-11 items-center justify-center overflow-hidden rounded-full border-2 border-pink-500/80 bg-zinc-900"
              >
                {myThumb ? (
                  <Image source={{ uri: myThumb }} className="h-full w-full" resizeMode="cover" />
                ) : (
                  <Text className="text-sm font-bold text-white">
                    {user?.name ? user.name.slice(0, 1) : "D"}
                  </Text>
                )}
              </Pressable>
            </View>
          </View>

          <FlatList
            key={`grid-${gridColumns}`}
            data={users}
            keyExtractor={(item) => item.id}
            numColumns={gridColumns}
            initialNumToRender={8}
            maxToRenderPerBatch={6}
            windowSize={5}
            removeClippedSubviews={Platform.OS !== "web"}
            contentContainerStyle={{
              paddingHorizontal: 16,
              paddingTop: 8,
              paddingBottom: 100,
              gap: 12,
            }}
            columnWrapperStyle={{ gap: 12 }}
            ListEmptyComponent={
              <View className="py-24 items-center justify-center px-6">
                <Text className="text-zinc-300 text-base font-bold text-center">
                  {t("map.noProfilesNearby")}
                </Text>
                <Text className="text-zinc-500 text-xs mt-1 text-center">
                  {t("map.tryAnotherArea")}
                </Text>
              </View>
            }
            renderItem={({ item }) => (
              <NearbyGridCard
                item={item}
                width={gridItemWidth}
                isWaved={Boolean(wavedUsers[item.id])}
                onPress={handleUserPress}
                onWave={(id, name) => void handleWave(id, name)}
              />
            )}
          />
        </SafeAreaView>
      )}

      {/* TOP OVERLAY */}
      {viewMode === "map" && (
        <SafeAreaView
          pointerEvents="box-none"
          className="absolute top-0 left-0 right-0 px-3 pt-3"
          style={{ zIndex: 30 }}
        >
          <View pointerEvents="box-none" className="flex-row justify-between items-center gap-2">
            <Pressable
              onPress={() => {
                setSearchQuery("");
                setSearchModalOpen(true);
              }}
              style={{ maxWidth: Math.min(270, screenWidth - 88) }}
              className="flex-row items-center gap-2 rounded-2xl border border-violet-500/40 bg-zinc-950/92 px-3.5 py-2 active:bg-zinc-900"
            >
              <MapPin size={16} color="#a78bfa" />
              <View style={{ flexShrink: 1, minWidth: 0 }}>
                <Text className="text-[10px] uppercase font-black text-violet-400" numberOfLines={1}>
                  {t("map.searchLocation")} · {t("map.peopleCount", { count: users.length })}
                </Text>
                <Text className="font-black text-white text-xs" numberOfLines={1}>
                  {selectedLocationLabel || user?.city || t("map.istanbulAll")}
                </Text>
              </View>
              <ChevronDown size={14} color="#a1a1aa" />
            </Pressable>

            <View className="flex-row items-center gap-2">
              {user?.role === "admin" ? (
                <Pressable
                  accessibilityLabel="Yönetici Paneli"
                  onPress={() => router.push("/admin" as any)}
                  className="h-11 px-3 flex-row items-center gap-1.5 rounded-full border border-violet-400/70 bg-violet-950/95 active:bg-violet-900"
                >
                  <ShieldCheck size={16} color="#c4b5fd" />
                  <Text className="text-xs font-black text-violet-100">Admin</Text>
                </Pressable>
              ) : null}
              <Pressable
                accessibilityLabel={t("settings.title")}
                onPress={() => router.push("/settings" as any)}
                className="h-11 w-11 items-center justify-center overflow-hidden rounded-full border-2 border-pink-500/80 bg-zinc-900 active:opacity-80"
              >
                {myThumb ? (
                  <Image source={{ uri: myThumb }} className="h-full w-full" resizeMode="cover" />
                ) : (
                  <Text className="text-base font-bold text-white">
                    {user?.name ? user.name.slice(0, 1) : "D"}
                  </Text>
                )}
              </Pressable>
            </View>
          </View>

          <View className="mt-2.5">
            <ProfileCompletionBanner user={user} compact />
          </View>
        </SafeAreaView>
      )}

      {/* HARİTADA SEÇİLEN NOKTAYA ANINDA EMOJİ BIRAKMA & SOHBET BAŞLATMA ÇUBUĞU */}
      {viewMode === "map" && pickedSpot ? (
        <View
          pointerEvents="box-none"
          className="absolute bottom-4 left-3 right-3 items-center"
          style={{ zIndex: 45 }}
        >
          <View
            style={{ maxWidth: 460, width: "100%" }}
            className="rounded-3xl border border-emerald-500/60 bg-zinc-950/96 p-3.5 gap-2.5"
          >
            <View className="flex-row items-center justify-between gap-2">
              <View className="flex-row items-center gap-2 flex-1 min-w-0">
                <View className="h-9 w-9 items-center justify-center rounded-full bg-emerald-500/20 border border-emerald-400/50">
                  <Text style={{ fontSize: 19 }}>{pickedSpot.emoji}</Text>
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text className="text-[10px] font-black uppercase text-emerald-400" numberOfLines={1}>
                    {t("map.dropEmojiTitle")}
                  </Text>
                  <Text className="text-xs font-bold text-white" numberOfLines={1}>
                    {pickedSpot.label}
                  </Text>
                </View>
              </View>
              <Pressable
                onPress={() => setPickedSpot(null)}
                hitSlop={8}
                className="h-8 w-8 items-center justify-center rounded-full bg-zinc-900"
              >
                <X size={15} color="#a1a1aa" />
              </Pressable>
            </View>

            {/* Hızlı Emoji Seçici */}
            <View className="flex-row flex-wrap gap-1.5">
              {MAP_EMOJI_OPTIONS.slice(0, 10).map((opt) => {
                const active = pickedSpot.emoji === opt.emoji;
                return (
                  <Pressable
                    key={opt.emoji}
                    onPress={() =>
                      setPickedSpot((prev) => (prev ? { ...prev, emoji: opt.emoji } : prev))
                    }
                    className={`h-9 w-9 items-center justify-center rounded-full border ${
                      active
                        ? "border-emerald-400 bg-emerald-500/25"
                        : "border-zinc-800 bg-zinc-900"
                    }`}
                  >
                    <Text style={{ fontSize: 18 }}>{opt.emoji}</Text>
                  </Pressable>
                );
              })}
            </View>

            {/* Opsiyonel kısa mesaj + Anında Bırak & Sohbet Et */}
            <View className="flex-row items-center gap-2">
              <TextInput
                value={quickSpotNote}
                onChangeText={setQuickSpotNote}
                placeholder={t("map.dropEmojiPlaceholder")}
                placeholderTextColor="#71717a"
                maxLength={140}
                onSubmitEditing={() => void handleQuickDropEmoji()}
                className="flex-1 h-10 rounded-xl border border-zinc-800 bg-zinc-900 px-3 text-xs text-white"
              />
              <Pressable
                onPress={() => void handleQuickDropEmoji()}
                disabled={submittingVibe}
                className="flex-row items-center gap-1.5 h-10 rounded-xl bg-emerald-600 px-3.5 active:bg-emerald-700"
              >
                {submittingVibe ? (
                  <AppLoader size="xs" accentColor="#34d399" />
                ) : (
                  <>
                    <Send size={13} color="#ffffff" />
                    <Text className="text-xs font-black text-white">{t("map.dropEmojiBtn")}</Text>
                  </>
                )}
              </Pressable>
            </View>
          </View>
        </View>
      ) : null}

      {/* SAĞ YÜZEN BUTONLAR (hafif, sıfır ağır gölge) */}
      <View
        pointerEvents="box-none"
        className="absolute right-3 top-1/2 -translate-y-1/2 gap-3 items-center"
        style={{ zIndex: 40 }}
      >
        <Pressable
          onPress={() => void returnToUserLocation()}
          className="h-12 w-12 items-center justify-center rounded-full border border-violet-500/50 bg-zinc-950/95 active:scale-95"
        >
          <Crosshair size={20} color="#c4b5fd" strokeWidth={2.2} />
        </Pressable>

        <Pressable
          onPress={rollDiceRandomCity}
          className="h-12 w-12 items-center justify-center rounded-full border border-amber-500/50 bg-zinc-950/95 active:scale-95"
        >
          <Dices size={20} color="#fcd34d" strokeWidth={2.2} />
        </Pressable>

        <Pressable
          onPress={handleOpenVibeList}
          className="h-12 w-12 items-center justify-center rounded-full border border-emerald-500/50 bg-zinc-950/95 active:scale-95 relative"
        >
          <SmilePlus size={20} color="#6ee7b7" strokeWidth={2.2} />
          {vibePosts.length > 0 ? (
            <View className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-emerald-500 items-center justify-center border border-zinc-950">
              <Text className="text-[10px] font-black text-zinc-950">{vibePosts.length}</Text>
            </View>
          ) : null}
        </Pressable>

        <Pressable
          onPress={() => setViewMode((prev) => (prev === "map" ? "grid" : "map"))}
          className={`h-12 w-12 items-center justify-center rounded-full border active:scale-95 ${
            viewMode === "grid"
              ? "border-emerald-500/60 bg-emerald-950/90"
              : "border-violet-500/60 bg-zinc-950/95"
          }`}
        >
          {viewMode === "map" ? (
            <Grid2X2 size={20} color="#c4b5fd" strokeWidth={2.2} />
          ) : (
            <MapIcon size={20} color="#6ee7b7" strokeWidth={2.2} />
          )}
        </Pressable>
      </View>

      {/* KONUM ARAMA MODALI */}
      <Modal
        visible={searchModalOpen}
        animationType="slide"
        presentationStyle="fullScreen"
        onRequestClose={() => setSearchModalOpen(false)}
      >
        <SafeAreaView
          edges={["top", "bottom", "left", "right"]}
          style={{ flex: 1, backgroundColor: "#09090b" }}
        >
          <KeyboardAvoidingView
            behavior={Platform.OS === "ios" ? "padding" : undefined}
            style={{ flex: 1 }}
          >
            <View className="px-4 pb-3 pt-2 bg-zinc-950 border-b border-zinc-900">
              <View className="flex-row items-center justify-between mb-3">
                <Text className="text-lg font-black text-white">{t("map.searchTitle")}</Text>
                <Pressable
                  onPress={() => setSearchModalOpen(false)}
                  className="h-9 w-9 items-center justify-center rounded-full bg-zinc-900"
                >
                  <X size={18} color="#ffffff" />
                </Pressable>
              </View>

              <View className="flex-row items-center rounded-2xl border border-zinc-800 bg-zinc-900/90 px-3.5 h-11 gap-2.5">
                <Search size={17} color="#a1a1aa" />
                <TextInput
                  value={searchQuery}
                  onChangeText={setSearchQuery}
                  placeholder={t("map.searchPlaceholder")}
                  placeholderTextColor="#71717a"
                  className="flex-1 text-white text-sm"
                  autoFocus
                />
                {searchQuery.length > 0 && (
                  <Pressable onPress={() => setSearchQuery("")}>
                    <X size={16} color="#a1a1aa" />
                  </Pressable>
                )}
              </View>

              <View className="flex-row items-center gap-2 mt-3 flex-wrap">
                {[
                  { key: "all", label: t("map.tabAll") },
                  { key: "district", label: t("map.tabDistrict") },
                  { key: "city", label: t("map.tabCity") },
                  { key: "world", label: t("map.tabWorld") },
                ].map((tabItem) => {
                  const isAct = activeTab === tabItem.key;
                  return (
                    <Pressable
                      key={tabItem.key}
                      onPress={() => setActiveTab(tabItem.key as any)}
                      className={`rounded-full px-3 py-1.5 border ${
                        isAct
                          ? "bg-violet-600 border-violet-500"
                          : "bg-zinc-900/80 border-zinc-800"
                      }`}
                    >
                      <Text className={`text-xs font-bold ${isAct ? "text-white" : "text-zinc-400"}`}>
                        {tabItem.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <Pressable
              onPress={() => void returnToUserLocation()}
              className="flex-row items-center justify-between px-4 py-3 bg-violet-950/20 border-b border-violet-900/30"
            >
              <View className="flex-row items-center gap-3 flex-1 min-w-0">
                <View className="h-9 w-9 items-center justify-center rounded-xl bg-violet-600/30 border border-violet-500/40">
                  <Navigation size={17} color="#c4b5fd" />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text className="text-sm font-bold text-violet-200" numberOfLines={1}>
                    {t("map.goMyLocation")}
                  </Text>
                  <Text className="text-xs text-violet-400/80" numberOfLines={1}>
                    {user?.city || t("map.istanbulAll")}
                  </Text>
                </View>
              </View>
              <ChevronRight size={18} color="#a78bfa" />
            </Pressable>

            <FlatList
              data={filteredLocations}
              keyExtractor={(item) => item.id}
              contentContainerStyle={{
                paddingHorizontal: 16,
                paddingVertical: 12,
                paddingBottom: Math.max(insets.bottom, 24) + 20,
                gap: 8,
              }}
              ListEmptyComponent={
                <View className="py-20 items-center">
                  {searchingLocations ? (
                    <AppLoader size="md" accentColor="#a78bfa" subtitle={t("map.searching")} />
                  ) : (
                    <Text className="text-zinc-500 text-base font-semibold">
                      {locationSearchError ?? t("map.noResults")}
                    </Text>
                  )}
                </View>
              }
              renderItem={({ item }) => {
                const IconComponent =
                  item.category === "district"
                    ? MapPin
                    : item.category === "city"
                      ? Building2
                      : Globe;
                const iconColor =
                  item.category === "district"
                    ? "#a78bfa"
                    : item.category === "city"
                      ? "#fcd34d"
                      : "#38bdf8";
                return (
                  <Pressable
                    onPress={() => navigateToLocation(item)}
                    className="flex-row items-center justify-between p-3.5 rounded-2xl border border-zinc-800/80 bg-zinc-900/60 active:bg-zinc-800"
                  >
                    <View className="flex-row items-center gap-3 flex-1 min-w-0 pr-2">
                      <IconComponent size={19} color={iconColor} />
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text className="text-sm font-bold text-white" numberOfLines={1}>
                          {item.title}
                        </Text>
                        <Text className="text-xs text-zinc-400 mt-0.5" numberOfLines={1}>
                          {item.subtitle}
                        </Text>
                      </View>
                    </View>
                    <ChevronRight size={16} color="#71717a" />
                  </Pressable>
                );
              }}
            />
          </KeyboardAvoidingView>
        </SafeAreaView>
      </Modal>

      {/* VIBE MODALI */}
      <Modal
        visible={vibeListOpen}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => {
          if (vibeSheet !== "list") {
            setVibeSheet("list");
            return;
          }
          setVibeListOpen(false);
        }}
      >
        <SafeAreaView edges={["top", "bottom"]} style={{ flex: 1, backgroundColor: "#09090b" }}>
          {vibeSheet === "list" ? (
            <>
              <View className="px-4 py-3 border-b border-zinc-800/80 bg-zinc-950 flex-row items-center justify-between gap-2">
                <View className="flex-row items-center gap-2.5 flex-1 min-w-0">
                  <View className="h-9 w-9 items-center justify-center rounded-full bg-emerald-500/15 border border-emerald-500/30">
                    <Sparkles size={17} color="#6ee7b7" />
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text className="text-base font-black text-white" numberOfLines={1}>
                      {t("map.vibesTitle")}
                    </Text>
                    <Text className="text-[11px] text-zinc-500" numberOfLines={1}>
                      {t("map.activeVibes", { count: vibePosts.length })}
                    </Text>
                  </View>
                </View>
                <View className="flex-row items-center gap-2">
                  <Pressable
                    onPress={openCreateVibe}
                    className="flex-row items-center gap-1 min-h-[40px] px-3.5 rounded-full bg-emerald-600 active:bg-emerald-700"
                  >
                    <Plus size={15} color="#ffffff" strokeWidth={3} />
                    <Text className="text-xs font-black text-white">{t("map.newVibe")}</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => setVibeListOpen(false)}
                    className="h-10 w-10 items-center justify-center rounded-full bg-zinc-900"
                  >
                    <X size={18} color="#ffffff" />
                  </Pressable>
                </View>
              </View>

              {loadingVibes ? (
                <View className="flex-1 items-center justify-center">
                  <AppLoader size="lg" accentColor="#34d399" />
                </View>
              ) : (
                <FlatList
                  data={vibePosts}
                  keyExtractor={(item) => item.id}
                  contentContainerStyle={{ padding: 14, paddingBottom: 40, gap: 10 }}
                  ListEmptyComponent={
                    <View className="py-24 items-center justify-center px-6">
                      <Text className="text-white text-base font-black">{t("map.noVibes")}</Text>
                      <Text className="text-zinc-500 text-xs text-center mt-1 max-w-xs">
                        {t("map.noVibesSub")}
                      </Text>
                      <Pressable
                        onPress={openCreateVibe}
                        className="mt-5 min-h-[46px] items-center justify-center rounded-2xl bg-emerald-600 px-6 py-3"
                      >
                        <Text className="text-white font-bold text-sm">
                          {t("map.shareFirstVibe")}
                        </Text>
                      </Pressable>
                    </View>
                  }
                  renderItem={({ item }) => {
                    const isMine = Boolean(user?.id && item.user_id === user.id);
                    const av = optimizeImageUrl(item.author_avatar, "avatar");
                    return (
                      <Pressable
                        onPress={() => {
                          setVibeListOpen(false);
                          setActiveEmojiChatId(item.id);
                        }}
                        className="rounded-2xl border border-zinc-800/80 bg-zinc-900/80 p-3.5 active:bg-zinc-900"
                      >
                        <View className="flex-row items-center justify-between gap-2 mb-2.5">
                          <Pressable
                            onPress={(e) => {
                              e.stopPropagation();
                              setVibeListOpen(false);
                              openProfile(router, user?.id, item.user_id);
                            }}
                            className="flex-row items-center gap-2.5 flex-1 min-w-0"
                          >
                            <View className="h-10 w-10 items-center justify-center rounded-full bg-zinc-950 border border-emerald-500/50">
                              <Text style={{ fontSize: 20 }}>{item.emoji || "🔥"}</Text>
                            </View>
                            <View style={{ flex: 1, minWidth: 0 }}>
                              <View className="flex-row items-center gap-1.5">
                                <Text className="text-sm font-bold text-white" numberOfLines={1}>
                                  {item.author_name}
                                </Text>
                                {item.author_verified ? <BadgeCheck size={13} color="#38bdf8" /> : null}
                                {isMine ? (
                                  <View className="rounded-full bg-violet-500/20 px-2 py-0.5">
                                    <Text className="text-[10px] font-black text-violet-200">
                                      {t("common.you")}
                                    </Text>
                                  </View>
                                ) : null}
                              </View>
                              <Text className="text-[11px] text-zinc-500">
                                {formatRelativeTime(item.created_at, lang)}
                              </Text>
                            </View>
                          </Pressable>

                          <View className="flex-row items-center gap-1.5">
                            {(item.message_count ?? 0) > 0 ? (
                              <View className="flex-row items-center gap-1 rounded-full bg-pink-500/15 border border-pink-500/40 px-2 py-0.5">
                                <MessageCircle size={11} color="#f472b6" />
                                <Text className="text-[10px] font-black text-pink-300">
                                  {item.message_count}
                                </Text>
                              </View>
                            ) : null}
                            {isMine ? (
                              <Pressable
                                onPress={(e) => {
                                  e.stopPropagation();
                                  void handleDeleteVibe(item.id);
                                }}
                                hitSlop={8}
                                className="h-8 w-8 items-center justify-center rounded-full bg-rose-500/10"
                              >
                                <Trash2 size={14} color="#fb7185" />
                              </Pressable>
                            ) : null}
                          </View>
                        </View>
                        <Text className="text-sm font-bold text-white leading-snug">
                          {item.title}
                        </Text>
                        {item.location_tag ? (
                          <View className="flex-row items-center gap-1 mt-2">
                            <MapPin size={11} color="#6ee7b7" />
                            <Text numberOfLines={1} className="text-[11px] font-semibold text-emerald-300">
                              {item.location_tag}
                            </Text>
                          </View>
                        ) : null}
                      </Pressable>
                    );
                  }}
                />
              )}
            </>
          ) : null}

          {vibeSheet === "create" ? (
            <KeyboardAvoidingView
              behavior={Platform.OS === "ios" ? "padding" : "height"}
              style={{ flex: 1 }}
            >
              <View className="px-4 py-3 border-b border-zinc-800/80 bg-zinc-950 flex-row items-center justify-between">
                <Pressable
                  onPress={() => setVibeSheet("list")}
                  className="h-10 w-10 items-center justify-center rounded-full bg-zinc-900"
                >
                  <ChevronLeft size={22} color="#ffffff" />
                </Pressable>
                <Text className="text-base font-black text-white">{t("map.createVibeTitle")}</Text>
                <Pressable
                  onPress={() => setVibeListOpen(false)}
                  className="h-10 w-10 items-center justify-center rounded-full bg-zinc-900"
                >
                  <X size={18} color="#ffffff" />
                </Pressable>
              </View>

              <View className="px-5 pt-5">
                <Text className="text-xs font-bold uppercase tracking-wider text-zinc-400 mb-2">
                  {t("map.chooseEmoji")}
                </Text>
                <View className="flex-row flex-wrap gap-2 mb-4">
                  {MAP_EMOJI_OPTIONS.map((opt) => {
                    const active = vibeEmoji === opt.emoji;
                    return (
                      <Pressable
                        key={opt.emoji}
                        onPress={() => {
                          setVibeEmoji(opt.emoji);
                          setVibeCategory(opt.category);
                        }}
                        className={`h-11 w-11 items-center justify-center rounded-full border ${
                          active
                            ? "border-emerald-400 bg-emerald-600/25"
                            : "border-zinc-800 bg-zinc-900"
                        }`}
                      >
                        <Text style={{ fontSize: 20 }}>{opt.emoji}</Text>
                      </Pressable>
                    );
                  })}
                </View>

                <Text className="text-xs font-bold uppercase tracking-wider text-zinc-400 mb-2">
                  {t("map.vibeTitleLabel")}
                </Text>
                <TextInput
                  value={vibeTitle}
                  onChangeText={setVibeTitle}
                  placeholder={t("map.vibeTitlePlaceholder")}
                  placeholderTextColor="#71717a"
                  maxLength={240}
                  className="min-h-[48px] rounded-xl bg-zinc-900 px-4 text-white mb-4 border border-zinc-800 text-sm"
                />

                <Text className="text-xs font-bold uppercase tracking-wider text-zinc-400 mb-2">
                  {t("map.vibeLocationLabel")}
                </Text>
                <View className="flex-row items-center gap-2 mb-6">
                  <View className="flex-1 flex-row items-center min-h-[48px] rounded-xl bg-zinc-900 px-3.5 border border-emerald-500/50 gap-2">
                    <MapPin size={16} color="#6ee7b7" />
                    <TextInput
                      value={vibeLocation}
                      onChangeText={setVibeLocation}
                      placeholder={t("map.locationInputPlaceholder")}
                      placeholderTextColor="#71717a"
                      className="flex-1 text-white text-sm font-semibold"
                    />
                  </View>
                  <Pressable
                    onPress={() => {
                      setPickerSearch("");
                      setVibeSheet("location");
                    }}
                    className="h-12 px-3.5 items-center justify-center rounded-xl bg-zinc-900 border border-zinc-800 active:bg-zinc-800"
                  >
                    <Search size={16} color="#6ee7b7" />
                  </Pressable>
                </View>

                <Pressable
                  onPress={handleCreateVibe}
                  disabled={submittingVibe || !vibeLocation.trim()}
                  className={`h-12 items-center justify-center rounded-2xl ${
                    vibeLocation.trim()
                      ? "bg-emerald-600 active:bg-emerald-700"
                      : "bg-zinc-800 opacity-60"
                  }`}
                >
                  {submittingVibe ? (
                    <AppLoader size="xs" accentColor="#34d399" />
                  ) : (
                    <Text className="text-base font-black text-white">
                      {vibeEmoji} {t("map.dropEmojiBtn")}
                    </Text>
                  )}
                </Pressable>
              </View>
            </KeyboardAvoidingView>
          ) : null}

          {vibeSheet === "location" ? (
            <>
              <View className="flex-row items-center justify-between px-4 py-3 border-b border-zinc-800/80 bg-zinc-950">
                <Pressable
                  onPress={() => setVibeSheet("create")}
                  className="h-10 w-10 items-center justify-center rounded-full bg-zinc-900"
                >
                  <ChevronLeft size={22} color="#ffffff" />
                </Pressable>
                <Text className="text-base font-black text-white">{t("map.pickLocationTitle")}</Text>
                <View className="w-10" />
              </View>
              <View className="p-4 bg-zinc-950 border-b border-zinc-900">
                <View className="flex-row items-center rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 min-h-[44px] gap-2.5">
                  <Search size={16} color="#71717a" />
                  <TextInput
                    value={pickerSearch}
                    onChangeText={setPickerSearch}
                    placeholder={t("map.searchPlaceholder")}
                    placeholderTextColor="#71717a"
                    className="flex-1 text-white text-sm"
                  />
                  {pickerSearch.length > 0 ? (
                    <Pressable onPress={() => setPickerSearch("")} hitSlop={8}>
                      <X size={16} color="#71717a" />
                    </Pressable>
                  ) : null}
                </View>
              </View>
              <FlatList
                data={filteredPickerLocations}
                keyExtractor={(item) => item.id}
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={{ padding: 14, gap: 8 }}
                ListEmptyComponent={
                  <View className="items-center py-16">
                    {searchingPickerLocations ? (
                      <AppLoader size="sm" accentColor="#34d399" />
                    ) : (
                      <Text className="text-sm font-semibold text-zinc-400">
                        {pickerSearchError ?? t("map.noResults")}
                      </Text>
                    )}
                  </View>
                }
                renderItem={({ item }) => {
                  const formattedLoc = [item.title, item.subtitle].filter(Boolean).join(", ");
                  const isSelected = vibeLocation === formattedLoc;
                  return (
                    <Pressable
                      onPress={() => {
                        setVibeLocation(formattedLoc);
                        setVibeCoords({ lat: item.lat, lng: item.lng });
                        setVibeSheet("create");
                      }}
                      className={`flex-row items-center justify-between min-h-[54px] p-3.5 rounded-2xl border ${
                        isSelected
                          ? "border-emerald-500 bg-emerald-950/20"
                          : "border-zinc-800 bg-zinc-900/70"
                      }`}
                    >
                      <View className="flex-row items-center gap-3 flex-1 min-w-0">
                        <MapPin size={17} color={isSelected ? "#6ee7b7" : "#a1a1aa"} />
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Text className="text-sm font-bold text-white" numberOfLines={1}>
                            {item.title}
                          </Text>
                          <Text className="text-xs text-zinc-400" numberOfLines={1}>
                            {item.subtitle}
                          </Text>
                        </View>
                      </View>
                      {isSelected ? <Check size={18} color="#6ee7b7" strokeWidth={2.5} /> : null}
                    </Pressable>
                  );
                }}
              />
            </>
          ) : null}
        </SafeAreaView>
      </Modal>

      {/* KONUM İZNİ ÖN BİLGİLENDİRME MODALI (App Store / KVKK uyumlu) */}
      <LocationPermissionModal
        visible={locationPromptOpen}
        onClose={() => setLocationPromptOpen(false)}
        onLocationUpdated={({ lat, lng, city }, updatedUser) => {
          if (updatedUser) setUser(updatedUser);
          if (city) setSelectedLocationLabel(city);
          setDestinationMarker(null);
          mapRef.current?.cinematicFlyToLocation(lat, lng, 13.5);
          void apiPost<{ newCrossings?: number }>("/api/location/ping", {
            lat,
            lng,
            location_name: city || undefined,
          })
            .then((res) => {
              if (res?.newCrossings && res.newCrossings > 0) {
                showToast(
                  lang === "tr"
                    ? `🧭 ${res.newCrossings} kişiyle yolun kesişti!`
                    : `🧭 You crossed paths with ${res.newCrossings} people!`,
                  "success"
                );
              }
            })
            .catch(() => undefined);
          showToast(
            lang === "tr" ? "Konumun güncellendi! 📍" : "Location updated! 📍",
            "success"
          );
        }}
      />

      {/* HARİTA ÜZERİNDE CANLI EMOJİ SOHBET MODALI */}
      <EmojiChatModal
        vibeId={activeEmojiChatId}
        initialVibe={vibePosts.find((p) => p.id === activeEmojiChatId) || null}
        onClose={() => setActiveEmojiChatId(null)}
        onDeleted={(id) => setVibePosts((prev) => prev.filter((p) => p.id !== id))}
        onMessageCountChange={handleEmojiChatMessageCount}
      />

      {/* HARİTA ÜZERİNDEN TAM KAYDIRILABİLİR PROFİL KARTI MODALI */}
      <Modal
        visible={selectedProfileId !== null}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setSelectedProfileId(null)}
      >
        <SafeAreaView edges={["top", "bottom"]} style={{ flex: 1, backgroundColor: "#09090b" }}>
          <View className="flex-row items-center justify-between px-4 py-3 border-b border-zinc-900 bg-zinc-950">
            <View className="flex-row items-center gap-1.5 flex-1 min-w-0 pr-2">
              <Text className="text-base font-black text-white" numberOfLines={1}>
                {selectedProfile?.name || t("profile.loading")}
              </Text>
              {selectedProfile?.is_verified ? <BadgeCheck size={16} color="#38bdf8" /> : null}
            </View>
            <Pressable
              onPress={() => setSelectedProfileId(null)}
              className="h-9 w-9 items-center justify-center rounded-full bg-zinc-900 active:bg-zinc-800"
            >
              <X size={18} color="#ffffff" />
            </Pressable>
          </View>

          {loadingProfileModal || !selectedProfile ? (
            <View className="flex-1 items-center justify-center">
              <AppLoader size="lg" />
            </View>
          ) : (
            <View className="flex-1">
              <ProfileDetailView
                user={selectedProfile}
                existingVote={selectedProfile.existing_vote ?? null}
                onReVote={(vote) => void handleModalVote(vote)}
                onBlockSuccess={() => {
                  setUsers((prev) => prev.filter((u) => u.id !== selectedProfile.id));
                  setSelectedProfileId(null);
                }}
                onReportSuccess={() => setSelectedProfileId(null)}
                contentPaddingBottom={100}
              />

              {/* Sabit Alt Hızlı Etkileşim Barı */}
              <View
                style={{ paddingBottom: Math.max(insets.bottom, 12) }}
                className="absolute bottom-0 left-0 right-0 flex-row items-center justify-center gap-3 px-4 pt-3 border-t border-zinc-900 bg-zinc-950/95"
              >
                <Pressable
                  onPress={() => void handleModalVote("pass")}
                  className="h-12 w-12 items-center justify-center rounded-full border border-rose-500/50 bg-zinc-900 active:scale-95"
                >
                  <X size={22} color="#f43f5e" strokeWidth={2.5} />
                </Pressable>

                <Pressable
                  onPress={() => void handleWave(selectedProfile.id, selectedProfile.name)}
                  className="flex-1 h-12 flex-row items-center justify-center gap-1.5 rounded-2xl border border-violet-500/50 bg-violet-950/40 active:bg-violet-950/70"
                >
                  <Hand size={17} color="#c4b5fd" />
                  <Text className="text-xs font-black text-violet-200">{t("map.waveBtn")}</Text>
                </Pressable>

                <Pressable
                  onPress={() => void handleModalStartChat()}
                  className="flex-1 h-12 flex-row items-center justify-center gap-1.5 rounded-2xl border border-zinc-700 bg-zinc-900 active:bg-zinc-800"
                >
                  <MessageCircle size={17} color="#ffffff" />
                  <Text className="text-xs font-black text-white">{t("map.chatBtn")}</Text>
                </Pressable>

                <Pressable
                  onPress={() => void handleModalVote("like")}
                  className="h-12 w-12 items-center justify-center rounded-full bg-[#FF007F] active:scale-95"
                >
                  <Heart size={22} color="#ffffff" fill="#ffffff" />
                </Pressable>
              </View>
            </View>
          )}
        </SafeAreaView>
      </Modal>

      {/* Kesişen Yollar ("✕") Harita Detay Modalı */}
      <Modal
        visible={Boolean(selectedCrossing)}
        transparent
        animationType="slide"
        onRequestClose={() => setSelectedCrossing(null)}
      >
        <Pressable
          onPress={() => setSelectedCrossing(null)}
          className="flex-1 justify-end bg-black/65"
        >
          <Pressable
            onPress={(e) => e.stopPropagation()}
            style={{ paddingBottom: Math.max(insets.bottom, 18) }}
            className="rounded-t-3xl border-t border-pink-500/40 bg-zinc-950 px-5 pt-4 gap-4"
          >
            {selectedCrossing ? (
              <>
                <View className="w-10 h-1 rounded-full bg-zinc-700 self-center mb-1" />

                <View className="flex-row items-center justify-between">
                  <View className="flex-row items-center gap-2">
                    <View className="h-8 w-8 rounded-xl bg-pink-600 items-center justify-center">
                      <X size={17} color="#ffffff" strokeWidth={3.2} />
                    </View>
                    <View>
                      <Text className="text-xs font-black uppercase tracking-wider text-pink-400">
                        Yolunuz {selectedCrossing.crossing_count} kez kesişti!
                      </Text>
                      <Text className="text-[11px] text-zinc-400">
                        {formatRelativeTime(selectedCrossing.last_crossed_at, lang)}
                      </Text>
                    </View>
                  </View>
                  <Pressable
                    onPress={() => setSelectedCrossing(null)}
                    className="h-8 w-8 rounded-full bg-zinc-900 items-center justify-center"
                  >
                    <X size={16} color="#a1a1aa" />
                  </Pressable>
                </View>

                {/* Kişi Özeti */}
                <Pressable
                  onPress={() => {
                    const uid = selectedCrossing.user.id;
                    setSelectedCrossing(null);
                    handleUserPress(uid);
                  }}
                  className="flex-row items-center gap-3 rounded-2xl border border-zinc-800 bg-zinc-900/80 p-3"
                >
                  {selectedCrossing.user.avatar_url ? (
                    <Image
                      source={{ uri: optimizeImageUrl(selectedCrossing.user.avatar_url, "avatar") || selectedCrossing.user.avatar_url }}
                      className="h-14 w-14 rounded-2xl bg-zinc-800"
                    />
                  ) : (
                    <View className="h-14 w-14 rounded-2xl bg-zinc-800 items-center justify-center">
                      <Text className="text-lg font-black text-white">
                        {selectedCrossing.user.name.slice(0, 1)}
                      </Text>
                    </View>
                  )}
                  <View className="flex-1 min-w-0">
                    <View className="flex-row items-center gap-1.5">
                      <Text className="text-base font-black text-white" numberOfLines={1}>
                        {selectedCrossing.user.name}
                        {selectedCrossing.user.age ? `, ${selectedCrossing.user.age}` : ""}
                      </Text>
                      {selectedCrossing.user.is_verified ? (
                        <BadgeCheck size={15} color="#38bdf8" />
                      ) : null}
                    </View>
                    <Text className="text-xs font-bold text-pink-300 mt-0.5">
                      📍 Yolumuz tam{" "}
                      {selectedCrossing.last_location_name || selectedCrossing.user.city || "bu mahalle"} civarında kesişti!
                    </Text>
                  </View>
                  <ChevronRight size={18} color="#71717a" />
                </Pressable>

                {/* Kesişilen Noktalar Listesi */}
                {selectedCrossing.spots && selectedCrossing.spots.length > 0 ? (
                  <View className="gap-1.5">
                    <Text className="text-[11px] font-black uppercase tracking-wider text-zinc-400">
                      Kesişim Noktaları
                    </Text>
                    {selectedCrossing.spots.slice(0, 3).map((sp, i) => (
                      <View
                        key={`${sp.place}-${sp.at}-${i}`}
                        className="flex-row items-center justify-between rounded-xl bg-zinc-900/70 border border-zinc-800 px-3 py-2"
                      >
                        <View className="flex-row items-center gap-2 flex-1 min-w-0 pr-2">
                          <MapPin size={12} color="#f472b6" />
                          <Text className="text-xs font-semibold text-zinc-200" numberOfLines={1}>
                            {sp.place}
                          </Text>
                          {sp.distance_m ? (
                            <Text className="text-[10px] font-bold text-amber-300">
                              ~{sp.distance_m < 1000 ? `${sp.distance_m}m` : `${(sp.distance_m / 1000).toFixed(1)}km`}
                            </Text>
                          ) : null}
                        </View>
                        <Text className="text-[10px] text-zinc-500">
                          {formatRelativeTime(sp.at, lang)}
                        </Text>
                      </View>
                    ))}
                  </View>
                ) : null}

                {/* Aksiyonlar: Profili Gör & Direkt Mesaj Yaz */}
                <View className="flex-row gap-2.5 pt-1">
                  <Pressable
                    onPress={() => {
                      const uid = selectedCrossing.user.id;
                      setSelectedCrossing(null);
                      handleUserPress(uid);
                    }}
                    className="flex-1 h-12 rounded-2xl border border-zinc-700 bg-zinc-900 items-center justify-center active:bg-zinc-800"
                  >
                    <Text className="text-xs font-black text-white">Profili Gör</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => void handleCrossingChat(selectedCrossing)}
                    disabled={openingCrossingChat}
                    className="flex-[1.5] h-12 flex-row items-center justify-center gap-2 rounded-2xl bg-[#FF007F] active:opacity-90"
                  >
                    {openingCrossingChat ? (
                      <AppLoader size="xs" accentColor="#ffffff" />
                    ) : (
                      <>
                        <MessageCircle size={17} color="#ffffff" />
                        <Text className="text-sm font-black text-white">Mesaj Yaz</Text>
                      </>
                    )}
                  </Pressable>
                </View>
              </>
            ) : null}
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}
