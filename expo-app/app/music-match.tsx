import React, { useCallback, useEffect, useState } from "react";
import {
  View,
  Text,
  FlatList,
  Pressable,
  Image,
  TextInput,
  ActivityIndicator,
  ScrollView,
  Linking,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import {
  ChevronLeft,
  Music2,
  Disc3,
  BadgeCheck,
  MessageCircle,
  ExternalLink,
  Check,
  SlidersHorizontal,
} from "lucide-react-native";
import { apiGet, apiPatch, apiPost } from "../src/api";
import { useUser } from "../src/context/UserContext";
import { useI18n } from "../src/i18n";
import { optimizeImageUrl } from "../src/lib/imageUrl";
import { ListRowSkeleton } from "../src/components/Skeleton";
import type { SessionUser } from "../src/types";

const MUSIC_GENRES = [
  "Indie Rock",
  "Türkçe Alternatif",
  "Elektronik",
  "Türkçe Pop",
  "R&B",
  "Caz",
  "Lo-Fi",
  "Rap / Hip-Hop",
  "House",
  "Akustik",
  "Pop",
  "Rock",
];

type MusicMatchRow = {
  id: string;
  name: string;
  age: number | null;
  city: string | null;
  distance_km: number | null;
  is_verified: boolean;
  avatar_url: string | null;
  live_vibe: string | null;
  spotify_username: string | null;
  favorite_song: string | null;
  favorite_artist: string | null;
  music_genres: string[];
  shared_genres: string[];
  music_match_score: number;
};

type MusicPayload = {
  myMusic: {
    spotify_username: string | null;
    favorite_song: string | null;
    favorite_artist: string | null;
    music_genres: string[];
  };
  matches: MusicMatchRow[];
};

export default function MusicMatchScreen() {
  const router = useRouter();
  const { setUser, showToast } = useUser();
  const { lang } = useI18n();
  const isTr = lang === "tr";

  const [matches, setMatches] = useState<MusicMatchRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [genreFilter, setGenreFilter] = useState<string>("all");
  const [editorOpen, setEditorOpen] = useState(false);

  const [spotifyUsername, setSpotifyUsername] = useState("");
  const [favoriteSong, setFavoriteSong] = useState("");
  const [favoriteArtist, setFavoriteArtist] = useState("");
  const [selectedGenres, setSelectedGenres] = useState<string[]>([]);
  const [savingMusic, setSavingMusic] = useState(false);

  const load = useCallback(
    async (genre = genreFilter) => {
      setLoading(true);
      try {
        const qs = genre && genre !== "all" ? `?genre=${encodeURIComponent(genre)}` : "";
        const data = await apiGet<MusicPayload>(`/api/music/matches${qs}`);
        setMatches(data.matches || []);
        setSpotifyUsername(data.myMusic?.spotify_username || "");
        setFavoriteSong(data.myMusic?.favorite_song || "");
        setFavoriteArtist(data.myMusic?.favorite_artist || "");
        setSelectedGenres(data.myMusic?.music_genres || []);
      } catch (err) {
        showToast(err instanceof Error ? err.message : "Error", "error");
      } finally {
        setLoading(false);
      }
    },
    [genreFilter, showToast]
  );

  useEffect(() => {
    void load(genreFilter);
  }, [genreFilter, load]);

  const toggleGenre = (g: string) => {
    setSelectedGenres((prev) =>
      prev.includes(g) ? prev.filter((x) => x !== g) : prev.length < 5 ? [...prev, g] : prev
    );
  };

  const saveMyMusic = async () => {
    setSavingMusic(true);
    try {
      const updated = await apiPatch<SessionUser>("/api/users/me", {
        spotify_username: spotifyUsername.trim() || null,
        favorite_song: favoriteSong.trim() || null,
        favorite_artist: favoriteArtist.trim() || null,
        music_genres: selectedGenres,
      });
      setUser(updated);
      setEditorOpen(false);
      showToast(
        isTr ? "🎵 Spotify & müzik profilin güncellendi!" : "🎵 Spotify & music profile saved!",
        "success"
      );
      void load(genreFilter);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Error", "error");
    } finally {
      setSavingMusic(false);
    }
  };

  const chatAboutSong = async (item: MusicMatchRow) => {
    try {
      const res = await apiPost<{ thread_id: string }>("/api/chat/threads", {
        other_user_id: item.id,
      });
      if (res.thread_id) {
        if (item.favorite_song) {
          await apiPost(`/api/chat/${res.thread_id}/messages`, {
            body: isTr
              ? `🎵 "${item.favorite_song}" parçasını ben de çok seviyorum! (%${item.music_match_score} Müzik Uyumu)`
              : `🎵 I love "${item.favorite_song}" too! (${item.music_match_score}% Music Match)`,
          }).catch(() => undefined);
        }
        router.push(`/chat/${res.thread_id}` as any);
      }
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
              {isTr ? "🎵 Spotify & Müzikle Eşleş" : "🎵 Spotify & Music Match"}
            </Text>
            <Text className="text-xs text-zinc-400" numberOfLines={1}>
              {isTr
                ? "Aynı şarkıları dinleyen müzik ruh ikizlerini bul"
                : "Match with people listening to your vibe"}
            </Text>
          </View>
        </View>

        <Pressable
          onPress={() => setEditorOpen((v) => !v)}
          className="h-9 px-3 flex-row items-center gap-1.5 rounded-full bg-emerald-500/20 border border-emerald-500/45"
        >
          <SlidersHorizontal size={13} color="#1DB954" />
          <Text className="text-[11px] font-black text-emerald-300">
            {isTr ? "Profilim" : "My Music"}
          </Text>
        </Pressable>
      </View>

      {/* Spotify / Müzik Profili Düzenleme Kartı */}
      {editorOpen ? (
        <View className="mx-4 mt-3 rounded-3xl border border-emerald-500/40 bg-zinc-900 p-4 gap-3">
          <View className="flex-row items-center gap-2">
            <Music2 size={18} color="#1DB954" />
            <Text className="text-sm font-black text-white">
              {isTr ? "Spotify & Şarkı Profilim (İsteğe Bağlı)" : "My Spotify & Song Profile (Optional)"}
            </Text>
          </View>

          <TextInput
            value={spotifyUsername}
            onChangeText={setSpotifyUsername}
            placeholder={isTr ? "Spotify kullanıcı adın (örn: ahmet.k)" : "Spotify username (optional)"}
            placeholderTextColor="#71717a"
            className="h-11 rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 text-xs text-white"
          />
          <TextInput
            value={favoriteSong}
            onChangeText={setFavoriteSong}
            placeholder={
              isTr
                ? "Şu an loop'ta dinlediğin şarkı (örn: Duman - Senden Daha Güzel)"
                : "Song on repeat (e.g. Tame Impala - Let It Happen)"
            }
            placeholderTextColor="#71717a"
            className="h-11 rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 text-xs text-white"
          />
          <TextInput
            value={favoriteArtist}
            onChangeText={setFavoriteArtist}
            placeholder={isTr ? "Favori sanatçın (örn: Mabel Matiz, Arctic Monkeys)" : "Favorite artist"}
            placeholderTextColor="#71717a"
            className="h-11 rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 text-xs text-white"
          />

          <Text className="text-[11px] font-bold text-zinc-400">
            {isTr ? "Favori Müzik Türlerin (En fazla 5):" : "Favorite Genres (Max 5):"}
          </Text>
          <View className="flex-row flex-wrap gap-1.5">
            {MUSIC_GENRES.map((g) => {
              const sel = selectedGenres.includes(g);
              return (
                <Pressable
                  key={g}
                  onPress={() => toggleGenre(g)}
                  className={`flex-row items-center gap-1 rounded-full px-3 py-1.5 border ${
                    sel
                      ? "bg-[#1DB954] border-[#1DB954]"
                      : "bg-zinc-950 border-zinc-800"
                  }`}
                >
                  {sel ? <Check size={11} color="#09090b" strokeWidth={3} /> : null}
                  <Text className={`text-[11px] font-bold ${sel ? "text-zinc-950" : "text-zinc-300"}`}>
                    {g}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Pressable
            onPress={() => void saveMyMusic()}
            disabled={savingMusic}
            className="h-11 items-center justify-center rounded-xl bg-[#1DB954] active:opacity-90"
          >
            {savingMusic ? (
              <ActivityIndicator color="#09090b" />
            ) : (
              <Text className="text-xs font-black text-zinc-950">
                {isTr ? "Kaydet & Eşleşmeleri Güncelle" : "Save & Refresh Matches"}
              </Text>
            )}
          </Pressable>
        </View>
      ) : (
        <Pressable
          onPress={() => setEditorOpen(true)}
          className="mx-4 mt-3 flex-row items-center justify-between rounded-2xl border border-emerald-500/30 bg-emerald-950/20 px-4 py-3"
        >
          <View className="flex-row items-center gap-2.5 flex-1 min-w-0 pr-2">
            <Disc3 size={18} color="#1DB954" />
            <View className="flex-1 min-w-0">
              <Text className="text-xs font-black text-emerald-200" numberOfLines={1}>
                {favoriteSong || (isTr ? "Spotify kullanıcı adını & şarkını ekle!" : "Add your Spotify & favorite song!")}
              </Text>
              <Text className="text-[10px] text-zinc-400" numberOfLines={1}>
                {spotifyUsername
                  ? `@${spotifyUsername}`
                  : isTr
                    ? "Dokunarak müzik zevkini özelleştir"
                    : "Tap to set your Spotify & music genres"}
              </Text>
            </View>
          </View>
          <Text className="text-[11px] font-black text-[#1DB954]">
            {isTr ? "Düzenle" : "Edit"}
          </Text>
        </Pressable>
      )}

      {/* Tür Filtre Şeridi */}
      <View className="py-3">
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ paddingHorizontal: 16, gap: 8 }}
        >
          {["all", ...MUSIC_GENRES].map((g) => {
            const active = genreFilter === g;
            return (
              <Pressable
                key={g}
                onPress={() => setGenreFilter(g)}
                className={`rounded-full px-3.5 py-1.5 border ${
                  active
                    ? "bg-[#1DB954] border-[#1DB954]"
                    : "bg-zinc-900 border-zinc-800"
                }`}
              >
                <Text className={`text-xs font-bold ${active ? "text-zinc-950" : "text-zinc-400"}`}>
                  {g === "all" ? (isTr ? "Tümü" : "All") : g}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {/* Müzik Ruh İkizleri Listesi */}
      {loading ? (
        <ListRowSkeleton count={5} />
      ) : (
        <FlatList
          data={matches}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{ paddingHorizontal: 14, paddingBottom: 40, gap: 12 }}
          renderItem={({ item }) => {
            const av = optimizeImageUrl(item.avatar_url, "avatar");
            return (
              <View className="rounded-3xl border border-zinc-800/90 bg-zinc-900/80 p-4 gap-3">
                <Pressable
                  onPress={() => router.push(`/profile/${item.id}` as any)}
                  className="flex-row items-center gap-3"
                >
                  {av ? (
                    <Image source={{ uri: av }} className="h-14 w-14 rounded-2xl bg-zinc-800" />
                  ) : (
                    <View className="h-14 w-14 rounded-2xl bg-zinc-800 items-center justify-center">
                      <Text className="text-lg font-black text-white">{item.name.slice(0, 1)}</Text>
                    </View>
                  )}

                  <View className="flex-1 min-w-0">
                    <View className="flex-row items-center gap-1.5 flex-wrap">
                      <Text className="text-base font-black text-white" numberOfLines={1}>
                        {item.name}
                        {item.age ? `, ${item.age}` : ""}
                      </Text>
                      {item.is_verified ? <BadgeCheck size={14} color="#38bdf8" /> : null}
                    </View>
                    <Text className="text-xs text-zinc-400" numberOfLines={1}>
                      {item.city || "İstanbul"}
                      {item.distance_km != null ? ` · ${item.distance_km} km` : ""}
                    </Text>
                  </View>

                  <View className="rounded-2xl bg-emerald-500/20 border border-emerald-500/45 px-2.5 py-1.5 items-center">
                    <Text className="text-sm font-black text-[#1DB954]">
                      %{item.music_match_score}
                    </Text>
                    <Text className="text-[9px] font-bold text-emerald-200">
                      {isTr ? "UYUM" : "MATCH"}
                    </Text>
                  </View>
                </Pressable>

                {/* Şarkı & Spotify Kartı */}
                {item.favorite_song ? (
                  <View className="flex-row items-center justify-between gap-2 rounded-2xl bg-zinc-950 border border-zinc-800 px-3.5 py-2.5">
                    <View className="flex-row items-center gap-2.5 flex-1 min-w-0">
                      <View className="h-8 w-8 rounded-full bg-[#1DB954]/20 items-center justify-center">
                        <Music2 size={15} color="#1DB954" />
                      </View>
                      <View className="flex-1 min-w-0">
                        <Text className="text-[10px] font-bold uppercase text-emerald-400">
                          {isTr ? "Şu an dinliyor" : "On repeat"}
                        </Text>
                        <Text className="text-xs font-bold text-white" numberOfLines={1}>
                          {item.favorite_song}
                        </Text>
                      </View>
                    </View>
                    {item.spotify_username ? (
                      <Pressable
                        onPress={() =>
                          void Linking.openURL(
                            `https://open.spotify.com/user/${encodeURIComponent(item.spotify_username!)}`
                          )
                        }
                        className="flex-row items-center gap-1 rounded-full bg-[#1DB954]/15 border border-[#1DB954]/40 px-2.5 py-1"
                      >
                        <Text className="text-[10px] font-bold text-[#1DB954]">Spotify</Text>
                        <ExternalLink size={10} color="#1DB954" />
                      </Pressable>
                    ) : null}
                  </View>
                ) : null}

                {/* Tür Etiketleri */}
                <View className="flex-row flex-wrap gap-1.5">
                  {item.music_genres.map((g) => {
                    const isShared = item.shared_genres.includes(g);
                    return (
                      <View
                        key={g}
                        className={`rounded-full px-2.5 py-0.5 border ${
                          isShared
                            ? "bg-emerald-500/20 border-emerald-400/50"
                            : "bg-zinc-950 border-zinc-800"
                        }`}
                      >
                        <Text
                          className={`text-[10px] font-bold ${
                            isShared ? "text-emerald-200" : "text-zinc-400"
                          }`}
                        >
                          {isShared ? "★ " : ""}
                          {g}
                        </Text>
                      </View>
                    );
                  })}
                </View>

                <Pressable
                  onPress={() => void chatAboutSong(item)}
                  className="h-10 flex-row items-center justify-center gap-1.5 rounded-xl bg-[#1DB954] active:opacity-90"
                >
                  <MessageCircle size={14} color="#09090b" />
                  <Text className="text-xs font-black text-zinc-950">
                    {isTr ? "🎵 Şarkı Hakkında Mesaj At" : "🎵 Message About This Song"}
                  </Text>
                </Pressable>
              </View>
            );
          }}
        />
      )}
    </SafeAreaView>
  );
}
