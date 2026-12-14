import React, { useCallback, useEffect, useState } from "react";
import {
  View,
  Text,
  FlatList,
  Pressable,
  Image,
  ActivityIndicator,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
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
} from "lucide-react-native";
import { apiGet, apiPost } from "../src/api";
import { useUser } from "../src/context/UserContext";
import { useI18n } from "../src/i18n";
import { optimizeImageUrl } from "../src/lib/imageUrl";
import { formatRelativeTime } from "../src/lib/time";
import { LocationPermissionModal } from "../src/components/LocationPermissionModal";
import { ListRowSkeleton } from "../src/components/Skeleton";

type CrossingItem = {
  id: string;
  crossing_count: number;
  last_location_name: string | null;
  last_lat: number | null;
  last_lng: number | null;
  spots: { place: string; lat: number; lng: number; distance_m?: number | null; at: string }[];
  last_crossed_at: string;
  thread_id?: string | null;
  user: {
    id: string;
    name: string;
    age: number | null;
    city: string | null;
    is_verified: boolean;
    avatar_url: string | null;
    live_vibe: string | null;
    favorite_song: string | null;
    spotify_username?: string | null;
  };
};

export default function CrossedPathsScreen() {
  const router = useRouter();
  const { setUser, showToast } = useUser();
  const { lang } = useI18n();
  const isTr = lang === "tr";

  const [rows, setRows] = useState<CrossingItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [locModalOpen, setLocModalOpen] = useState(false);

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
  }, [load]);

  const handleChat = async (targetId: string) => {
    try {
      const res = await apiPost<{ thread_id: string }>("/api/chat/threads", {
        other_user_id: targetId,
      });
      if (res.thread_id) router.push(`/chat/${res.thread_id}` as any);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Error", "error");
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
      <View className="flex-row items-center justify-between px-4 py-3 border-b border-zinc-900">
        <View className="flex-row items-center gap-2.5 flex-1 min-w-0 pr-2">
          <Pressable
            onPress={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)/pulse" as any))}
            className="h-10 w-10 items-center justify-center rounded-full bg-zinc-900"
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

        <Pressable
          onPress={() => setLocModalOpen(true)}
          className="h-9 px-3 flex-row items-center gap-1.5 rounded-full bg-pink-500/20 border border-pink-500/45"
        >
          <RefreshCw size={13} color="#f472b6" />
          <Text className="text-[11px] font-black text-pink-200">
            {isTr ? "Tara" : "Scan"}
          </Text>
        </Pressable>
      </View>

      {loading ? (
        <View className="pt-4">
          <ListRowSkeleton count={5} />
        </View>
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{ padding: 14, paddingBottom: 40, gap: 12 }}
          ListEmptyComponent={
            <View className="py-20 items-center px-6">
              <View className="h-16 w-16 rounded-full bg-pink-500/15 border border-pink-500/35 items-center justify-center mb-4">
                <Footprints size={28} color="#FF007F" />
              </View>
              <Text className="text-white text-base font-black text-center">
                {isTr ? "Henüz Kesişim Kaydı Yok" : "No Crossed Paths Yet"}
              </Text>
              <Text className="text-zinc-400 text-xs text-center mt-1.5 max-w-xs leading-5">
                {isTr
                  ? "Konum iznini açtığında yakınından geçtiğin Dambull kullanıcıları ve kesiştiğiniz mekanlar burada görünecek."
                  : "Enable location permission to discover people you pass by in real life."}
              </Text>
              <Pressable
                onPress={() => setLocModalOpen(true)}
                className="mt-5 rounded-2xl bg-[#FF007F] px-6 py-3"
              >
                <Text className="text-xs font-black text-white">
                  {isTr ? "Konumumu Tara 📍" : "Scan My Location 📍"}
                </Text>
              </Pressable>
            </View>
          }
          renderItem={({ item }) => {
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
              <View className="rounded-3xl border border-zinc-800/90 bg-zinc-900/80 p-4 gap-3">
                <Pressable
                  onPress={() => router.push(`/profile/${item.user.id}` as any)}
                  className="flex-row items-center gap-3"
                >
                  <View className="relative">
                    {av ? (
                      <Image source={{ uri: av }} style={{ width: 56, height: 56 }} className="rounded-2xl bg-zinc-800" resizeMode="cover" />
                    ) : (
                      <View style={{ width: 56, height: 56 }} className="rounded-2xl bg-zinc-800 items-center justify-center">
                        <Text className="text-lg font-black text-white">
                          {item.user.name.slice(0, 1)}
                        </Text>
                      </View>
                    )}
                    <View className="absolute -bottom-1.5 -right-1.5 rounded-full bg-[#FF007F] px-2 py-0.5 border-2 border-zinc-900">
                      <Text className="text-[10px] font-black text-white">
                        {item.crossing_count}x
                      </Text>
                    </View>
                  </View>

                  <View className="flex-1 min-w-0">
                    <View className="flex-row items-center gap-1.5">
                      <Text className="text-base font-black text-white" numberOfLines={1}>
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
                    <Text className="text-[11px] text-zinc-500 mt-0.5">
                      {isTr ? "Son kesişim: " : "Last crossed: "}
                      {formatRelativeTime(item.last_crossed_at, lang)}
                    </Text>
                  </View>
                </Pressable>

                {/* Kesişilen Noktalar & Detaylı Konum Geçmişi */}
                <View className="rounded-2xl border border-pink-500/25 bg-zinc-950/90 p-3 gap-2">
                  <View className="flex-row items-center justify-between">
                    <View className="flex-row items-center gap-1.5">
                      <View className="h-5 w-5 rounded-md bg-pink-600 items-center justify-center">
                        <XIcon size={11} color="#ffffff" strokeWidth={3} />
                      </View>
                      <Text className="text-[11px] font-black uppercase tracking-wider text-pink-300">
                        {isTr ? "Kesişilen Mahalle & Noktalar" : "Exact Crossing Spots"}
                      </Text>
                    </View>
                    {item.last_lat != null && item.last_lng != null ? (
                      <Pressable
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
                        className="flex-row items-center gap-1 rounded-full bg-pink-500/15 border border-pink-500/35 px-2.5 py-1"
                      >
                        <Navigation size={10} color="#f472b6" />
                        <Text className="text-[10px] font-black text-pink-200">
                          {isTr ? "Haritada Gör" : "View on Map"}
                        </Text>
                      </Pressable>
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
                              {sp.place || item.last_location_name || item.user.city || "İstanbul"}
                            </Text>
                            {sp.distance_m ? (
                              <Text className="text-[10px] font-semibold text-amber-300">
                                ~{sp.distance_m < 1000 ? `${sp.distance_m}m` : `${(sp.distance_m / 1000).toFixed(1)}km`}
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
                  <Pressable
                    onPress={() => void handleWave(item.user.id, item.user.name)}
                    className="flex-1 h-10 flex-row items-center justify-center gap-1.5 rounded-xl border border-violet-500/40 bg-violet-950/30"
                  >
                    <Hand size={14} color="#c4b5fd" />
                    <Text className="text-xs font-bold text-violet-200">
                      {isTr ? "El Salla" : "Wave"}
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => void handleChat(item.user.id)}
                    className="flex-1 h-10 flex-row items-center justify-center gap-1.5 rounded-xl bg-[#FF007F]"
                  >
                    <MessageCircle size={14} color="#ffffff" />
                    <Text className="text-xs font-black text-white">
                      {isTr ? "Mesaj At" : "Message"}
                    </Text>
                  </Pressable>
                </View>
              </View>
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
