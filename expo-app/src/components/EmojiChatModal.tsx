import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  View,
  Text,
  Modal,
  Pressable,
  Image,
  FlatList,
  TextInput,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import {
  X,
  MapPin,
  BadgeCheck,
  Trash2,
  Send,
  Users,
  MessageCircle,
  Maximize2,
} from "lucide-react-native";
import { apiDelete, apiGet, apiPost } from "../api";
import { useUser } from "../context/UserContext";
import { useI18n } from "../i18n";
import { openProfile } from "../lib/openProfile";
import { optimizeImageUrl } from "../lib/imageUrl";
import { AppLoader } from "./AppLoader";
import { formatRelativeTime } from "../lib/time";
import type { MapVibe } from "./DiscoveryMap.types";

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

type Props = {
  vibeId: string | null;
  initialVibe?: MapVibe | null;
  onClose: () => void;
  onDeleted?: (vibeId: string) => void;
  onMessageCountChange?: (vibeId: string, count: number) => void;
};

const QUICK_EMOJI_REACTIONS = ["👋", "🔥", "☕", "😂", "❤️", "🎉"];

export function EmojiChatModal({
  vibeId,
  initialVibe,
  onClose,
  onDeleted,
  onMessageCountChange,
}: Props) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user, showToast } = useUser();
  const { t, lang } = useI18n();

  const [post, setPost] = useState<MapVibe | null>(initialVibe || null);
  const [messages, setMessages] = useState<VibeMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const listRef = useRef<FlatList>(null);

  const fetchMessages = useCallback(async () => {
    if (!vibeId) return;
    try {
      const msgs = await apiGet<VibeMessage[]>(`/api/vibe/posts/${vibeId}/messages`);
      setMessages(msgs);
      onMessageCountChange?.(vibeId, msgs.length);
    } catch {
      /* ignore silent poll errors */
    }
  }, [vibeId, onMessageCountChange]);

  useEffect(() => {
    if (!vibeId) {
      setMessages([]);
      setPost(null);
      return;
    }
    setPost(initialVibe || null);
    setLoading(true);
    let cancelled = false;

    void (async () => {
      try {
        const [p, msgs] = await Promise.all([
          apiGet<MapVibe>(`/api/vibe/posts/${vibeId}`),
          apiGet<VibeMessage[]>(`/api/vibe/posts/${vibeId}/messages`).catch(() => []),
        ]);
        if (cancelled) return;
        setPost(p);
        setMessages(msgs);
        onMessageCountChange?.(vibeId, msgs.length);
      } catch (err) {
        if (!cancelled) {
          showToast(err instanceof Error ? err.message : t("vibe.notFound"), "error");
          onClose();
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    const timer = setInterval(() => {
      void fetchMessages();
    }, 4500);

    return () => {
      cancelled = true;
      clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vibeId]);

  const sendMessage = async (customText?: string) => {
    const body = (customText ?? input).trim();
    if (!vibeId || !body || sending) return;
    if (!customText) setInput("");
    setSending(true);
    try {
      const created = await apiPost<VibeMessage>(`/api/vibe/posts/${vibeId}/messages`, { body });
      setMessages((prev) => {
        if (prev.some((m) => m.id === created.id)) return prev;
        const next = [...prev, created];
        onMessageCountChange?.(vibeId, next.length);
        return next;
      });
      setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 80);
    } catch (err) {
      if (!customText) setInput(body);
      showToast(err instanceof Error ? err.message : t("common.error"), "error");
    } finally {
      setSending(false);
    }
  };

  const handleDirectMsg = async () => {
    if (!post) return;
    try {
      const res = await apiPost<{ thread_id: string }>("/api/chat/threads", {
        other_user_id: post.user_id,
      });
      onClose();
      if (res.thread_id) router.push(`/chat/${res.thread_id}` as any);
    } catch (err) {
      showToast(err instanceof Error ? err.message : t("common.error"), "error");
    }
  };

  const handleDelete = async () => {
    if (!post || deleting) return;
    setDeleting(true);
    try {
      await apiDelete(`/api/vibe/posts/${post.id}`);
      showToast(t("map.vibeDeleted"), "info");
      onDeleted?.(post.id);
      onClose();
    } catch (err) {
      showToast(err instanceof Error ? err.message : t("common.error"), "error");
    } finally {
      setDeleting(false);
    }
  };

  const isMine = Boolean(user?.id && post?.user_id === user.id);
  const emoji = post?.emoji || "🔥";
  const authorAvatar = optimizeImageUrl(post?.author_avatar, "avatar");
  const quickReplies = [t("vibeChat.quick1"), t("vibeChat.quick2"), t("vibeChat.quick3")];

  return (
    <Modal
      visible={vibeId !== null}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View className="flex-1 justify-end bg-black/55">
        <Pressable className="flex-1" onPress={onClose} />
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={{ maxHeight: "82%", minHeight: "62%" }}
          className="rounded-t-[28px] border-t border-emerald-500/40 bg-zinc-950 overflow-hidden"
        >
          {/* Sheet Handle */}
          <View className="items-center pt-2.5 pb-1">
            <View className="h-1 w-10 rounded-full bg-zinc-700" />
          </View>

          {/* Header */}
          <View className="flex-row items-center justify-between px-4 py-2.5 border-b border-zinc-900">
            <View className="flex-row items-center gap-2.5 flex-1 min-w-0 pr-2">
              <View className="h-11 w-11 rounded-full bg-zinc-900 border-2 border-emerald-400 items-center justify-center">
                <Text style={{ fontSize: 22 }}>{emoji}</Text>
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text className="text-sm font-black text-white" numberOfLines={1}>
                  {post?.title || t("vibeChat.title")}
                </Text>
                <View className="flex-row items-center gap-1.5 mt-0.5">
                  {post?.location_tag ? (
                    <>
                      <MapPin size={10} color="#6ee7b7" />
                      <Text className="text-[11px] font-semibold text-emerald-300" numberOfLines={1}>
                        {post.location_tag}
                      </Text>
                      <Text className="text-[11px] text-zinc-600">·</Text>
                    </>
                  ) : null}
                  <Text className="text-[11px] text-zinc-400">
                    {t("vibeChat.messagesCount", { count: messages.length })}
                  </Text>
                </View>
              </View>
            </View>

            <View className="flex-row items-center gap-1.5">
              {!isMine && post ? (
                <Pressable
                  onPress={() => void handleDirectMsg()}
                  className="h-8 px-2.5 flex-row items-center gap-1 rounded-full bg-violet-600/25 border border-violet-500/40"
                >
                  <MessageCircle size={13} color="#c4b5fd" />
                  <Text className="text-[10px] font-bold text-violet-200">DM</Text>
                </Pressable>
              ) : null}
              {isMine ? (
                <Pressable
                  onPress={() => void handleDelete()}
                  disabled={deleting}
                  className="h-8 w-8 items-center justify-center rounded-full bg-rose-500/15 border border-rose-500/30"
                >
                  {deleting ? (
                    <AppLoader size="xs" accentColor="#fb7185" />
                  ) : (
                    <Trash2 size={14} color="#fb7185" />
                  )}
                </Pressable>
              ) : null}
              {vibeId ? (
                <Pressable
                  onPress={() => {
                    onClose();
                    router.push(`/vibe/${vibeId}` as any);
                  }}
                  className="h-8 w-8 items-center justify-center rounded-full bg-zinc-900"
                >
                  <Maximize2 size={14} color="#a1a1aa" />
                </Pressable>
              ) : null}
              <Pressable
                onPress={onClose}
                className="h-8 w-8 items-center justify-center rounded-full bg-zinc-900"
              >
                <X size={16} color="#ffffff" />
              </Pressable>
            </View>
          </View>

          {/* Author Strip */}
          {post ? (
            <Pressable
              onPress={() => {
                onClose();
                openProfile(router, user?.id, post.user_id);
              }}
              className="flex-row items-center justify-between px-4 py-2 bg-zinc-900/50 border-b border-zinc-900"
            >
              <View className="flex-row items-center gap-2 flex-1 min-w-0">
                {authorAvatar ? (
                  <Image source={{ uri: authorAvatar }} className="h-6 w-6 rounded-full bg-zinc-800" />
                ) : (
                  <View className="h-6 w-6 rounded-full bg-zinc-800 items-center justify-center">
                    <Text className="text-[10px] font-bold text-white">
                      {(post.author_name || "?").slice(0, 1)}
                    </Text>
                  </View>
                )}
                <Text className="text-xs font-bold text-zinc-200" numberOfLines={1}>
                  {post.author_name}
                </Text>
                {post.author_verified ? <BadgeCheck size={12} color="#38bdf8" /> : null}
              </View>
              <Text className="text-[10px] text-zinc-500">
                {formatRelativeTime(post.created_at, lang)}
              </Text>
            </Pressable>
          ) : null}

          {/* Quick Emoji Reactions + Quick Replies */}
          <View className="flex-row items-center gap-1.5 px-3 pt-2 pb-1 flex-wrap">
            {QUICK_EMOJI_REACTIONS.map((em) => (
              <Pressable
                key={em}
                onPress={() => void sendMessage(em)}
                disabled={sending}
                className="h-8 w-8 items-center justify-center rounded-full bg-zinc-900 border border-zinc-800 active:bg-zinc-800"
              >
                <Text style={{ fontSize: 15 }}>{em}</Text>
              </Pressable>
            ))}
            {quickReplies.slice(0, 2).map((chip) => (
              <Pressable
                key={chip}
                onPress={() => void sendMessage(chip)}
                disabled={sending}
                className="rounded-full border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 active:bg-zinc-800"
              >
                <Text className="text-[11px] font-semibold text-zinc-200">{chip}</Text>
              </Pressable>
            ))}
          </View>

          {/* Messages */}
          {loading && messages.length === 0 ? (
            <View className="flex-1 items-center justify-center py-12">
              <AppLoader size="md" accentColor="#34d399" />
            </View>
          ) : (
            <FlatList
              ref={listRef}
              data={messages}
              keyExtractor={(item) => item.id}
              contentContainerStyle={{ padding: 12, gap: 9, paddingBottom: 16 }}
              onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: false })}
              ListEmptyComponent={
                <View className="py-10 items-center px-6">
                  <View className="h-11 w-11 rounded-full bg-zinc-900 border border-zinc-800 items-center justify-center mb-2.5">
                    <Users size={20} color="#6ee7b7" />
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
                      <Pressable
                        onPress={() => {
                          onClose();
                          openProfile(router, user?.id, item.sender_id);
                        }}
                      >
                        {av ? (
                          <Image source={{ uri: av }} className="h-7 w-7 rounded-full bg-zinc-800 mt-1" />
                        ) : (
                          <View className="h-7 w-7 rounded-full bg-zinc-800 items-center justify-center mt-1">
                            <Text className="text-[11px] font-bold text-white">
                              {(item.sender_name || "?").slice(0, 1)}
                            </Text>
                          </View>
                        )}
                      </Pressable>
                    ) : null}

                    <View
                      className={`max-w-[78%] rounded-2xl px-3.5 py-2 ${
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
          )}

          {/* Input Bar */}
          <View
            style={{ paddingBottom: Math.max(insets.bottom, 12) }}
            className="flex-row items-center gap-2 border-t border-zinc-900 px-3 pt-2.5 bg-zinc-950"
          >
            <TextInput
              value={input}
              onChangeText={setInput}
              placeholder={t("vibeChat.placeholder")}
              placeholderTextColor="#71717a"
              onSubmitEditing={() => void sendMessage()}
              className="flex-1 h-11 rounded-2xl bg-zinc-900 border border-zinc-800 px-4 text-sm text-white"
            />
            <Pressable
              onPress={() => void sendMessage()}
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
      </View>
    </Modal>
  );
}
