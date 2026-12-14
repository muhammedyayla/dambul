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
  Platform,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import * as ExpoLinking from "expo-linking";
import {
  ChevronLeft,
  Disc3,
  BadgeCheck,
  MessageCircle,
  ExternalLink,
  Check,
  SlidersHorizontal,
  RefreshCw,
  Radio,
  Sparkles,
  Unlink,
} from "lucide-react-native";
import { API_BASE, apiGet, apiPatch, apiPost } from "../src/api";
import { getToken } from "../src/auth";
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

type SpotifyTrackItem = {
  track: string;
  artist: string;
  albumArt?: string | null;
  trackUrl?: string | null;
  isPlaying?: boolean;
  playedAt?: string | null;
};

type SpotifyArtistItem = {
  name: string;
  genres?: string[];
  image?: string | null;
};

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
  spotify_display_name?: string | null;
  spotify_live_connected?: boolean;
  now_playing?: SpotifyTrackItem | null;
  recent_tracks?: SpotifyTrackItem[];
  top_artists?: SpotifyArtistItem[];
  favorite_song: string | null;
  favorite_artist: string | null;
  music_genres: string[];
  shared_genres: string[];
  shared_artists?: string[];
  shared_tracks?: string[];
  same_now_playing?: boolean;
  music_match_score: number;
};

type MusicPayload = {
  spotifyOAuthConfigured: boolean;
  myMusic: {
    spotify_connected: boolean;
    spotify_id: string | null;
    spotify_display_name: string | null;
    spotify_username: string | null;
    now_playing: SpotifyTrackItem | null;
    recent_tracks: SpotifyTrackItem[];
    top_artists: SpotifyArtistItem[];
    music_genres: string[];
    synced_at: string | null;
  };
  matches: MusicMatchRow[];
};

export default function MusicMatchScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ spotify?: string }>();
  const { setUser, showToast } = useUser();
  const { lang } = useI18n();
  const isTr = lang === "tr";

  const [matches, setMatches] = useState<MusicMatchRow[]>([]);
  const [myMusic, setMyMusic] = useState<MusicPayload["myMusic"] | null>(null);
  const [oauthConfigured, setOauthConfigured] = useState(false);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [connectingOAuth, setConnectingOAuth] = useState(false);
  const [genreFilter, setGenreFilter] = useState<string>("all");
  const [editorOpen, setEditorOpen] = useState(false);

  const [spotifyUsername, setSpotifyUsername] = useState("");
  const [selectedGenres, setSelectedGenres] = useState<string[]>([]);
  const [savingMusic, setSavingMusic] = useState(false);

  const load = useCallback(
    async (genre = genreFilter) => {
      setLoading(true);
      try {
        const qs = genre && genre !== "all" ? `?genre=${encodeURIComponent(genre)}` : "";
        const data = await apiGet<MusicPayload>(`/api/music/matches${qs}`);
        setMatches(data.matches || []);
        setMyMusic(data.myMusic || null);
        setOauthConfigured(Boolean(data.spotifyOAuthConfigured));
        setSpotifyUsername(data.myMusic?.spotify_username || "");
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

  useEffect(() => {
    if (params.spotify === "connected") {
      showToast(
        isTr
          ? "🎧 Spotify canlı olarak bağlandı! Dinlediklerin senkronize edildi."
          : "🎧 Spotify connected live! Your tracks are synced.",
        "success"
      );
      void load(genreFilter);
    } else if (params.spotify === "error" || params.spotify === "token_error") {
      showToast(
        isTr ? "Spotify bağlantısı tamamlanamadı, tekrar dene." : "Spotify connection failed.",
        "error"
      );
    }
  }, [params.spotify, isTr, showToast, load, genreFilter]);

  const handleConnectSpotifyOAuth = async () => {
    if (connectingOAuth) return;
    if (!oauthConfigured) {
      setEditorOpen(true);
      showToast(
        isTr
          ? "Canlı Spotify OAuth için sunucu .env dosyasına SPOTIFY_CLIENT_ID eklenmeli. Şimdilik kullanıcı adını bağlayabilirsin."
          : "Set SPOTIFY_CLIENT_ID on server for live OAuth. Linking username instead.",
        "info"
      );
      return;
    }

    setConnectingOAuth(true);
    try {
      const token = await getToken();
      const returnTo =
        Platform.OS === "web" && typeof window !== "undefined"
          ? `${window.location.origin}/music-match`
          : ExpoLinking.createURL("music-match");
      const url = `${API_BASE}/api/spotify/connect?return_to=${encodeURIComponent(returnTo)}${
        token ? `&token=${encodeURIComponent(token)}` : ""
      }`;

      if (Platform.OS === "web" && typeof window !== "undefined") {
        window.location.href = url;
      } else {
        const res = await WebBrowser.openAuthSessionAsync(url, returnTo);
        if (res.type === "success") {
          showToast(
            isTr ? "🎧 Spotify canlı bağlandı!" : "🎧 Spotify connected!",
            "success"
          );
          await load(genreFilter);
        }
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Spotify hatası", "error");
    } finally {
      setConnectingOAuth(false);
    }
  };

  const handleSyncNow = async () => {
    if (syncing) return;
    setSyncing(true);
    try {
      await apiPost("/api/spotify/sync", {});
      showToast(
        isTr ? "🎵 Şu an dinlediğin parça güncellendi!" : "🎵 Now playing refreshed!",
        "success"
      );
      await load(genreFilter);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Error", "error");
    } finally {
      setSyncing(false);
    }
  };

  const handleDisconnectSpotify = async () => {
    try {
      await apiPost("/api/spotify/disconnect", {});
      showToast(isTr ? "Spotify bağlantısı kaldırıldı." : "Spotify disconnected.", "info");
      await load(genreFilter);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Error", "error");
    }
  };

  const toggleGenre = (g: string) => {
    setSelectedGenres((prev) =>
      prev.includes(g) ? prev.filter((x) => x !== g) : prev.length < 5 ? [...prev, g] : prev
    );
  };

  const saveMyMusic = async () => {
    setSavingMusic(true);
    try {
      const cleanUsername = spotifyUsername.trim().replace(/^@+/, "");
      const updated = await apiPatch<SessionUser>("/api/users/me", {
        spotify_username: cleanUsername || null,
        music_genres: selectedGenres,
      });
      setUser(updated);
      setEditorOpen(false);
      showToast(
        isTr
          ? cleanUsername
            ? `🎵 @${cleanUsername} Spotify profilin kaydedildi!`
            : "🎵 Müzik tercihlerin güncellendi!"
          : "🎵 Music profile updated!",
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
        const trackTitle = item.now_playing
          ? `${item.now_playing.artist} - ${item.now_playing.track}`
          : item.favorite_song;
        if (trackTitle) {
          await apiPost(`/api/chat/${res.thread_id}/messages`, {
            body: isTr
              ? `🎵 Spotify'da "${trackTitle}" dinlediğini gördüm! (%${item.music_match_score} Müzik Uyumu)`
              : `🎵 Saw you listening to "${trackTitle}" on Spotify! (${item.music_match_score}% Match)`,
          }).catch(() => undefined);
        }
        router.push(`/chat/${res.thread_id}` as any);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Error", "error");
    }
  };

  const isLiveConnected = Boolean(myMusic?.spotify_connected);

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
          <View className="flex-1 min-w-0">
            <Text className="text-base font-black text-white" numberOfLines={1}>
              {isTr ? "🎧 Spotify Canlı Eşleşme" : "🎧 Spotify Live Match"}
            </Text>
            <Text className="text-[11px] text-zinc-400" numberOfLines={1}>
              {isTr
                ? "Şu an & son dinlediklerine göre müzik ruh ikizlerin"
                : "Match by live listening & recent Spotify tracks"}
            </Text>
          </View>
        </View>

        <Pressable
          onPress={() => setEditorOpen((v) => !v)}
          className="h-9 px-3 flex-row items-center gap-1.5 rounded-full bg-emerald-500/20 border border-emerald-500/45"
        >
          <SlidersHorizontal size={13} color="#1DB954" />
          <Text className="text-[11px] font-black text-emerald-300">
            {isTr ? "Ayarlar" : "Settings"}
          </Text>
        </Pressable>
      </View>

      {/* Spotify Canlı Bağlantı / Durum Kartı */}
      <View className="px-4 pt-3 gap-2.5">
        {isLiveConnected ? (
          <View className="rounded-3xl border border-[#1DB954]/50 bg-[#1DB954]/10 p-4 gap-3">
            <View className="flex-row items-center justify-between gap-2">
              <View className="flex-row items-center gap-2.5 flex-1 min-w-0">
                <View className="h-10 w-10 rounded-xl bg-[#1DB954] items-center justify-center">
                  <Radio size={20} color="#09090b" />
                </View>
                <View className="flex-1 min-w-0">
                  <View className="flex-row items-center gap-1.5">
                    <Text className="text-xs font-black text-white" numberOfLines={1}>
                      {myMusic?.spotify_display_name || `@${myMusic?.spotify_username}`}
                    </Text>
                    <View className="rounded-full bg-[#1DB954] px-2 py-0.5">
                      <Text className="text-[9px] font-black text-zinc-950">CANLI</Text>
                    </View>
                  </View>
                  <Text className="text-[11px] text-emerald-200/90 mt-0.5" numberOfLines={1}>
                    {myMusic?.now_playing
                      ? `${myMusic.now_playing.isPlaying ? "▶ Şu an çalıyor: " : "🕒 Son dinlenen: "}${myMusic.now_playing.artist} — ${myMusic.now_playing.track}`
                      : isTr
                        ? "Spotify bağlı · Bir şarkı açınca burada görünür"
                        : "Spotify connected · Play a track to show live"}
                  </Text>
                </View>
              </View>
              <View className="flex-row items-center gap-1.5">
                <Pressable
                  onPress={() => void handleSyncNow()}
                  disabled={syncing}
                  className="h-9 w-9 rounded-full bg-zinc-950/80 border border-emerald-500/40 items-center justify-center"
                >
                  {syncing ? (
                    <ActivityIndicator size="small" color="#1DB954" />
                  ) : (
                    <RefreshCw size={14} color="#1DB954" />
                  )}
                </Pressable>
                <Pressable
                  onPress={() => void handleDisconnectSpotify()}
                  className="h-9 w-9 rounded-full bg-zinc-950/80 border border-zinc-800 items-center justify-center"
                >
                  <Unlink size={14} color="#a1a1aa" />
                </Pressable>
              </View>
            </View>
          </View>
        ) : (
          <View className="rounded-3xl border border-[#1DB954]/45 bg-[#1DB954]/10 p-4 gap-3">
            <View className="flex-row items-center gap-3">
              <View className="h-11 w-11 rounded-2xl bg-[#1DB954] items-center justify-center">
                <Disc3 size={22} color="#09090b" />
              </View>
              <View className="flex-1 min-w-0">
                <Text className="text-sm font-black text-white">
                  {isTr ? "Spotify Hesabını Canlı Bağla" : "Connect Spotify Live"}
                </Text>
                <Text className="text-[11px] text-emerald-200/85 mt-0.5 leading-4">
                  {oauthConfigured
                    ? isTr
                      ? "Şu an çalan şarkın, son dinlediklerin ve favori sanatçıların otomatik çekilir — ortak dinleyenlerle anında eşleş!"
                      : "Your live track, recent plays & top artists sync automatically!"
                    : isTr
                      ? "Şarkı yazmana gerek yok! Spotify kullanıcı adını ve sevdiğin türleri seç; sunucuya SPOTIFY_CLIENT_ID eklendiğinde canlı dinleme otomatik açılır."
                      : "Link your Spotify username & genres; live playback activates when SPOTIFY_CLIENT_ID is configured."}
                </Text>
              </View>
            </View>

            <View className="flex-row gap-2">
              <Pressable
                onPress={() => void handleConnectSpotifyOAuth()}
                disabled={connectingOAuth}
                style={{ minHeight: 44 }}
                className="flex-1 flex-row items-center justify-center gap-2 rounded-2xl bg-[#1DB954] px-4 py-2.5 active:opacity-90"
              >
                {connectingOAuth ? (
                  <ActivityIndicator size="small" color="#09090b" />
                ) : (
                  <>
                    <Disc3 size={16} color="#09090b" />
                    <Text className="text-xs font-black text-zinc-950">
                      {oauthConfigured
                        ? isTr
                          ? "Spotify ile Bağlan"
                          : "Connect with Spotify"
                        : isTr
                          ? "Kullanıcı Adı / Tür Bağla"
                          : "Link Username / Genres"}
                    </Text>
                  </>
                )}
              </Pressable>
            </View>
          </View>
        )}

        {/* Kullanıcı Adı & Tür Düzenleyici */}
        {editorOpen ? (
          <View className="rounded-3xl border border-zinc-800 bg-zinc-900 p-4 gap-3">
            <View className="flex-row items-center h-12 rounded-xl border border-[#1DB954]/40 bg-zinc-950 px-3.5">
              <Text className="text-sm font-black text-[#1DB954] mr-1">@</Text>
              <TextInput
                value={spotifyUsername}
                onChangeText={setSpotifyUsername}
                placeholder={isTr ? "spotify.kullaniciadin" : "spotify.username"}
                placeholderTextColor="#71717a"
                autoCapitalize="none"
                autoCorrect={false}
                className="flex-1 h-11 text-sm font-semibold text-white"
              />
            </View>

            <Text className="text-[11px] font-bold text-zinc-400">
              {isTr ? "Dinlediğin Müzik Türleri (En fazla 5):" : "Music Genres (Max 5):"}
            </Text>
            <View className="flex-row flex-wrap gap-1.5">
              {MUSIC_GENRES.map((g) => {
                const sel = selectedGenres.includes(g);
                return (
                  <Pressable
                    key={g}
                    onPress={() => toggleGenre(g)}
                    className={`flex-row items-center gap-1 rounded-full px-3 py-1.5 border ${
                      sel ? "bg-[#1DB954] border-[#1DB954]" : "bg-zinc-950 border-zinc-800"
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
              style={{ minHeight: 46 }}
              className="w-full rounded-2xl bg-[#1DB954] items-center justify-center py-3 active:opacity-90"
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
        ) : null}
      </View>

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
                className={`rounded-full px-3.5 py-2 border ${
                  active ? "bg-[#1DB954] border-[#1DB954]" : "bg-zinc-900 border-zinc-800"
                }`}
              >
                <Text className={`text-xs font-bold ${active ? "text-zinc-950" : "text-zinc-300"}`}>
                  {g === "all" ? (isTr ? "Tümü" : "All") : g}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {/* Eşleşen Kişiler Listesi */}
      {loading ? (
        <ListRowSkeleton count={5} />
      ) : (
        <FlatList
          data={matches}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 40, gap: 12 }}
          ListEmptyComponent={
            <View className="py-16 items-center px-6">
              <Disc3 size={34} color="#1DB954" />
              <Text className="text-white text-sm font-black mt-3 text-center">
                {isTr ? "Bu türde henüz müzik eşleşmesi yok" : "No music matches in this genre yet"}
              </Text>
            </View>
          }
          renderItem={({ item }) => {
            const av = optimizeImageUrl(item.avatar_url, "avatar");
            const nowTrack = item.now_playing;
            const sharedArtists = item.shared_artists || [];
            const sharedTracks = item.shared_tracks || [];

            return (
              <View className="rounded-3xl border border-zinc-800/90 bg-zinc-900/85 p-4 gap-3">
                {/* Üst Bilgi */}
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
                    <Text className="text-xs text-zinc-400 mt-0.5" numberOfLines={1}>
                      {item.city || "İstanbul"}
                      {item.distance_km != null ? ` · ${item.distance_km} km` : ""}
                    </Text>
                  </View>

                  <View className="rounded-2xl bg-[#1DB954]/20 border border-[#1DB954]/50 px-3 py-1.5 items-center">
                    <Text className="text-sm font-black text-[#1DB954]">%{item.music_match_score}</Text>
                    <Text className="text-[9px] font-bold text-emerald-200 uppercase">
                      {isTr ? "Uyum" : "Match"}
                    </Text>
                  </View>
                </Pressable>

                {/* Şu An Dinliyor / Son Dinlediği Spotify Kartı */}
                {nowTrack ? (
                  <View className="rounded-2xl border border-[#1DB954]/30 bg-zinc-950 p-3 flex-row items-center gap-3">
                    {nowTrack.albumArt ? (
                      <Image
                        source={{ uri: nowTrack.albumArt }}
                        className="h-11 w-11 rounded-xl bg-zinc-800"
                      />
                    ) : (
                      <View className="h-11 w-11 rounded-xl bg-[#1DB954]/15 items-center justify-center">
                        <Disc3 size={20} color="#1DB954" />
                      </View>
                    )}
                    <View className="flex-1 min-w-0">
                      <View className="flex-row items-center gap-1.5">
                        <View
                          className={`h-2 w-2 rounded-full ${
                            nowTrack.isPlaying ? "bg-[#1DB954]" : "bg-zinc-500"
                          }`}
                        />
                        <Text className="text-[10px] font-black uppercase tracking-wider text-[#1DB954]">
                          {nowTrack.isPlaying
                            ? isTr
                              ? "Şu An Spotify'da Dinliyor"
                              : "Listening Now on Spotify"
                            : isTr
                              ? "Son Dinlediği Parça"
                              : "Recently Played"}
                        </Text>
                      </View>
                      <Text className="text-xs font-black text-white mt-0.5" numberOfLines={1}>
                        {nowTrack.track}
                      </Text>
                      <Text className="text-[11px] text-zinc-400" numberOfLines={1}>
                        {nowTrack.artist}
                      </Text>
                    </View>
                  </View>
                ) : null}

                {/* Ortak Dinlenenler / Kesişim Rozetleri */}
                {item.same_now_playing || sharedTracks.length > 0 || sharedArtists.length > 0 ? (
                  <View className="rounded-2xl border border-pink-500/30 bg-pink-950/20 px-3 py-2.5 gap-1">
                    <View className="flex-row items-center gap-1.5">
                      <Sparkles size={12} color="#f472b6" />
                      <Text className="text-[11px] font-black text-pink-200">
                        {item.same_now_playing
                          ? isTr
                            ? "🔥 İkiniz de şu an aynı şarkıyı dinliyorsunuz!"
                            : "🔥 You're both listening to the same song right now!"
                          : isTr
                            ? "Spotify Kesişiminiz Var!"
                            : "Spotify Listening Overlap!"}
                      </Text>
                    </View>
                    {sharedTracks.length > 0 ? (
                      <Text className="text-[11px] text-zinc-200" numberOfLines={1}>
                        🎵 Ortak Parça: {sharedTracks.join(", ")}
                      </Text>
                    ) : null}
                    {sharedArtists.length > 0 ? (
                      <Text className="text-[11px] text-emerald-300" numberOfLines={1}>
                        🎤 Ortak Sanatçı: {sharedArtists.join(", ")}
                      </Text>
                    ) : null}
                  </View>
                ) : null}

                {/* Müzik Türleri */}
                {item.music_genres.length > 0 ? (
                  <View className="flex-row flex-wrap gap-1.5">
                    {item.music_genres.slice(0, 5).map((g) => {
                      const isShared = item.shared_genres.includes(g);
                      return (
                        <View
                          key={g}
                          className={`rounded-full px-2.5 py-1 border ${
                            isShared
                              ? "bg-[#1DB954]/20 border-[#1DB954]/50"
                              : "bg-zinc-950 border-zinc-800"
                          }`}
                        >
                          <Text
                            className={`text-[10px] font-bold ${
                              isShared ? "text-emerald-200" : "text-zinc-400"
                            }`}
                          >
                            {isShared ? `★ ${g}` : g}
                          </Text>
                        </View>
                      );
                    })}
                  </View>
                ) : null}

                {/* Orantılı Aksiyon Butonları */}
                <View className="flex-row gap-2.5 pt-0.5">
                  {item.spotify_username ? (
                    <Pressable
                      onPress={() =>
                        void Linking.openURL(
                          `https://open.spotify.com/user/${encodeURIComponent(item.spotify_username!)}`
                        )
                      }
                      style={{ minHeight: 44 }}
                      className="flex-1 flex-row items-center justify-center gap-1.5 rounded-xl border border-[#1DB954]/40 bg-zinc-950 px-3 py-2"
                    >
                      <ExternalLink size={14} color="#1DB954" />
                      <Text className="text-xs font-bold text-emerald-300" numberOfLines={1}>
                        Spotify
                      </Text>
                    </Pressable>
                  ) : null}
                  <Pressable
                    onPress={() => void chatAboutSong(item)}
                    style={{ minHeight: 44 }}
                    className="flex-[1.5] flex-row items-center justify-center gap-1.5 rounded-xl bg-[#FF007F] px-3 py-2 active:opacity-90"
                  >
                    <MessageCircle size={15} color="#ffffff" />
                    <Text className="text-xs font-black text-white" numberOfLines={1}>
                      {isTr ? "Müzikle Sohbet Başlat" : "Chat About Music"}
                    </Text>
                  </Pressable>
                </View>
              </View>
            );
          }}
        />
      )}
    </SafeAreaView>
  );
}
