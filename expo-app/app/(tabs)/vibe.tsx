import React, { useCallback, useEffect, useState } from "react";
import {
  View,
  Text,
  FlatList,
  Pressable,
  Image,
  Modal,
  TextInput,
  KeyboardAvoidingView,
  Platform,
  RefreshControl,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Plus, X, MapPin, Sparkles, Trash2, BadgeCheck } from "lucide-react-native";
import { apiDelete, apiGet, apiPost } from "../../src/api";
import { useUser } from "../../src/context/UserContext";
import { useI18n } from "../../src/i18n";
import { formatRelativeTime } from "../../src/lib/time";
import { openProfile } from "../../src/lib/openProfile";
import { AppLoader } from "../../src/components/AppLoader";

type Post = {
  id: string;
  user_id: string;
  title: string;
  location_tag: string | null;
  category?: string | null;
  created_at: string;
  author_name: string;
  author_avatar: string | null;
  author_verified?: boolean;
};

const QUICK_SPOTS = [
  { label: "Moda, Kadıköy", lat: 40.9835, lng: 29.027 },
  { label: "Bebek, Beşiktaş", lat: 41.0772, lng: 29.0435 },
  { label: "Karaköy, Beyoğlu", lat: 41.0244, lng: 28.976 },
  { label: "Nişantaşı, Şişli", lat: 41.052, lng: 28.992 },
  { label: "Kuzguncuk, Üsküdar", lat: 41.0352, lng: 29.0306 },
  { label: "Florya, Bakırköy", lat: 40.9723, lng: 28.7981 },
];

export default function VibeFeedScreen() {
  const router = useRouter();
  const { user, showToast } = useUser();
  const { t, lang } = useI18n();
  const [posts, setPosts] = useState<Post[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [loc, setLoc] = useState("");
  const [selectedCoords, setSelectedCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [posting, setPosting] = useState(false);

  const loadPosts = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    try {
      const list = await apiGet<Post[]>("/api/vibe/posts");
      setPosts(list);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Vibe akışı yüklenemedi.", "error");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [showToast]);

  useEffect(() => {
    void loadPosts();
  }, [loadPosts]);

  const createPost = async () => {
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      showToast("Lütfen bir vibe başlığı yazın.", "error");
      return;
    }
    setPosting(true);
    try {
      const created = await apiPost<Post>("/api/vibe/posts", {
        title: cleanTitle,
        location_tag: loc.trim() || user?.city || "İstanbul",
        lat: selectedCoords?.lat ?? user?.lat ?? 41.0082,
        lng: selectedCoords?.lng ?? user?.lng ?? 28.9784,
      });
      setPosts((prev) => [created, ...prev]);
      setTitle("");
      setLoc("");
      setSelectedCoords(null);
      setModalOpen(false);
      showToast("Vibe başarıyla paylaşıldı! ✨", "success");
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Vibe paylaşılamadı. Lütfen tekrar deneyin.",
        "error"
      );
    } finally {
      setPosting(false);
    }
  };

  const handleDelete = async (postId: string) => {
    try {
      await apiDelete(`/api/vibe/posts/${postId}`);
      setPosts((prev) => prev.filter((p) => p.id !== postId));
      showToast("Vibe silindi.", "info");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Vibe silinemedi.", "error");
    }
  };

  return (
    <SafeAreaView className="flex-1 bg-zinc-950">
      <View className="px-5 pt-3 pb-4 flex-row items-center justify-between">
        <View>
          <Text className="text-2xl font-black text-white">{t("vibe.feedTitle")}</Text>
          <Text className="text-xs text-zinc-500 mt-0.5">
            {t("vibe.feedSub")}
          </Text>
        </View>
        <View className="flex-row items-center gap-1.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 px-3 py-1">
          <Sparkles size={13} color="#6ee7b7" />
          <Text className="text-xs font-bold text-emerald-300">
            {posts.length} {t("common.active")}
          </Text>
        </View>
      </View>

      {loading ? (
        <View className="flex-1 items-center justify-center">
          <AppLoader size="lg" />
        </View>
      ) : (
        <FlatList
          data={posts}
          keyExtractor={(item) => item.id}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void loadPosts(true)}
              tintColor="#FF007F"
            />
          }
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 100, gap: 12 }}
          ListEmptyComponent={
            <View className="py-20 items-center px-6">
              <View className="h-16 w-16 rounded-full bg-zinc-900 items-center justify-center mb-3">
                <Sparkles size={28} color="#a78bfa" />
              </View>
              <Text className="text-white text-base font-bold">{t("map.noVibes")}</Text>
              <Text className="text-zinc-500 text-xs mt-1 text-center">
                {t("map.noVibesSub")}
              </Text>
            </View>
          }
          renderItem={({ item }) => {
            const isMine = Boolean(user?.id && item.user_id === user.id);
            return (
              <Pressable
                onPress={() => router.push(`/vibe/${item.id}` as any)}
                className="rounded-3xl border border-zinc-800/80 bg-zinc-900/70 p-4 active:bg-zinc-900"
              >
                <View className="flex-row items-start gap-3">
                  <Pressable
                    onPress={(e) => {
                      e.stopPropagation();
                      openProfile(router, user?.id, item.user_id);
                    }}
                  >
                    {item.author_avatar ? (
                      <Image
                        source={{ uri: item.author_avatar }}
                        className="h-11 w-11 rounded-full bg-zinc-800"
                      />
                    ) : (
                      <View className="h-11 w-11 items-center justify-center rounded-full bg-zinc-800">
                        <Text className="text-sm font-bold text-white">
                          {(item.author_name || "?").slice(0, 1)}
                        </Text>
                      </View>
                    )}
                  </Pressable>
                  <View className="flex-1">
                    <View className="flex-row items-center justify-between">
                      <View className="flex-row items-center gap-1.5">
                        <Text className="font-bold text-zinc-200 text-sm">
                          {item.author_name}
                        </Text>
                        {item.author_verified ? <BadgeCheck size={14} color="#38bdf8" /> : null}
                      </View>
                      {isMine ? (
                        <Pressable
                          onPress={(e) => {
                            e.stopPropagation();
                            void handleDelete(item.id);
                          }}
                          hitSlop={8}
                          className="h-7 w-7 items-center justify-center rounded-full bg-rose-500/10"
                        >
                          <Trash2 size={14} color="#fb7185" />
                        </Pressable>
                      ) : null}
                    </View>
                    <Text className="text-base font-bold text-white mt-1 leading-snug">
                      {item.title}
                    </Text>
                    <View className="flex-row items-center gap-2 mt-2.5 flex-wrap">
                      {item.location_tag ? (
                        <View className="flex-row items-center gap-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 px-2.5 py-0.5">
                          <MapPin size={11} color="#6ee7b7" />
                          <Text className="text-[11px] font-semibold text-emerald-300">
                            {item.location_tag}
                          </Text>
                        </View>
                      ) : null}
                      <Text className="text-xs text-zinc-500">
                        {formatRelativeTime(item.created_at, lang)}
                      </Text>
                    </View>
                  </View>
                </View>
              </Pressable>
            );
          }}
        />
      )}

      {/* Floating Create Button */}
      <Pressable
        onPress={() => setModalOpen(true)}
        className="absolute bottom-24 right-5 h-14 w-14 items-center justify-center rounded-full bg-[#FF007F] active:opacity-90 shadow-xl"
        style={{ elevation: 10 }}
      >
        <Plus size={26} color="#ffffff" />
      </Pressable>

      {/* Create Post Modal */}
      <Modal
        visible={modalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setModalOpen(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={{ flex: 1 }}
        >
          <Pressable
            onPress={() => setModalOpen(false)}
            className="flex-1 bg-black/70 justify-end"
          >
            <Pressable
              onPress={(e) => e.stopPropagation()}
              className="rounded-t-3xl border-t border-zinc-800 bg-zinc-950 p-6 pb-10"
            >
              <View className="flex-row justify-between items-center mb-5">
                <Text className="text-xl font-black text-white">{t("map.createVibeTitle")}</Text>
                <Pressable
                  onPress={() => setModalOpen(false)}
                  className="h-9 w-9 items-center justify-center rounded-full bg-zinc-900"
                >
                  <X size={18} color="#a1a1aa" />
                </Pressable>
              </View>

              <Text className="text-xs font-bold uppercase tracking-wider text-zinc-400 mb-2">
                {t("map.vibeTitleLabel")}
              </Text>
              <TextInput
                value={title}
                onChangeText={setTitle}
                placeholder={t("map.vibeTitlePlaceholder")}
                placeholderTextColor="#71717a"
                maxLength={240}
                className="h-12 rounded-xl bg-zinc-900 px-4 text-white mb-4 border border-zinc-800"
              />

              <Text className="text-xs font-bold uppercase tracking-wider text-zinc-400 mb-2">
                {t("map.vibeLocationLabel")}
              </Text>
              <TextInput
                value={loc}
                onChangeText={(txt) => {
                  setLoc(txt);
                  setSelectedCoords(null);
                }}
                placeholder={t("map.locationInputPlaceholder")}
                placeholderTextColor="#71717a"
                className="h-12 rounded-xl bg-zinc-900 px-4 text-white mb-3 border border-zinc-800"
              />

              <View className="flex-row flex-wrap gap-2 mb-6">
                {QUICK_SPOTS.map((spot) => {
                  const active = loc === spot.label;
                  return (
                    <Pressable
                      key={spot.label}
                      onPress={() => {
                        setLoc(spot.label);
                        setSelectedCoords({ lat: spot.lat, lng: spot.lng });
                      }}
                      className={`rounded-full px-3 py-1.5 border ${
                        active
                          ? "bg-emerald-600/25 border-emerald-400"
                          : "bg-zinc-900 border-zinc-800"
                      }`}
                    >
                      <Text
                        className={`text-xs font-semibold ${
                          active ? "text-emerald-300" : "text-zinc-400"
                        }`}
                      >
                        {spot.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Pressable
                onPress={createPost}
                disabled={posting || !title.trim()}
                className={`h-12 items-center justify-center rounded-2xl ${
                  title.trim() ? "bg-[#FF007F] active:opacity-90" : "bg-zinc-800 opacity-60"
                }`}
              >
                {posting ? (
                  <AppLoader size="xs" accentColor="#ffffff" />
                ) : (
                  <Text className="text-base font-black text-white">{t("vibe.share")}</Text>
                )}
              </Pressable>
            </Pressable>
          </Pressable>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}
