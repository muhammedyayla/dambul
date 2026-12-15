import React, { useEffect, useState } from "react";
import {
  View,
  Text,
  FlatList,
  Image,
  Pressable,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Bell, MessageCircle } from "lucide-react-native";
import { useRouter } from "expo-router";
import { apiFetch, apiGet, apiPatch, apiPost } from "../../src/api";
import { useUser } from "../../src/context/UserContext";
import { useI18n } from "../../src/i18n";
import { translateNotificationAction } from "../../src/i18n/profileOptionTranslations";
import { formatRelativeTime } from "../../src/lib/time";
import { openProfile } from "../../src/lib/openProfile";
import { optimizeImageUrl } from "../../src/lib/imageUrl";
import { AppLoader } from "../../src/components/AppLoader";

type NotificationRow = {
  id: string;
  actor_id: string | null;
  action: string;
  created_at: string;
  actor_name: string | null;
  actor_avatar: string | null;
};

export default function NotificationsScreen() {
  const router = useRouter();
  const { user, showToast } = useUser();
  const { t, lang } = useI18n();
  const [rows, setRows] = useState<NotificationRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [replyingId, setReplyingId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function loadNotifications() {
      try {
        const list = await apiGet<NotificationRow[]>("/api/notifications");
        if (cancelled) return;
        setRows(list);
        await apiPatch("/api/notifications/read", {}).catch(() => undefined);
        void apiFetch("/api/notifications/unread-count").catch(() => undefined);
      } catch (err) {
        if (!cancelled) {
          showToast(
            err instanceof Error ? err.message : t("common.error"),
            "error"
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void loadNotifications();

    return () => {
      cancelled = true;
    };
  }, [showToast]);

  const handleReply = async (actorId: string) => {
    setReplyingId(actorId);
    try {
      const res = await apiPost<{ thread_id: string }>("/api/chat/threads", {
        other_user_id: actorId,
      });
      if (res.thread_id) {
        router.push(`/chat/${res.thread_id}` as any);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : t("common.error"), "error");
    } finally {
      setReplyingId(null);
    }
  };

  return (
    <SafeAreaView className="flex-1 bg-zinc-950">
      <View className="px-5 pt-3 pb-4">
        <Text className="text-2xl font-black text-white">{t("notif.title")}</Text>
        <Text className="text-xs text-zinc-500 mt-0.5">{t("notif.subtitle")}</Text>
      </View>

      {loading ? (
        <View className="flex-1 items-center justify-center">
          <AppLoader size="lg" />
        </View>
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24 }}
          ListEmptyComponent={
            <View className="py-24 items-center px-6">
              <View className="h-16 w-16 items-center justify-center rounded-full bg-zinc-900 border border-zinc-800 mb-3">
                <Bell size={28} color="#71717a" />
              </View>
              <Text className="text-white text-base font-bold">{t("notif.emptyTitle")}</Text>
              <Text className="text-zinc-500 text-xs mt-1 text-center">
                {t("notif.emptySub")}
              </Text>
            </View>
          }
          renderItem={({ item }) => {
            const isWave = item.action.includes("el salladı");
            const av = optimizeImageUrl(item.actor_avatar, "avatar");
            return (
              <View className="flex-row items-center gap-3 py-3.5 border-b border-zinc-900">
                <Pressable
                  onPress={() => openProfile(router, user?.id, item.actor_id)}
                >
                  {av ? (
                    <Image
                      source={{ uri: av }}
                      className="h-12 w-12 rounded-full bg-zinc-800"
                    />
                  ) : (
                    <View className="h-12 w-12 items-center justify-center rounded-full bg-zinc-800">
                      <Text className="text-base font-bold text-white">
                        {(item.actor_name || "?").slice(0, 1)}
                      </Text>
                    </View>
                  )}
                </Pressable>

                <Pressable
                  className="flex-1"
                  onPress={() => openProfile(router, user?.id, item.actor_id)}
                >
                  <Text className="text-sm text-zinc-200">
                    <Text className="font-bold text-white">{item.actor_name || t("common.someone")}</Text>{" "}
                    {translateNotificationAction(item.action, lang, t)}
                  </Text>
                  <Text className="text-xs text-zinc-500 mt-1">
                    {formatRelativeTime(item.created_at, lang)}
                  </Text>
                </Pressable>

                {item.actor_id && item.actor_id !== user?.id && (
                  <Pressable
                    onPress={() => handleReply(item.actor_id!)}
                    disabled={replyingId === item.actor_id}
                    className={`flex-row items-center gap-1.5 px-3 py-1.5 rounded-full border ${
                      isWave
                        ? "bg-violet-600/20 border-violet-500 active:bg-violet-600/40"
                        : "bg-zinc-900 border-zinc-800 active:bg-zinc-800"
                    }`}
                  >
                    {replyingId === item.actor_id ? (
                      <AppLoader size="xs" accentColor="#c4b5fd" />
                    ) : (
                      <>
                        <MessageCircle size={14} color={isWave ? "#c4b5fd" : "#a1a1aa"} />
                        <Text
                          className={`text-xs font-bold ${
                            isWave ? "text-violet-300" : "text-zinc-300"
                          }`}
                        >
                          {t("notif.reply")}
                        </Text>
                      </>
                    )}
                  </Pressable>
                )}
              </View>
            );
          }}
        />
      )}
    </SafeAreaView>
  );
}
