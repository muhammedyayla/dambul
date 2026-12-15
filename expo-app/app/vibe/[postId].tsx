import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  View,
  Text,
  Image,
  Pressable,
  FlatList,
  TextInput,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import {
  ChevronLeft,
  MapPin,
  BadgeCheck,
  Trash2,
  Send,
  Users,
  MessageCircle,
} from "lucide-react-native";
import { apiDelete, apiGet, apiPost } from "../../src/api";
import { useUser } from "../../src/context/UserContext";
import { useI18n } from "../../src/i18n";
import { openProfile } from "../../src/lib/openProfile";
import { optimizeImageUrl } from "../../src/lib/imageUrl";
import { formatRelativeTime } from "../../src/lib/time";
import { AppLoader } from "../../src/components/AppLoader";

type PostDetail = {
  id: string;
  user_id: string;
  title: string;
  emoji?: string | null;
  location_tag: string | null;
  created_at: string;
  author_name: string;
  author_avatar: string | null;
  author_city: string | null;
  author_tags: unknown;
  author_verified?: boolean;
  message_count?: number;
};

type VibeMessage = {
  id: string;
  vibe_id: string;
  sender_id: string;
  body: string;
  created_at: string;
  sender_name: string;
  sender_avatar: string | null;
  sender_verified?: boolean;
};

export default function VibePostDetailScreen() {
  const { postId } = useLocalSearchParams<{ postId?: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user, showToast } = useUser();
  const { t, lang } = useI18n();

  const [post, setPost] = useState<PostDetail | null>(null);
  const [messages, setMessages] = useState<VibeMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const listRef = useRef<FlatList>(null);

  const loadMessages = useCallback(async () => {
    if (!postId) return;
    try {
      const msgs = await apiGet<VibeMessage[]>(`/api/vibe/posts/${postId}/messages`);
      setMessages(msgs);
    } catch {
      /* ignore silent poll errors */
    }
  }, [postId]);

  useEffect(() => {
    if (!postId) {
      setLoading(false);
      setErrorMsg("Invalid vibe link.");
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const [p, msgs] = await Promise.all([
          apiGet<PostDetail>(`/api/vibe/posts/${postId}`),
          apiGet<VibeMessage[]>(`/api/vibe/posts/${postId}/messages`).catch(() => []),
        ]);
        if (cancelled) return;
        setPost(p);
        setMessages(msgs);
      } catch (err) {
        if (!cancelled) setErrorMsg(err instanceof Error ? err.message : t("vibe.notFound"));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    // Yalnızca ekran açıkken 6 sn'de bir hafif sohbet güncellemesi
    const timer = setInterval(() => {
      void loadMessages();
    }, 6000);

    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [postId, loadMessages, t]);

  const sendGroupMessage = async (customText?: string) => {
    const body = (customText ?? input).trim();
    if (!postId || !body || sending) return;
    if (!customText) setInput("");
    setSending(true);
    try {
      const created = await apiPost<VibeMessage>(`/api/vibe/posts/${postId}/messages`, { body });
      setMessages((prev) =>
        prev.some((m) => m.id === created.id) ? prev : [...prev, created]
      );
      setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 80);
    } catch (err) {
      if (!customText) setInput(body);
      showToast(err instanceof Error ? err.message : "Error", "error");
    } finally {
      setSending(false);
    }
  };

  const sendDirectMsg = async () => {
    if (!post) return;
    try {
      const r = await apiPost<{ thread_id: string }>("/api/chat/threads", {
        other_user_id: post.user_id,
      });
      router.push(`/chat/${r.thread_id}` as any);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Error", "error");
    }
  };

  const handleDelete = async () => {
    if (!post || deleting) return;
    setDeleting(true);
    try {
      await apiDelete(`/api/vibe/posts/${post.id}`);
      showToast(t("map.vibeDeleted"), "info");
      if (router.canGoBack()) router.back();
      else router.replace("/(tabs)/map");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Error", "error");
      setDeleting(false);
    }
  };

  if (loading) {
    return (
      <SafeAreaView className="flex-1 bg-zinc-950 items-center justify-center">
        <AppLoader size="lg" />
      </SafeAreaView>
    );
  }

  if (!post) {
    return (
      <SafeAreaView className="flex-1 bg-zinc-950 items-center justify-center px-6">
        <Text className="text-lg font-black text-white">{t("vibe.notFound")}</Text>
        <Text className="text-xs text-zinc-400 text-center mt-2">{errorMsg}</Text>
        <Pressable
          onPress={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)/map"))}
          className="mt-5 rounded-2xl bg-zinc-800 px-6 py-3"
        >
          <Text className="text-xs font-bold text-white">{t("common.back")}</Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  const isMine = Boolean(user?.id && post.user_id === user.id);
  const authorAvatar = optimizeImageUrl(post.author_avatar, "avatar");
  const quickReplies = [t("vibeChat.quick1"), t("vibeChat.quick2"), t("vibeChat.quick3")];

  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: "#09090b" }}>
      {/* Header */}
      <View className="flex-row items-center justify-between px-4 py-2.5 border-b border-zinc-900">
        <View className="flex-row items-center flex-1 min-w-0 pr-2">
          <Pressable
            onPress={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)/map"))}
            className="h-10 w-10 items-center justify-center rounded-full bg-zinc-900 mr-2.5"
          >
            <ChevronLeft size={22} color="#ffffff" />
          </Pressable>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text className="text-base font-black text-white" numberOfLines={1}>
              {t("vibeChat.title")}
            </Text>
            <Text className="text-[11px] text-zinc-400" numberOfLines={1}>
              {t("vibeChat.messagesCount", { count: messages.length })}
            </Text>
          </View>
        </View>

        <View className="flex-row items-center gap-2">
          {!isMine ? (
            <Pressable
              onPress={sendDirectMsg}
              className="h-9 px-3 flex-row items-center gap-1.5 rounded-full bg-violet-600/20 border border-violet-500/40"
            >
              <MessageCircle size={14} color="#c4b5fd" />
              <Text className="text-[11px] font-bold text-violet-200">DM</Text>
            </Pressable>
          ) : null}
          {isMine ? (
            <Pressable
              onPress={handleDelete}
              disabled={deleting}
              className="h-9 w-9 items-center justify-center rounded-full bg-rose-500/15 border border-rose-500/30"
            >
              {deleting ? (
                <AppLoader size="xs" accentColor="#fb7185" />
              ) : (
                <Trash2 size={16} color="#fb7185" />
              )}
            </Pressable>
          ) : null}
        </View>
      </View>

      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={{ flex: 1 }}
      >
        {/* Vibe Bilgi Kartı */}
        <View className="mx-3 mt-3 rounded-2xl border border-emerald-500/30 bg-zinc-900/75 p-3.5">
          <View className="flex-row items-center justify-between gap-2 mb-2">
            <Pressable
              onPress={() => openProfile(router, user?.id, post.user_id)}
              className="flex-row items-center gap-2.5 flex-1 min-w-0"
            >
              {authorAvatar ? (
                <Image source={{ uri: authorAvatar }} className="h-9 w-9 rounded-full bg-zinc-800" />
              ) : (
                <View className="h-9 w-9 rounded-full bg-zinc-800 items-center justify-center">
                  <Text className="text-xs font-bold text-white">
                    {post.author_name.slice(0, 1)}
                  </Text>
                </View>
              )}
              <View style={{ flex: 1, minWidth: 0 }}>
                <View className="flex-row items-center gap-1">
                  <Text className="text-xs font-black text-white" numberOfLines={1}>
                    {post.author_name}
                  </Text>
                  {post.author_verified ? <BadgeCheck size={13} color="#38bdf8" /> : null}
                </View>
                <Text className="text-[10px] text-zinc-400">
                  {formatRelativeTime(post.created_at, lang)}
                </Text>
              </View>
            </Pressable>

            {post.location_tag ? (
              <View className="flex-row items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-1 max-w-[46%]">
                <MapPin size={11} color="#6ee7b7" />
                <Text className="text-[10px] font-bold text-emerald-300" numberOfLines={1}>
                  {post.location_tag}
                </Text>
              </View>
            ) : null}
          </View>
          <View className="flex-row items-center gap-2.5">
            <View className="h-11 w-11 rounded-full bg-zinc-950 border border-emerald-400/60 items-center justify-center">
              <Text style={{ fontSize: 22 }}>{post.emoji || "🔥"}</Text>
            </View>
            <Text className="text-base font-black text-white leading-snug flex-1">{post.title}</Text>
          </View>
        </View>

        {/* Hızlı Katılım / Mesaj Çipleri */}
        <View className="flex-row flex-wrap gap-1.5 px-3 pt-2.5 pb-1">
          {quickReplies.map((chip) => (
            <Pressable
              key={chip}
              onPress={() => void sendGroupMessage(chip)}
              disabled={sending}
              className="rounded-full border border-zinc-800 bg-zinc-900 px-3 py-1.5 active:bg-zinc-800"
            >
              <Text className="text-[11px] font-semibold text-zinc-200">{chip}</Text>
            </Pressable>
          ))}
        </View>

        {/* Ortak Grup Sohbet Akışı */}
        <FlatList
          ref={listRef}
          data={messages}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{ padding: 14, gap: 10, paddingBottom: 20 }}
          onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: false })}
          ListEmptyComponent={
            <View className="py-16 items-center px-6">
              <View className="h-12 w-12 rounded-full bg-zinc-900 border border-zinc-800 items-center justify-center mb-3">
                <Users size={22} color="#6ee7b7" />
              </View>
              <Text className="text-zinc-400 text-xs font-semibold text-center">
                {t("vibeChat.empty")}
              </Text>
            </View>
          }
          renderItem={({ item }) => {
            const isSelf = Boolean(user?.id && item.sender_id === user.id);
            const av = optimizeImageUrl(item.sender_avatar, "avatar");
            return (
              <View className={`flex-row gap-2 ${isSelf ? "justify-end" : "justify-start"}`}>
                {!isSelf ? (
                  <Pressable onPress={() => openProfile(router, user?.id, item.sender_id)}>
                    {av ? (
                      <Image source={{ uri: av }} className="h-8 w-8 rounded-full bg-zinc-800 mt-1" />
                    ) : (
                      <View className="h-8 w-8 rounded-full bg-zinc-800 items-center justify-center mt-1">
                        <Text className="text-xs font-bold text-white">
                          {(item.sender_name || "?").slice(0, 1)}
                        </Text>
                      </View>
                    )}
                  </Pressable>
                ) : null}

                <View
                  className={`max-w-[78%] rounded-2xl px-3.5 py-2.5 ${
                    isSelf
                      ? "bg-emerald-600 rounded-br-sm"
                      : "bg-zinc-900 border border-zinc-800 rounded-bl-sm"
                  }`}
                >
                  {!isSelf ? (
                    <View className="flex-row items-center gap-1 mb-0.5">
                      <Text className="text-[11px] font-black text-emerald-300">
                        {item.sender_name}
                      </Text>
                      {item.sender_verified ? <BadgeCheck size={11} color="#38bdf8" /> : null}
                    </View>
                  ) : null}
                  <Text className="text-sm text-white leading-snug">{item.body}</Text>
                  <Text
                    className={`text-[10px] mt-1 ${
                      isSelf ? "text-emerald-100/75 text-right" : "text-zinc-500"
                    }`}
                  >
                    {formatRelativeTime(item.created_at, lang)}
                  </Text>
                </View>
              </View>
            );
          }}
        />

        {/* Mesaj Yazma Barı */}
        <View
          style={{ paddingBottom: Math.max(insets.bottom, 12) }}
          className="flex-row items-center gap-2 border-t border-zinc-900 px-3 pt-2.5 bg-zinc-950"
        >
          <TextInput
            value={input}
            onChangeText={setInput}
            placeholder={t("vibeChat.placeholder")}
            placeholderTextColor="#71717a"
            onSubmitEditing={() => void sendGroupMessage()}
            className="flex-1 h-11 rounded-2xl bg-zinc-900 border border-zinc-800 px-4 text-sm text-white"
          />
          <Pressable
            onPress={() => void sendGroupMessage()}
            disabled={!input.trim() || sending}
            className={`h-11 w-11 items-center justify-center rounded-2xl ${
              input.trim() ? "bg-emerald-600 active:bg-emerald-700" : "bg-zinc-800"
            }`}
          >
            {sending ? (
              <AppLoader size="xs" accentColor="#34d399" />
            ) : (
              <Send size={17} color="#ffffff" />
            )}
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
