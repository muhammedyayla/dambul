import React, { useCallback, useState } from "react";
import {
  View,
  Text,
  FlatList,
  Pressable,
  Image,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter, useFocusEffect } from "expo-router";
import { MessageCircle, Check, CheckCheck, BadgeCheck } from "lucide-react-native";
import { apiGet } from "../../src/api";
import { useUser } from "../../src/context/UserContext";
import { useI18n } from "../../src/i18n";
import { formatRelativeTime } from "../../src/lib/time";
import { optimizeImageUrl } from "../../src/lib/imageUrl";
import { AppLoader } from "../../src/components/AppLoader";

type ThreadRow = {
  thread_id: string;
  other: {
    id: string;
    name: string;
    avatar_url: string | null;
    city: string | null;
    is_verified?: boolean;
  };
  last_message: string | null;
  last_sender_id?: string | null;
  last_status?: "sent" | "delivered" | "read" | "unread" | null;
  last_at: string | null;
  unread_count?: number;
  can_see_read_receipts?: boolean;
};

export default function ChatListScreen() {
  const router = useRouter();
  const { user, setUnreadChatCount } = useUser();
  const { t, lang } = useI18n();
  const [rows, setRows] = useState<ThreadRow[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchThreads = useCallback(
    async (showLoading = false) => {
      if (showLoading) setLoading(true);
      try {
        const list = await apiGet<ThreadRow[]>("/api/chat/threads");
        setRows(list);
        const totalUnread = list.reduce((acc, r) => acc + (r.unread_count || 0), 0);
        setUnreadChatCount(totalUnread);
      } catch {
        /* ignore */
      } finally {
        if (showLoading) setLoading(false);
      }
    },
    [setUnreadChatCount]
  );

  useFocusEffect(
    useCallback(() => {
      const isFirst = rows.length === 0;
      void fetchThreads(isFirst);
      const timer = setInterval(() => {
        void fetchThreads(false);
      }, 10000);
      return () => clearInterval(timer);
    }, [fetchThreads, rows.length])
  );

  return (
    <SafeAreaView className="flex-1 bg-zinc-950">
      <View className="px-5 pt-3 pb-4 flex-row items-center justify-between">
        <Text className="text-2xl font-black text-white">{t("chat.title")}</Text>
      </View>

      {loading ? (
        <View className="flex-1 items-center justify-center">
          <AppLoader size="lg" />
        </View>
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(item) => item.thread_id}
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24 }}
          ListEmptyComponent={
            <View className="py-24 items-center px-6">
              <View className="h-16 w-16 rounded-full bg-zinc-900 border border-zinc-800 items-center justify-center mb-4">
                <MessageCircle size={28} color="#a78bfa" />
              </View>
              <Text className="text-white text-base font-black">{t("chat.emptyTitle")}</Text>
              <Text className="text-zinc-500 text-xs mt-1.5 text-center max-w-xs">
                {t("chat.emptySub")}
              </Text>
              <Pressable
                onPress={() => router.replace("/(tabs)/swipe")}
                className="mt-5 rounded-2xl bg-violet-600 px-6 py-3 active:bg-violet-700"
              >
                <Text className="text-xs font-bold text-white">{t("chat.startDiscover")}</Text>
              </Pressable>
            </View>
          }
          renderItem={({ item }) => {
            const av = optimizeImageUrl(item.other.avatar_url, "avatar");
            const unread = item.unread_count || 0;
            const isMyLast = Boolean(user?.id && item.last_sender_id === user.id);

            return (
              <Pressable
                onPress={() => router.push(`/chat/${item.thread_id}` as any)}
                className="flex-row items-center gap-3.5 py-3.5 border-b border-zinc-900 active:opacity-75"
              >
                <View className="relative">
                  {av ? (
                    <Image source={{ uri: av }} className="h-14 w-14 rounded-full bg-zinc-800" />
                  ) : (
                    <View className="h-14 w-14 items-center justify-center rounded-full bg-zinc-800">
                      <Text className="text-xl font-bold text-white">
                        {item.other.name.slice(0, 1)}
                      </Text>
                    </View>
                  )}
                  {unread > 0 ? (
                    <View className="absolute -top-1 -right-1 min-w-[22px] h-[22px] px-1.5 rounded-full bg-[#FF007F] items-center justify-center border-2 border-zinc-950">
                      <Text className="text-[10px] font-black text-white">+{unread}</Text>
                    </View>
                  ) : null}
                </View>

                <View className="flex-1 min-w-0">
                  <View className="flex-row items-center gap-1.5">
                    <Text className="text-base font-bold text-white" numberOfLines={1}>
                      {item.other.name}
                    </Text>
                    {item.other.is_verified ? <BadgeCheck size={14} color="#38bdf8" /> : null}
                  </View>

                  <View className="flex-row items-center gap-1 mt-0.5">
                    {isMyLast && item.last_status ? (
                      item.last_status === "read" ? (
                        <CheckCheck size={14} color="#38bdf8" />
                      ) : item.last_status === "delivered" ? (
                        <CheckCheck size={14} color="#71717a" />
                      ) : (
                        <Check size={14} color="#71717a" />
                      )
                    ) : null}
                    <Text
                      numberOfLines={1}
                      className={`text-sm flex-1 ${
                        unread > 0 ? "text-white font-bold" : "text-zinc-400"
                      }`}
                    >
                      {item.last_message || t("chat.noMessages")}
                    </Text>
                  </View>
                </View>

                <View className="items-end gap-1.5">
                  {item.last_at ? (
                    <Text
                      className={`text-xs ${
                        unread > 0 ? "text-pink-400 font-bold" : "text-zinc-500"
                      }`}
                    >
                      {formatRelativeTime(item.last_at, lang)}
                    </Text>
                  ) : null}
                  {unread > 0 ? (
                    <View className="rounded-full bg-[#FF007F] px-2 py-0.5">
                      <Text className="text-[10px] font-black text-white">+{unread}</Text>
                    </View>
                  ) : isMyLast && item.last_status ? (
                    <Text
                      className={`text-[10px] font-semibold ${
                        item.last_status === "read" ? "text-sky-400" : "text-zinc-500"
                      }`}
                    >
                      {item.last_status === "read"
                        ? t("chat.read")
                        : item.last_status === "delivered"
                          ? t("chat.delivered")
                          : t("chat.sent")}
                    </Text>
                  ) : null}
                </View>
              </Pressable>
            );
          }}
        />
      )}
    </SafeAreaView>
  );
}
