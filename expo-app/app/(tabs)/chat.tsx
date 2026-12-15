import React, { useCallback, useEffect, useState } from "react";
import {
  View,
  Text,
  FlatList,
  Pressable,
  Image,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter, useFocusEffect } from "expo-router";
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
  MessageCircle,
  Check,
  CheckCheck,
  BadgeCheck,
  Sparkles,
  Zap,
  ChevronRight,
} from "lucide-react-native";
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

function ChatRowCard({
  item,
  index,
  myUserId,
  lang,
  t,
  onPress,
}: {
  item: ThreadRow;
  index: number;
  myUserId?: string;
  lang: "tr" | "en" | "ar" | "es" | "fr" | "de" | "ru";
  t: (k: any, params?: any) => string;
  onPress: () => void;
}) {
  const scale = useSharedValue(1);
  const pressStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const av = optimizeImageUrl(item.other.avatar_url, "avatar");
  const unread = item.unread_count || 0;
  const isMyLast = Boolean(myUserId && item.last_sender_id === myUserId);

  return (
    <Animated.View
      entering={FadeInDown.delay(Math.min(index, 8) * 45).duration(340)}
      style={pressStyle}
    >
      <Pressable
        onPress={onPress}
        onPressIn={() => {
          scale.value = withSpring(0.98, { damping: 16, stiffness: 320 });
        }}
        onPressOut={() => {
          scale.value = withSpring(1, { damping: 14, stiffness: 260 });
        }}
        style={
          unread > 0
            ? {
                shadowColor: "#FF007F",
                shadowOpacity: 0.16,
                shadowRadius: 12,
                elevation: 3,
              }
            : undefined
        }
        className={`flex-row items-center gap-3.5 rounded-2xl border p-3.5 ${
          unread > 0
            ? "border-pink-500/45 bg-pink-950/15"
            : "border-zinc-800/85 bg-zinc-900/75"
        }`}
      >
        {/* Avatar with glowing status ring */}
        <View className="relative">
          <View
            style={{
              width: 58,
              height: 58,
              borderRadius: 29,
              padding: 2,
              borderWidth: 2,
              borderColor: unread > 0 ? "#FF007F" : "rgba(167, 139, 250, 0.35)",
              backgroundColor: "#09090b",
            }}
          >
            {av ? (
              <Image
                source={{ uri: av }}
                style={{ width: "100%", height: "100%", borderRadius: 26 }}
                resizeMode="cover"
              />
            ) : (
              <View className="w-full h-full items-center justify-center rounded-full bg-zinc-800">
                <Text className="text-xl font-black text-white">
                  {item.other.name.slice(0, 1)}
                </Text>
              </View>
            )}
          </View>
          {unread > 0 ? (
            <View
              style={{
                position: "absolute",
                top: -2,
                right: -2,
                minWidth: 22,
                height: 22,
                borderRadius: 11,
                backgroundColor: "#FF007F",
                paddingHorizontal: 5,
                alignItems: "center",
                justifyContent: "center",
                borderWidth: 2,
                borderColor: "#09090b",
              }}
            >
              <Text className="text-[10px] font-black text-white">
                +{unread > 99 ? "99" : unread}
              </Text>
            </View>
          ) : null}
        </View>

        <View className="flex-1 min-w-0">
          <View className="flex-row items-center gap-1.5">
            <Text className="text-base font-black text-white flex-shrink" numberOfLines={1}>
              {item.other.name}
            </Text>
            {item.other.is_verified ? <BadgeCheck size={14} color="#38bdf8" /> : null}
          </View>

          <View className="flex-row items-center gap-1.5 mt-1">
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

        <View className="items-end gap-1.5 pl-1">
          {item.last_at ? (
            <Text
              className={`text-[11px] ${
                unread > 0 ? "text-pink-300 font-black" : "text-zinc-500 font-semibold"
              }`}
            >
              {formatRelativeTime(item.last_at, lang)}
            </Text>
          ) : null}
          {unread > 0 ? (
            <View className="rounded-full bg-[#FF007F] px-2 py-0.5">
              <Text className="text-[10px] font-black text-white">
                +{unread > 99 ? "99" : unread}
              </Text>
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
          ) : (
            <ChevronRight size={15} color="#52525b" />
          )}
        </View>
      </Pressable>
    </Animated.View>
  );
}

function AnimatedEmptyChats({
  title,
  subtitle,
  ctaLabel,
  onStartDiscover,
}: {
  title: string;
  subtitle: string;
  ctaLabel: string;
  onStartDiscover: () => void;
}) {
  const breathe = useSharedValue(0);

  useEffect(() => {
    breathe.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 1400, easing: Easing.inOut(Easing.sin) }),
        withTiming(0, { duration: 1400, easing: Easing.inOut(Easing.sin) })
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
    <Animated.View entering={FadeInDown.duration(400)} className="py-24 items-center px-6">
      <View
        style={{ width: 92, height: 92, alignItems: "center", justifyContent: "center" }}
        className="mb-4"
      >
        <Animated.View
          pointerEvents="none"
          style={[
            {
              position: "absolute",
              width: 92,
              height: 92,
              borderRadius: 46,
              backgroundColor: "rgba(167, 139, 250, 0.22)",
              borderWidth: 1,
              borderColor: "rgba(167, 139, 250, 0.45)",
            },
            haloStyle,
          ]}
        />
        <View className="h-16 w-16 rounded-full bg-zinc-900 border border-violet-500/45 items-center justify-center">
          <MessageCircle size={28} color="#a78bfa" />
        </View>
      </View>
      <Text className="text-white text-base font-black text-center">{title}</Text>
      <Text className="text-zinc-400 text-xs mt-1.5 text-center max-w-xs leading-5">
        {subtitle}
      </Text>
      <Pressable
        onPress={onStartDiscover}
        style={{
          shadowColor: "#a78bfa",
          shadowOpacity: 0.35,
          shadowRadius: 12,
          elevation: 5,
        }}
        className="mt-5 flex-row items-center gap-2 rounded-2xl bg-violet-600 px-6 py-3.5 active:bg-violet-700"
      >
        <Sparkles size={15} color="#ffffff" />
        <Text className="text-xs font-black text-white">{ctaLabel}</Text>
      </Pressable>
    </Animated.View>
  );
}

export default function ChatListScreen() {
  const router = useRouter();
  const { user, setUnreadChatCount } = useUser();
  const { t, lang } = useI18n();
  const isTr = lang === "tr";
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

  const totalUnread = rows.reduce((acc, r) => acc + (r.unread_count || 0), 0);

  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: "#09090b" }}>
      {/* Header */}
      <Animated.View
        entering={FadeInDown.duration(320)}
        className="px-5 pt-3 pb-3.5 border-b border-zinc-900"
      >
        <View className="flex-row items-center justify-between gap-2">
          <View className="flex-row items-center gap-2.5">
            <View className="h-9 w-9 rounded-2xl bg-violet-500/15 border border-violet-400/40 items-center justify-center">
              <MessageCircle size={18} color="#a78bfa" />
            </View>
            <View>
              <Text className="text-2xl font-black text-white">{t("chat.title")}</Text>
            </View>
          </View>
          {totalUnread > 0 ? (
            <View className="rounded-full bg-[#FF007F] px-3 py-1">
              <Text className="text-[11px] font-black text-white">
                {totalUnread} {isTr ? "yeni" : "new"}
              </Text>
            </View>
          ) : rows.length > 0 ? (
            <View className="rounded-full bg-zinc-900 border border-zinc-800 px-3 py-1">
              <Text className="text-[11px] font-bold text-zinc-400">
                {rows.length} {isTr ? "sohbet" : "chats"}
              </Text>
            </View>
          ) : null}
        </View>

        {rows.length > 0 ? (
          <View className="flex-row items-center gap-1.5 mt-2.5 rounded-xl bg-violet-950/25 border border-violet-500/30 px-3 py-2">
            <Zap size={12} color="#f472b6" />
            <Text className="text-[11px] font-semibold text-violet-200 flex-1" numberOfLines={1}>
              {isTr
                ? "İpucu: Sohbet içinde ⚡ Kıvılcım Düellosu oyna & 📅 Buluşma öner!"
                : "Tip: Play ⚡ Spark Sync & send 📅 Date Blueprint invites inside any chat!"}
            </Text>
          </View>
        ) : null}
      </Animated.View>

      {loading ? (
        <View className="flex-1 items-center justify-center">
          <AppLoader size="lg" accentColor="#a78bfa" />
        </View>
      ) : (
        <FlatList
          style={{ flex: 1 }}
          data={rows}
          keyExtractor={(item) => item.thread_id}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{
            paddingHorizontal: 14,
            paddingTop: 12,
            paddingBottom: 28,
            gap: 10,
          }}
          ListEmptyComponent={
            <AnimatedEmptyChats
              title={t("chat.emptyTitle")}
              subtitle={t("chat.emptySub")}
              ctaLabel={t("chat.startDiscover")}
              onStartDiscover={() => router.replace("/(tabs)/swipe")}
            />
          }
          renderItem={({ item, index }) => (
            <ChatRowCard
              item={item}
              index={index}
              myUserId={user?.id}
              lang={lang}
              t={t}
              onPress={() => router.push(`/chat/${item.thread_id}` as any)}
            />
          )}
        />
      )}
    </SafeAreaView>
  );
}
