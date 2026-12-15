import React, { useEffect, useState } from "react";
import {
  View,
  Text,
  FlatList,
  Image,
  Pressable,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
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
  Bell,
  MessageCircle,
  Sparkles,
  Hand,
  Heart,
} from "lucide-react-native";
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

function NotificationCard({
  item,
  index,
  myUserId,
  lang,
  t,
  replying,
  onOpenProfile,
  onReply,
}: {
  item: NotificationRow;
  index: number;
  myUserId?: string;
  lang: "tr" | "en" | "ar" | "es" | "fr" | "de" | "ru";
  t: (k: any, params?: any) => string;
  replying: boolean;
  onOpenProfile: () => void;
  onReply: () => void;
}) {
  const btnScale = useSharedValue(1);
  const btnStyle = useAnimatedStyle(() => ({
    transform: [{ scale: btnScale.value }],
  }));

  const actionLower = item.action.toLowerCase();
  const isWave = actionLower.includes("el salladı") || actionLower.includes("wave");
  const isMatch =
    actionLower.includes("eşleş") ||
    actionLower.includes("match") ||
    actionLower.includes("beğen") ||
    actionLower.includes("like") ||
    actionLower.includes("kazı");
  const av = optimizeImageUrl(item.actor_avatar, "avatar");

  const ringColor = isMatch
    ? "#FF007F"
    : isWave
      ? "#a78bfa"
      : "rgba(56, 189, 248, 0.5)";

  return (
    <Animated.View
      entering={FadeInDown.delay(Math.min(index, 8) * 45).duration(340)}
      className={`flex-row items-center gap-3 rounded-2xl border p-3.5 ${
        isMatch
          ? "border-pink-500/35 bg-pink-950/15"
          : isWave
            ? "border-violet-500/35 bg-violet-950/15"
            : "border-zinc-800/85 bg-zinc-900/75"
      }`}
    >
      <Pressable onPress={onOpenProfile} className="relative">
        <View
          style={{
            width: 52,
            height: 52,
            borderRadius: 26,
            padding: 2,
            borderWidth: 2,
            borderColor: ringColor,
            backgroundColor: "#09090b",
          }}
        >
          {av ? (
            <Image
              source={{ uri: av }}
              style={{ width: "100%", height: "100%", borderRadius: 24 }}
              resizeMode="cover"
            />
          ) : (
            <View className="w-full h-full items-center justify-center rounded-full bg-zinc-800">
              <Text className="text-base font-black text-white">
                {(item.actor_name || "?").slice(0, 1)}
              </Text>
            </View>
          )}
        </View>
        <View
          style={{
            position: "absolute",
            right: -2,
            bottom: -2,
            width: 20,
            height: 20,
            borderRadius: 10,
            backgroundColor: isMatch ? "#FF007F" : isWave ? "#7c3aed" : "#0284c7",
            alignItems: "center",
            justifyContent: "center",
            borderWidth: 2,
            borderColor: "#09090b",
          }}
        >
          {isMatch ? (
            <Heart size={10} color="#ffffff" fill="#ffffff" />
          ) : isWave ? (
            <Hand size={10} color="#ffffff" />
          ) : (
            <Sparkles size={10} color="#ffffff" />
          )}
        </View>
      </Pressable>

      <Pressable className="flex-1 min-w-0" onPress={onOpenProfile}>
        <Text className="text-sm text-zinc-200 leading-5">
          <Text className="font-black text-white">
            {item.actor_name || t("common.someone")}
          </Text>{" "}
          {translateNotificationAction(item.action, lang, t)}
        </Text>
        <Text className="text-[11px] font-medium text-zinc-500 mt-1">
          {formatRelativeTime(item.created_at, lang)}
        </Text>
      </Pressable>

      {item.actor_id && item.actor_id !== myUserId ? (
        <Animated.View style={btnStyle}>
          <Pressable
            onPress={onReply}
            disabled={replying}
            onPressIn={() => {
              btnScale.value = withSpring(0.94, { damping: 16, stiffness: 320 });
            }}
            onPressOut={() => {
              btnScale.value = withSpring(1, { damping: 14, stiffness: 260 });
            }}
            className={`flex-row items-center gap-1.5 px-3 py-2 rounded-full border ${
              isMatch
                ? "bg-pink-500/20 border-pink-500/55"
                : isWave
                  ? "bg-violet-600/20 border-violet-400/60"
                  : "bg-zinc-950 border-zinc-700"
            }`}
          >
            {replying ? (
              <AppLoader size="xs" accentColor={isMatch ? "#FF007F" : "#c4b5fd"} />
            ) : (
              <>
                <MessageCircle
                  size={13}
                  color={isMatch ? "#f472b6" : isWave ? "#c4b5fd" : "#a1a1aa"}
                />
                <Text
                  className={`text-xs font-black ${
                    isMatch
                      ? "text-pink-200"
                      : isWave
                        ? "text-violet-200"
                        : "text-zinc-200"
                  }`}
                >
                  {t("notif.reply")}
                </Text>
              </>
            )}
          </Pressable>
        </Animated.View>
      ) : null}
    </Animated.View>
  );
}

function AnimatedEmptyNotifications({
  title,
  subtitle,
}: {
  title: string;
  subtitle: string;
}) {
  const breathe = useSharedValue(0);

  useEffect(() => {
    breathe.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 1500, easing: Easing.inOut(Easing.sin) }),
        withTiming(0, { duration: 1500, easing: Easing.inOut(Easing.sin) })
      ),
      -1,
      false
    );
    return () => cancelAnimation(breathe);
  }, [breathe]);

  const haloStyle = useAnimatedStyle(() => ({
    opacity: 0.2 + breathe.value * 0.28,
    transform: [{ scale: 0.94 + breathe.value * 0.16 }],
  }));

  return (
    <Animated.View entering={FadeInDown.duration(380)} className="py-24 items-center px-6">
      <View
        style={{ width: 92, height: 92, alignItems: "center", justifyContent: "center" }}
        className="mb-3"
      >
        <Animated.View
          pointerEvents="none"
          style={[
            {
              position: "absolute",
              width: 92,
              height: 92,
              borderRadius: 46,
              backgroundColor: "rgba(251, 191, 36, 0.16)",
              borderWidth: 1,
              borderColor: "rgba(251, 191, 36, 0.35)",
            },
            haloStyle,
          ]}
        />
        <View className="h-16 w-16 items-center justify-center rounded-full bg-zinc-900 border border-amber-400/35">
          <Bell size={28} color="#fcd34d" />
        </View>
      </View>
      <Text className="text-white text-base font-black text-center">{title}</Text>
      <Text className="text-zinc-400 text-xs mt-1.5 text-center max-w-xs leading-5">
        {subtitle}
      </Text>
    </Animated.View>
  );
}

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
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: "#09090b" }}>
      <Animated.View
        entering={FadeInDown.duration(320)}
        className="px-5 pt-3 pb-3.5 border-b border-zinc-900 flex-row items-center justify-between gap-2"
      >
        <View className="flex-row items-center gap-2.5 flex-1 min-w-0">
          <View className="h-9 w-9 rounded-2xl bg-amber-500/15 border border-amber-400/40 items-center justify-center">
            <Bell size={18} color="#fcd34d" />
          </View>
          <View className="flex-1 min-w-0">
            <Text className="text-2xl font-black text-white" numberOfLines={1}>
              {t("notif.title")}
            </Text>
            <Text className="text-xs text-zinc-400 mt-0.5" numberOfLines={1}>
              {t("notif.subtitle")}
            </Text>
          </View>
        </View>
        {rows.length > 0 ? (
          <View className="rounded-full bg-zinc-900 border border-zinc-800 px-3 py-1">
            <Text className="text-[11px] font-black text-amber-200">{rows.length}</Text>
          </View>
        ) : null}
      </Animated.View>

      {loading ? (
        <View className="flex-1 items-center justify-center">
          <AppLoader size="lg" accentColor="#fbbf24" />
        </View>
      ) : (
        <FlatList
          style={{ flex: 1 }}
          data={rows}
          keyExtractor={(item) => item.id}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{
            paddingHorizontal: 14,
            paddingTop: 12,
            paddingBottom: 28,
            gap: 10,
          }}
          ListEmptyComponent={
            <AnimatedEmptyNotifications
              title={t("notif.emptyTitle")}
              subtitle={t("notif.emptySub")}
            />
          }
          renderItem={({ item, index }) => (
            <NotificationCard
              item={item}
              index={index}
              myUserId={user?.id}
              lang={lang}
              t={t}
              replying={replyingId === item.actor_id}
              onOpenProfile={() => openProfile(router, user?.id, item.actor_id)}
              onReply={() => {
                if (item.actor_id) void handleReply(item.actor_id);
              }}
            />
          )}
        />
      )}
    </SafeAreaView>
  );
}
