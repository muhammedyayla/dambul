import React, { useCallback, useEffect, useState } from "react";
import {
  View,
  Text,
  ScrollView,
  TextInput,
  Pressable,
  Image,
  ActivityIndicator,
  Modal,
  Switch,
  useWindowDimensions,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import {
  ShieldCheck,
  LayoutDashboard,
  Users,
  Sparkles,
  Flag,
  Sliders,
  Sun,
  Moon,
  Search,
  RefreshCw,
  BadgeCheck,
  Ban,
  Trash2,
  Pencil,
  CheckCircle2,
  XCircle,
  LogOut,
  ArrowLeft,
  Database,
  X,
  MapPin,
  TrendingUp,
  Heart,
  AlertTriangle,
  Compass,
  Music,
  Ticket,
  EyeOff,
  Zap,
  Lock,
  MessageSquare,
} from "lucide-react-native";
import { apiDelete, apiGet, apiPatch, apiPost } from "../src/api";
import { useUser } from "../src/context/UserContext";
import { useI18n } from "../src/i18n";
import { optimizeImageUrl } from "../src/lib/imageUrl";
import { formatRelativeTime } from "../src/lib/time";
import { LanguagePickerModal } from "../src/components/LanguagePickerModal";
import type { PublicAppConfig } from "../src/types";

type AdminTab = "overview" | "users" | "messages" | "data" | "vibes" | "reports" | "settings";

type AdminThreadRow = {
  id: string;
  created_at: string;
  user_a_id: string;
  user_a_name: string;
  user_a_email: string | null;
  user_a_avatar: string | null;
  user_a_city: string | null;
  user_b_id: string;
  user_b_name: string;
  user_b_email: string | null;
  user_b_avatar: string | null;
  user_b_city: string | null;
  message_count: number;
  last_message: string | null;
  last_message_at: string | null;
};

type AdminMessageRow = {
  id: string;
  thread_id: string;
  sender_id: string;
  body: string;
  created_at: string;
  read_at: string | null;
  sender_name: string | null;
  sender_avatar: string | null;
};

type StatsPayload = {
  overview: {
    totalUsers: number;
    active24h: number;
    active7d: number;
    verifiedUsers: number;
    bannedUsers: number;
    dummyUsers: number;
    realUsers: number;
    newUsers7d: number;
    totalVibes: number;
    activeVibes: number;
    dailyVibes: number;
    totalLikes: number;
    totalPasses: number;
    totalMatches: number;
    matchRatePercent: number;
    totalReports: number;
    pendingReports: number;
    totalMessages?: number;
    messages24h?: number;
    totalVibeMessages?: number;
  };
  featureStats?: {
    totalCrossings: number;
    crossingPairs: number;
    spotifyUsers: number;
    totalScratches: number;
    scratchRevealed: number;
    scratchConnected: number;
    scratchConversionPercent: number;
    blindAnswersCount: number;
    freeNowActiveCount: number;
    completedProfilesCount: number;
    avgMessagesPerMatch: number;
  };
  tableCounts?: Record<string, number>;
  topGenres?: { genre: string; count: number }[];
  topHotspots?: { spot: string; count: number }[];
  demographics?: {
    avgAge: number | null;
    minAge: number | null;
    maxAge: number | null;
    avgHeight: number | null;
    bioCount: number;
    ageDistribution: { bucket: string; count: number }[];
    topLookingFor: { label: string; count: number }[];
    topZodiacs: { label: string; count: number }[];
  };
  genderSplit?: { female: number; male: number; other: number };
  systemHealth?: {
    dbLatencyMs: number;
    uptimeSeconds: number;
    memoryMb: number;
    googleOauthReady: boolean;
    cloudinaryReady: boolean;
    ablyReady: boolean;
  };
  recentUsers?: {
    id: string;
    name: string;
    city: string | null;
    is_dummy: boolean;
    is_verified: boolean;
    created_at: string;
  }[];
  districts: { district: string; count: number }[];
  dailyUsers: { day: string; count: number }[];
  dailyVibes: { day: string; count: number }[];
};

type AdminUserRow = {
  id: string;
  name: string;
  email: string | null;
  avatar_url: string | null;
  city: string | null;
  gender: string | null;
  bio: string | null;
  height: number | null;
  role: string;
  is_verified: boolean;
  is_banned: boolean;
  ban_reason: string | null;
  is_dummy: boolean;
  show_on_map: boolean;
  last_active_at: string | null;
  created_at: string;
  vibe_count: number;
  report_count: number;
};

type AdminVibeRow = {
  id: string;
  user_id: string;
  title: string;
  location_tag: string | null;
  category: string | null;
  is_active: boolean;
  expires_at: string | null;
  created_at: string;
  author_name: string;
  author_avatar: string | null;
  author_city: string | null;
  author_verified: boolean;
  author_banned: boolean;
};

type AdminReportRow = {
  id: string;
  reporter_id: string;
  target_user_id: string;
  vibe_post_id: string | null;
  reason: string;
  status: string;
  admin_note: string | null;
  created_at: string;
  reporter_name: string | null;
  target_name: string | null;
  target_avatar: string | null;
  target_banned: boolean;
  target_city: string | null;
  vibe_title: string | null;
};

type FeatureDataPayload = {
  recentCrossings: {
    id: string;
    crossing_count: number;
    last_location_name: string | null;
    last_crossed_at: string;
    user_a_name: string;
    user_a_city: string | null;
    user_b_name: string;
    user_b_city: string | null;
  }[];
  recentScratches: {
    id: string;
    scratch_date: string;
    revealed: boolean;
    matched_action: string | null;
    created_at: string;
    user_name: string;
    target_name: string;
    target_city: string | null;
  }[];
  spotifyUsers: {
    id: string;
    name: string;
    city: string | null;
    is_dummy: boolean;
    spotify_username: string | null;
    favorite_song: string | null;
    favorite_artist: string | null;
    music_genres: string[] | null;
  }[];
  recentBlindAnswers: {
    id: string;
    prompt_key: string;
    answer_text: string;
    created_at: string;
    user_name: string;
    user_city: string | null;
  }[];
};

export default function AdminDashboardScreen() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const isDesktop = width >= 960;
  const isCompactPhone = width < 400;
  const isMobileStack = width < 560;

  const { user, refreshUser, refreshConfig, clearUser, showToast } = useUser();
  const { t, lang, languageOption } = useI18n();

  const [dark, setDark] = useState(true);
  const [langModalOpen, setLangModalOpen] = useState(false);
  const [checkingAuth, setCheckingAuth] = useState(true);

  const [broadcastText, setBroadcastText] = useState("");
  const [sendingBroadcast, setSendingBroadcast] = useState(false);

  const [tab, setTab] = useState<AdminTab>("overview");
  const [busy, setBusy] = useState(false);

  const [stats, setStats] = useState<StatsPayload | null>(null);
  const [featureData, setFeatureData] = useState<FeatureDataPayload | null>(null);
  const [usersList, setUsersList] = useState<AdminUserRow[]>([]);
  const [usersTotal, setUsersTotal] = useState(0);
  const [userSearch, setUserSearch] = useState("");
  const [userFilter, setUserFilter] = useState("all");

  const [vibesList, setVibesList] = useState<AdminVibeRow[]>([]);
  const [vibeSearch, setVibeSearch] = useState("");
  const [vibeStatusFilter, setVibeStatusFilter] = useState("all");

  const [reportsList, setReportsList] = useState<AdminReportRow[]>([]);
  const [reportFilter, setReportFilter] = useState("all");

  const [settingsForm, setSettingsForm] = useState<PublicAppConfig>({
    default_map_zoom: 11,
    max_discovery_distance_km: 50,
    vibe_ttl_hours: 24,
    maintenance_mode: false,
    allow_new_signups: true,
  });
  const [savingSettings, setSavingSettings] = useState(false);

  const [editingUser, setEditingUser] = useState<AdminUserRow | null>(null);
  const [editName, setEditName] = useState("");
  const [editCity, setEditCity] = useState("");
  const [editBio, setEditBio] = useState("");
  const [editVerified, setEditVerified] = useState(false);
  const [editBanned, setEditBanned] = useState(false);
  const [editBanReason, setEditBanReason] = useState("");
  const [savingUser, setSavingUser] = useState(false);

  const [confirmDeleteUser, setConfirmDeleteUser] = useState<AdminUserRow | null>(null);

  // Sohbetler / Mesajlar İzleme (Ayrı Sayfa)
  const [threadsList, setThreadsList] = useState<AdminThreadRow[]>([]);
  const [threadSearch, setThreadSearch] = useState("");
  const [loadingThreads, setLoadingThreads] = useState(false);
  const [activeThreadDetail, setActiveThreadDetail] = useState<{
    thread: AdminThreadRow;
    messages: AdminMessageRow[];
  } | null>(null);
  const [loadingThreadDetail, setLoadingThreadDetail] = useState(false);

  const isAdmin = Boolean(user && user.role === "admin");

  const theme = dark
    ? {
        bg: "#09090b",
        panel: "#111116",
        card: "#18181f",
        border: "#27272f",
        text: "#ffffff",
        sub: "#a1a1aa",
        muted: "#71717a",
        input: "#0e0e13",
        accentBg: "rgba(255, 0, 127, 0.16)",
      }
    : {
        bg: "#f4f4f8",
        panel: "#ffffff",
        card: "#ffffff",
        border: "#e4e4ec",
        text: "#09090b",
        sub: "#52525b",
        muted: "#71717a",
        input: "#f8fafc",
        accentBg: "rgba(255, 0, 127, 0.10)",
      };

  useEffect(() => {
    void (async () => {
      if (!user) await refreshUser({ silent: true });
      setCheckingAuth(false);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadStats = useCallback(async () => {
    try {
      const data = await apiGet<StatsPayload>("/api/admin/stats");
      setStats(data);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Error", "error");
    }
  }, [showToast]);

  const loadFeatureData = useCallback(async () => {
    try {
      const [statsRes, featRes] = await Promise.all([
        apiGet<StatsPayload>("/api/admin/stats"),
        apiGet<FeatureDataPayload>("/api/admin/feature-data"),
      ]);
      setStats(statsRes);
      setFeatureData(featRes);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Error", "error");
    }
  }, [showToast]);

  const loadUsers = useCallback(async () => {
    try {
      const q = new URLSearchParams({
        search: userSearch.trim(),
        filter: userFilter,
        limit: "80",
      });
      const data = await apiGet<{ total: number; users: AdminUserRow[] }>(
        `/api/admin/users?${q.toString()}`
      );
      setUsersList(data.users);
      setUsersTotal(data.total);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Error", "error");
    }
  }, [userSearch, userFilter, showToast]);

  const loadVibes = useCallback(async () => {
    try {
      const q = new URLSearchParams({
        search: vibeSearch.trim(),
        status: vibeStatusFilter,
      });
      const data = await apiGet<AdminVibeRow[]>(`/api/admin/vibes?${q.toString()}`);
      setVibesList(data);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Error", "error");
    }
  }, [vibeSearch, vibeStatusFilter, showToast]);

  const loadReports = useCallback(async () => {
    try {
      const q = new URLSearchParams({ status: reportFilter });
      const data = await apiGet<AdminReportRow[]>(`/api/admin/reports?${q.toString()}`);
      setReportsList(data);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Error", "error");
    }
  }, [reportFilter, showToast]);

  const loadSettings = useCallback(async () => {
    try {
      const data = await apiGet<PublicAppConfig>("/api/admin/settings");
      setSettingsForm({
        default_map_zoom: Number(data.default_map_zoom) || 11,
        max_discovery_distance_km: Number(data.max_discovery_distance_km) || 50,
        vibe_ttl_hours: Number(data.vibe_ttl_hours) || 24,
        maintenance_mode: Boolean(data.maintenance_mode),
        allow_new_signups: data.allow_new_signups !== false,
      });
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Error", "error");
    }
  }, [showToast]);

  const loadMessages = useCallback(async () => {
    setLoadingThreads(true);
    try {
      const q = new URLSearchParams();
      if (threadSearch.trim()) q.set("search", threadSearch.trim());
      const data = await apiGet<AdminThreadRow[]>(`/api/admin/messages?${q.toString()}`);
      setThreadsList(Array.isArray(data) ? data : []);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Error", "error");
    } finally {
      setLoadingThreads(false);
    }
  }, [threadSearch, showToast]);

  const openThreadDetail = useCallback(
    async (threadId: string) => {
      setLoadingThreadDetail(true);
      try {
        const res = await apiGet<{ thread: AdminThreadRow; messages: AdminMessageRow[] }>(
          `/api/admin/messages/${threadId}`
        );
        setActiveThreadDetail(res);
      } catch (err) {
        showToast(err instanceof Error ? err.message : "Error", "error");
      } finally {
        setLoadingThreadDetail(false);
      }
    },
    [showToast]
  );

  const deleteAdminMessage = useCallback(
    async (messageId: string) => {
      try {
        await apiDelete(`/api/admin/messages/${messageId}`);
        setActiveThreadDetail((prev) =>
          prev
            ? { ...prev, messages: prev.messages.filter((m) => m.id !== messageId) }
            : prev
        );
        showToast(lang === "tr" ? "Mesaj silindi." : "Message deleted.", "info");
      } catch (err) {
        showToast(err instanceof Error ? err.message : "Error", "error");
      }
    },
    [lang, showToast]
  );

  useEffect(() => {
    if (!isAdmin) return;
    if (tab === "overview") void loadStats();
    else if (tab === "data") void loadFeatureData();
    else if (tab === "users") void loadUsers();
    else if (tab === "messages") void loadMessages();
    else if (tab === "vibes") void loadVibes();
    else if (tab === "reports") void loadReports();
    else if (tab === "settings") void loadSettings();
  }, [isAdmin, tab, loadStats, loadFeatureData, loadUsers, loadMessages, loadVibes, loadReports, loadSettings]);

  const openEditModal = (u: AdminUserRow) => {
    setEditingUser(u);
    setEditName(u.name || "");
    setEditCity(u.city || "");
    setEditBio(u.bio || "");
    setEditVerified(Boolean(u.is_verified));
    setEditBanned(Boolean(u.is_banned));
    setEditBanReason(u.ban_reason || "");
  };

  const saveEditUser = async () => {
    if (!editingUser) return;
    setSavingUser(true);
    try {
      await apiPatch(`/api/admin/users/${editingUser.id}`, {
        name: editName.trim(),
        city: editCity.trim() || null,
        bio: editBio.trim() || null,
        is_verified: editVerified,
        is_banned: editBanned,
        ban_reason: editBanned ? editBanReason.trim() || "Admin decision" : null,
      });
      setEditingUser(null);
      showToast(t("common.done"), "success");
      void loadUsers();
      void loadStats();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Error", "error");
    } finally {
      setSavingUser(false);
    }
  };

  const quickToggleUserFlag = async (u: AdminUserRow, field: "is_verified" | "is_banned") => {
    try {
      const nextVal = !u[field];
      await apiPatch(`/api/admin/users/${u.id}`, {
        [field]: nextVal,
        ...(field === "is_banned" && nextVal ? { ban_reason: "Admin moderation" } : {}),
      });
      setUsersList((prev) =>
        prev.map((row) => (row.id === u.id ? { ...row, [field]: nextVal } : row))
      );
      showToast(t("common.done"), "success");
      void loadStats();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Error", "error");
    }
  };

  const handleDeleteUser = async (u: AdminUserRow) => {
    try {
      await apiDelete(`/api/admin/users/${u.id}`);
      setUsersList((prev) => prev.filter((row) => row.id !== u.id));
      setConfirmDeleteUser(null);
      showToast(t("common.done"), "info");
      void loadStats();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Error", "error");
    }
  };

  const handleSeedDummy = async () => {
    setBusy(true);
    try {
      const res = await apiPost<{ usersSeeded: number; vibesSeeded: number }>(
        "/api/admin/dummy/seed",
        {}
      );
      showToast(`${res.usersSeeded} users · ${res.vibesSeeded} vibes`, "success");
      void loadStats();
      if (tab === "users") void loadUsers();
      if (tab === "vibes") void loadVibes();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Error", "error");
    } finally {
      setBusy(false);
    }
  };

  const handleClearDummy = async () => {
    setBusy(true);
    try {
      const res = await apiDelete<{ deletedUsers: number; deletedVibes: number }>(
        "/api/admin/dummy/clear"
      );
      showToast(`-${res.deletedUsers} users · -${res.deletedVibes} vibes`, "info");
      void loadStats();
      if (tab === "users") void loadUsers();
      if (tab === "vibes") void loadVibes();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Error", "error");
    } finally {
      setBusy(false);
    }
  };

  const handleBroadcast = async () => {
    const msg = broadcastText.trim();
    if (msg.length < 3 || sendingBroadcast) return;
    setSendingBroadcast(true);
    try {
      const res = await apiPost<{ ok: boolean; sentCount: number }>("/api/admin/broadcast", {
        message: msg,
      });
      setBroadcastText("");
      showToast(`📢 ${res.sentCount} kullanıcıya duyuru gönderildi!`, "success");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Error", "error");
    } finally {
      setSendingBroadcast(false);
    }
  };

  const handleDeleteVibe = async (vibeId: string) => {
    try {
      await apiDelete(`/api/admin/vibes/${vibeId}`);
      setVibesList((prev) => prev.filter((v) => v.id !== vibeId));
      showToast(t("map.vibeDeleted"), "info");
      void loadStats();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Error", "error");
    }
  };

  const handleReportAction = async (
    report: AdminReportRow,
    opts: { status: "resolved" | "dismissed"; ban_target?: boolean; delete_vibe?: boolean }
  ) => {
    try {
      await apiPatch(`/api/admin/reports/${report.id}`, opts);
      showToast(t("common.done"), "success");
      void loadReports();
      void loadStats();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Error", "error");
    }
  };

  const handleSaveSettings = async () => {
    setSavingSettings(true);
    try {
      await apiPatch("/api/admin/settings", settingsForm);
      await refreshConfig();
      showToast(t("common.done"), "success");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Error", "error");
    } finally {
      setSavingSettings(false);
    }
  };

  const handleAdminLogout = async () => {
    await clearUser();
    await apiPost("/api/auth/logout", {}).catch(() => undefined);
  };

  if (checkingAuth) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: theme.bg, alignItems: "center", justifyContent: "center" }}>
        <ActivityIndicator size="large" color="#FF007F" />
      </SafeAreaView>
    );
  }

  if (!isAdmin) {
    return (
      <SafeAreaView
        style={{
          flex: 1,
          backgroundColor: theme.bg,
          alignItems: "center",
          justifyContent: "center",
          padding: 20,
        }}
      >
        <View
          style={{
            width: "100%",
            maxWidth: 400,
            backgroundColor: theme.card,
            borderColor: theme.border,
            borderWidth: 1,
            borderRadius: 26,
            padding: 26,
            alignItems: "center",
          }}
        >
          <View
            style={{
              width: 60,
              height: 60,
              borderRadius: 18,
              backgroundColor: "rgba(244, 63, 94, 0.14)",
              borderWidth: 1,
              borderColor: "rgba(244, 63, 94, 0.35)",
              alignItems: "center",
              justifyContent: "center",
              marginBottom: 16,
            }}
          >
            <Lock size={28} color="#fb7185" />
          </View>
          <Text
            style={{
              color: theme.text,
              fontSize: 19,
              fontWeight: "900",
              textAlign: "center",
            }}
          >
            {lang === "tr" ? "Yetkisiz Erişim" : "Access Restricted"}
          </Text>
          <Text
            style={{
              color: theme.sub,
              fontSize: 13,
              textAlign: "center",
              marginTop: 8,
              lineHeight: 20,
            }}
          >
            {lang === "tr"
              ? "Yönetim paneli şifre ile girişe kapalıdır. Yalnızca kurucu yönetici Google hesabıyla oturum açıldığında erişilebilir."
              : "This panel is locked and only accessible when signed in with the founder administrator Google account."}
          </Text>
          <Pressable
            onPress={() => router.replace(user ? "/(tabs)/map" : "/login")}
            style={{
              marginTop: 22,
              width: "100%",
              height: 48,
              borderRadius: 14,
              backgroundColor: "#FF007F",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Text style={{ color: "#ffffff", fontWeight: "900", fontSize: 14 }}>
              ← {t("admin.backApp")}
            </Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  const NAV_ITEMS: { key: AdminTab; label: string; icon: React.ComponentType<{ size: number; color: string }> }[] = [
    { key: "overview", label: t("admin.tabOverview"), icon: LayoutDashboard },
    { key: "users", label: t("admin.tabUsers"), icon: Users },
    { key: "messages", label: lang === "tr" ? "Mesajlar" : "Messages", icon: MessageSquare },
    { key: "data", label: lang === "tr" ? "Özellikler" : "Features", icon: Database },
    { key: "vibes", label: t("admin.tabVibes"), icon: Sparkles },
    { key: "reports", label: t("admin.tabReports"), icon: Flag },
    { key: "settings", label: t("admin.tabSettings"), icon: Sliders },
  ];

  const maxDistrictCount = Math.max(1, ...(stats?.districts.map((d) => d.count) || [1]));
  const maxDailyUsers = Math.max(1, ...(stats?.dailyUsers.map((d) => d.count) || [1]));
  const maxDailyVibes = Math.max(1, ...(stats?.dailyVibes.map((d) => d.count) || [1]));

  const kpiBasis = isDesktop ? "31.5%" : isCompactPhone ? "100%" : "47.5%";

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.bg }}>
      <View style={{ flex: 1, flexDirection: isDesktop ? "row" : "column" }}>
        {/* DESKTOP SIDEBAR */}
        {isDesktop ? (
          <View
            style={{
              width: 248,
              backgroundColor: theme.panel,
              borderRightWidth: 1,
              borderRightColor: theme.border,
              padding: 18,
              justifyContent: "space-between",
            }}
          >
            <View>
              <View className="flex-row items-center gap-3 mb-7">
                <View
                  style={{
                    width: 38,
                    height: 38,
                    borderRadius: 12,
                    backgroundColor: "#FF007F",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <ShieldCheck size={20} color="#ffffff" />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={{ color: theme.text, fontSize: 17, fontWeight: "900" }} numberOfLines={1}>
                    {t("common.appName")}
                  </Text>
                  <Text style={{ color: theme.muted, fontSize: 10, fontWeight: "700" }} numberOfLines={1}>
                    ADMIN CONTROL
                  </Text>
                </View>
              </View>

              <View className="gap-1.5">
                {NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const active = tab === item.key;
                  const badge =
                    item.key === "reports" && stats?.overview.pendingReports
                      ? stats.overview.pendingReports
                      : null;
                  return (
                    <Pressable
                      key={item.key}
                      onPress={() => setTab(item.key)}
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        justifyContent: "space-between",
                        paddingHorizontal: 12,
                        paddingVertical: 11,
                        borderRadius: 12,
                        backgroundColor: active ? theme.accentBg : "transparent",
                      }}
                    >
                      <View className="flex-row items-center gap-2.5 flex-1 min-w-0">
                        <Icon size={17} color={active ? "#FF007F" : theme.sub} />
                        <Text
                          numberOfLines={1}
                          style={{
                            color: active ? "#FF007F" : theme.text,
                            fontWeight: active ? "800" : "600",
                            fontSize: 13,
                            flexShrink: 1,
                          }}
                        >
                          {item.label}
                        </Text>
                      </View>
                      {badge ? (
                        <View
                          style={{
                            backgroundColor: "#f43f5e",
                            borderRadius: 99,
                            paddingHorizontal: 7,
                            paddingVertical: 2,
                          }}
                        >
                          <Text style={{ color: "#fff", fontSize: 10, fontWeight: "900" }}>
                            {badge}
                          </Text>
                        </View>
                      ) : null}
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View className="gap-2">
              <Pressable
                onPress={() => router.replace("/(tabs)/map")}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 8,
                  padding: 11,
                  borderRadius: 12,
                  borderWidth: 1,
                  borderColor: theme.border,
                }}
              >
                <ArrowLeft size={15} color={theme.sub} />
                <Text style={{ color: theme.text, fontSize: 13, fontWeight: "700" }} numberOfLines={1}>
                  {t("admin.backApp")}
                </Text>
              </Pressable>
              <Pressable
                onPress={handleAdminLogout}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 8,
                  padding: 11,
                  borderRadius: 12,
                  backgroundColor: "rgba(244, 63, 94, 0.12)",
                }}
              >
                <LogOut size={15} color="#fb7185" />
                <Text style={{ color: "#fb7185", fontSize: 13, fontWeight: "700" }} numberOfLines={1}>
                  {t("admin.logout")}
                </Text>
              </Pressable>
            </View>
          </View>
        ) : null}

        {/* MAIN AREA */}
        <View style={{ flex: 1, minWidth: 0 }}>
          {/* TOP HEADER (Tam Responsive — dar telefonda bile sıfır taşma) */}
          <View
            style={{
              backgroundColor: theme.panel,
              borderBottomWidth: 1,
              borderBottomColor: theme.border,
              paddingHorizontal: isCompactPhone ? 12 : 18,
              paddingVertical: 12,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 8,
            }}
          >
            <View className="flex-row items-center gap-2.5 flex-1 min-w-0">
              {!isDesktop ? (
                <Pressable
                  onPress={() => router.replace("/(tabs)/map")}
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: 10,
                    backgroundColor: theme.input,
                    borderColor: theme.border,
                    borderWidth: 1,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <ArrowLeft size={17} color={theme.text} />
                </Pressable>
              ) : null}
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text
                  style={{
                    color: theme.text,
                    fontSize: isCompactPhone ? 15 : 17,
                    fontWeight: "900",
                  }}
                  numberOfLines={1}
                >
                  {NAV_ITEMS.find((n) => n.key === tab)?.label}
                </Text>
                <Text style={{ color: theme.muted, fontSize: 11 }} numberOfLines={1}>
                  {t("admin.welcome")}, {user?.name}
                </Text>
              </View>
            </View>

            <View className="flex-row items-center gap-1.5">
              <Pressable
                onPress={() => setLangModalOpen(true)}
                style={{
                  height: 34,
                  paddingHorizontal: 9,
                  borderRadius: 10,
                  backgroundColor: theme.input,
                  borderColor: theme.border,
                  borderWidth: 1,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Text style={{ fontSize: 14 }}>{languageOption.flag}</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  if (tab === "overview") void loadStats();
                  else if (tab === "data") void loadFeatureData();
                  else if (tab === "users") void loadUsers();
                  else if (tab === "messages") void loadMessages();
                  else if (tab === "vibes") void loadVibes();
                  else if (tab === "reports") void loadReports();
                  else if (tab === "settings") void loadSettings();
                }}
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 10,
                  backgroundColor: theme.input,
                  borderColor: theme.border,
                  borderWidth: 1,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <RefreshCw size={15} color={theme.sub} />
              </Pressable>
              <Pressable
                onPress={() => setDark((d) => !d)}
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 10,
                  backgroundColor: theme.input,
                  borderColor: theme.border,
                  borderWidth: 1,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                {dark ? <Sun size={15} color="#fcd34d" /> : <Moon size={15} color="#52525b" />}
              </Pressable>
              {!isDesktop ? (
                <Pressable
                  onPress={handleAdminLogout}
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: 10,
                    backgroundColor: "rgba(244, 63, 94, 0.14)",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <LogOut size={15} color="#fb7185" />
                </Pressable>
              ) : null}
            </View>
          </View>

          {/* MOBILE TABS — Sabit yükseklikli yatay çubuk, sıfır kesilme/kırpma */}
          {!isDesktop ? (
            <View
              style={{
                height: 58,
                flexShrink: 0,
                backgroundColor: theme.panel,
                borderBottomWidth: 1,
                borderBottomColor: theme.border,
                justifyContent: "center",
              }}
            >
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{
                  paddingHorizontal: 12,
                  gap: 8,
                  alignItems: "center",
                  height: 58,
                }}
              >
                {NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const active = tab === item.key;
                  const badge =
                    item.key === "reports" && stats?.overview.pendingReports
                      ? stats.overview.pendingReports
                      : null;
                  return (
                    <Pressable
                      key={item.key}
                      onPress={() => setTab(item.key)}
                      style={{
                        height: 38,
                        flexDirection: "row",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: 6,
                        paddingHorizontal: 14,
                        borderRadius: 999,
                        backgroundColor: active ? "#FF007F" : theme.input,
                        borderWidth: 1,
                        borderColor: active ? "#FF007F" : theme.border,
                      }}
                    >
                      <Icon size={14} color={active ? "#ffffff" : theme.sub} />
                      <Text
                        numberOfLines={1}
                        style={{
                          color: active ? "#ffffff" : theme.text,
                          fontSize: 12,
                          fontWeight: "800",
                          lineHeight: 16,
                        }}
                      >
                        {item.label}
                      </Text>
                      {badge ? (
                        <View
                          style={{
                            backgroundColor: active ? "#ffffff" : "#f43f5e",
                            borderRadius: 99,
                            paddingHorizontal: 6,
                            height: 18,
                            alignItems: "center",
                            justifyContent: "center",
                          }}
                        >
                          <Text
                            style={{
                              color: active ? "#FF007F" : "#ffffff",
                              fontSize: 10,
                              fontWeight: "900",
                            }}
                          >
                            {badge}
                          </Text>
                        </View>
                      ) : null}
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>
          ) : null}

          {/* CONTENT */}
          <ScrollView
            contentContainerStyle={{
              padding: isCompactPhone ? 12 : 18,
              paddingBottom: 60,
              gap: 16,
            }}
          >
            {/* OVERVIEW */}
            {tab === "overview" ? (
              <>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
                  {[
                    {
                      label: t("admin.kpiTotalUsers"),
                      value: stats?.overview.totalUsers ?? 0,
                      sub: `${stats?.overview.realUsers ?? 0} · ${stats?.overview.dummyUsers ?? 0} dummy`,
                      color: "#a78bfa",
                      icon: Users,
                    },
                    {
                      label: t("admin.kpiActive24h"),
                      value: stats?.overview.active24h ?? 0,
                      sub: `+${stats?.overview.newUsers7d ?? 0} (7d)`,
                      color: "#34d399",
                      icon: TrendingUp,
                    },
                    {
                      label: t("admin.kpiVibes"),
                      value: `${stats?.overview.dailyVibes ?? 0} / ${stats?.overview.activeVibes ?? 0}`,
                      sub: `Total: ${stats?.overview.totalVibes ?? 0}`,
                      color: "#fbbf24",
                      icon: Sparkles,
                    },
                    {
                      label: t("admin.kpiMatches"),
                      value: `${stats?.overview.totalMatches ?? 0} (${stats?.overview.matchRatePercent ?? 0}%)`,
                      sub: `${stats?.overview.totalLikes ?? 0} likes`,
                      color: "#FF007F",
                      icon: Heart,
                    },
                    {
                      label: t("admin.kpiVerified"),
                      value: stats?.overview.verifiedUsers ?? 0,
                      sub: `${stats?.overview.bannedUsers ?? 0} banned`,
                      color: "#38bdf8",
                      icon: BadgeCheck,
                    },
                    {
                      label: t("admin.kpiReports"),
                      value: stats?.overview.pendingReports ?? 0,
                      sub: `Total: ${stats?.overview.totalReports ?? 0}`,
                      color: "#fb7185",
                      icon: AlertTriangle,
                    },
                  ].map((kpi) => {
                    const Icon = kpi.icon;
                    return (
                      <View
                        key={kpi.label}
                        style={{
                          flexGrow: 1,
                          flexBasis: kpiBasis,
                          backgroundColor: theme.card,
                          borderColor: theme.border,
                          borderWidth: 1,
                          borderRadius: 18,
                          padding: 14,
                        }}
                      >
                        <View className="flex-row items-center justify-between gap-2 mb-1.5">
                          <Text
                            style={{ color: theme.sub, fontSize: 11, fontWeight: "700", flexShrink: 1 }}
                            numberOfLines={1}
                          >
                            {kpi.label}
                          </Text>
                          <Icon size={16} color={kpi.color} />
                        </View>
                        <Text style={{ color: theme.text, fontSize: 21, fontWeight: "900" }} numberOfLines={1}>
                          {kpi.value}
                        </Text>
                        <Text style={{ color: theme.muted, fontSize: 11, marginTop: 3 }} numberOfLines={1}>
                          {kpi.sub}
                        </Text>
                      </View>
                    );
                  })}
                </View>

                {/* DEMOGRAFİ & PROFİL ORTALAMALARI (Yaş, Boy, Dağılım, Tercihler) */}
                {stats?.demographics ? (
                  <View
                    style={{
                      backgroundColor: theme.card,
                      borderColor: theme.border,
                      borderWidth: 1,
                      borderRadius: 20,
                      padding: 16,
                      gap: 14,
                    }}
                  >
                    <Text style={{ color: theme.text, fontSize: 15, fontWeight: "900" }}>
                      📊 {lang === "tr" ? "Kullanıcı Demografisi & Profil Ortalamaları" : "User Demographics & Averages"}
                    </Text>

                    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
                      {[
                        {
                          label: lang === "tr" ? "Ortalama Yaş" : "Avg Age",
                          val: stats.demographics.avgAge ? `${stats.demographics.avgAge}` : "—",
                          sub:
                            stats.demographics.minAge && stats.demographics.maxAge
                              ? `${stats.demographics.minAge} - ${stats.demographics.maxAge} yaş aralığı`
                              : "",
                          color: "#FF007F",
                        },
                        {
                          label: lang === "tr" ? "Ortalama Boy" : "Avg Height",
                          val: stats.demographics.avgHeight ? `${stats.demographics.avgHeight} cm` : "—",
                          sub: `${stats.demographics.bioCount} biyografili profil`,
                          color: "#38bdf8",
                        },
                        {
                          label: lang === "tr" ? "Toplam Mesaj" : "Messages",
                          val: `${stats.overview.totalMessages ?? 0}`,
                          sub: `Son 24s: +${stats.overview.messages24h ?? 0}`,
                          color: "#34d399",
                        },
                      ].map((m) => (
                        <View
                          key={m.label}
                          style={{
                            flexGrow: 1,
                            flexBasis: isCompactPhone ? "100%" : "30%",
                            backgroundColor: theme.input,
                            borderColor: theme.border,
                            borderWidth: 1,
                            borderRadius: 14,
                            padding: 12,
                          }}
                        >
                          <Text style={{ color: theme.sub, fontSize: 11, fontWeight: "700" }}>{m.label}</Text>
                          <Text style={{ color: m.color, fontSize: 20, fontWeight: "900", marginTop: 2 }}>
                            {m.val}
                          </Text>
                          {m.sub ? (
                            <Text style={{ color: theme.muted, fontSize: 10, marginTop: 2 }}>{m.sub}</Text>
                          ) : null}
                        </View>
                      ))}
                    </View>

                    {/* Yaş Aralığı Dağılımı */}
                    {stats.demographics.ageDistribution.length > 0 ? (
                      <View style={{ gap: 8 }}>
                        <Text style={{ color: theme.sub, fontSize: 11, fontWeight: "800", textTransform: "uppercase" }}>
                          {lang === "tr" ? "Yaş Aralığı Dağılımı" : "Age Distribution"}
                        </Text>
                        {(() => {
                          const maxAgeCount = Math.max(
                            1,
                            ...stats.demographics!.ageDistribution.map((b) => b.count)
                          );
                          return stats.demographics!.ageDistribution.map((b) => (
                            <View key={b.bucket} style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                              <Text style={{ color: theme.text, width: 46, fontSize: 12, fontWeight: "800" }}>
                                {b.bucket}
                              </Text>
                              <View
                                style={{
                                  flex: 1,
                                  height: 10,
                                  borderRadius: 99,
                                  backgroundColor: theme.input,
                                  overflow: "hidden",
                                }}
                              >
                                <View
                                  style={{
                                    width: `${Math.max(8, Math.round((b.count / maxAgeCount) * 100))}%`,
                                    height: "100%",
                                    backgroundColor: "#a78bfa",
                                    borderRadius: 99,
                                  }}
                                />
                              </View>
                              <Text style={{ color: theme.sub, width: 32, textAlign: "right", fontSize: 12, fontWeight: "800" }}>
                                {b.count}
                              </Text>
                            </View>
                          ));
                        })()}
                      </View>
                    ) : null}

                    {/* Popüler İlişki Tercihleri & Burçlar */}
                    {stats.demographics.topLookingFor.length > 0 ? (
                      <View style={{ gap: 6 }}>
                        <Text style={{ color: theme.sub, fontSize: 11, fontWeight: "800", textTransform: "uppercase" }}>
                          {lang === "tr" ? "En Çok Arananlar" : "Top Looking For"}
                        </Text>
                        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                          {stats.demographics.topLookingFor.map((lf) => (
                            <View
                              key={lf.label}
                              style={{
                                backgroundColor: theme.input,
                                borderColor: theme.border,
                                borderWidth: 1,
                                borderRadius: 99,
                                paddingHorizontal: 10,
                                paddingVertical: 5,
                              }}
                            >
                              <Text style={{ color: theme.text, fontSize: 11, fontWeight: "700" }}>
                                {lf.label} ({lf.count})
                              </Text>
                            </View>
                          ))}
                        </View>
                      </View>
                    ) : null}
                  </View>
                ) : null}

                {/* SİSTEM SAĞLIĞI, MESAJ TRAFİĞİ & CİNSİYET DAĞILIMI */}
                {stats?.systemHealth ? (
                  <View style={{ flexDirection: isDesktop ? "row" : "column", gap: 14 }}>
                    <View
                      style={{
                        flex: 1,
                        backgroundColor: theme.card,
                        borderColor: theme.border,
                        borderWidth: 1,
                        borderRadius: 20,
                        padding: 16,
                        gap: 10,
                      }}
                    >
                      <Text style={{ color: theme.text, fontSize: 14, fontWeight: "900" }}>
                        ⚡ Sistem Sağlığı & Servisler
                      </Text>
                      <View className="flex-row flex-wrap gap-2">
                        {[
                          { label: `DB ${stats.systemHealth.dbLatencyMs}ms`, ok: stats.systemHealth.dbLatencyMs < 400 },
                          { label: `RAM ${stats.systemHealth.memoryMb} MB`, ok: true },
                          { label: "Google OAuth", ok: stats.systemHealth.googleOauthReady },
                          { label: "Cloudinary CDN", ok: stats.systemHealth.cloudinaryReady },
                          { label: "Ably Realtime", ok: stats.systemHealth.ablyReady },
                        ].map((s) => (
                          <View
                            key={s.label}
                            style={{
                              flexDirection: "row",
                              alignItems: "center",
                              gap: 6,
                              paddingHorizontal: 10,
                              paddingVertical: 6,
                              borderRadius: 99,
                              backgroundColor: s.ok ? "rgba(16,185,129,0.14)" : "rgba(244,63,94,0.14)",
                              borderWidth: 1,
                              borderColor: s.ok ? "rgba(16,185,129,0.35)" : "rgba(244,63,94,0.35)",
                            }}
                          >
                            <View
                              style={{
                                width: 7,
                                height: 7,
                                borderRadius: 4,
                                backgroundColor: s.ok ? "#34d399" : "#fb7185",
                              }}
                            />
                            <Text style={{ color: theme.text, fontSize: 11, fontWeight: "700" }}>
                              {s.label}
                            </Text>
                          </View>
                        ))}
                      </View>
                      <Text style={{ color: theme.sub, fontSize: 11 }}>
                        💬 Mesajlar: {stats.overview.totalMessages ?? 0} toplam ({stats.overview.messages24h ?? 0} son 24s) · Harita Emoji Sohbet: {stats.overview.totalVibeMessages ?? 0}
                      </Text>
                    </View>

                    {stats.genderSplit ? (
                      <View
                        style={{
                          flex: 1,
                          backgroundColor: theme.card,
                          borderColor: theme.border,
                          borderWidth: 1,
                          borderRadius: 20,
                          padding: 16,
                          gap: 10,
                        }}
                      >
                        <Text style={{ color: theme.text, fontSize: 14, fontWeight: "900" }}>
                          👥 Cinsiyet Dağılımı
                        </Text>
                        <View className="flex-row gap-2">
                          <View className="flex-1 rounded-xl p-2.5" style={{ backgroundColor: "rgba(236,72,153,0.14)" }}>
                            <Text style={{ color: "#f472b6", fontSize: 11, fontWeight: "800" }}>Kadın</Text>
                            <Text style={{ color: theme.text, fontSize: 18, fontWeight: "900" }}>
                              {stats.genderSplit.female}
                            </Text>
                          </View>
                          <View className="flex-1 rounded-xl p-2.5" style={{ backgroundColor: "rgba(56,189,248,0.14)" }}>
                            <Text style={{ color: "#38bdf8", fontSize: 11, fontWeight: "800" }}>Erkek</Text>
                            <Text style={{ color: theme.text, fontSize: 18, fontWeight: "900" }}>
                              {stats.genderSplit.male}
                            </Text>
                          </View>
                          <View className="flex-1 rounded-xl p-2.5" style={{ backgroundColor: "rgba(167,139,250,0.14)" }}>
                            <Text style={{ color: "#c4b5fd", fontSize: 11, fontWeight: "800" }}>Diğer</Text>
                            <Text style={{ color: theme.text, fontSize: 18, fontWeight: "900" }}>
                              {stats.genderSplit.other}
                            </Text>
                          </View>
                        </View>
                      </View>
                    ) : null}
                  </View>
                ) : null}

                {/* TOPLU DUYURU GÖNDERME */}
                <View
                  style={{
                    backgroundColor: theme.card,
                    borderColor: theme.border,
                    borderWidth: 1,
                    borderRadius: 20,
                    padding: 16,
                    gap: 10,
                  }}
                >
                  <Text style={{ color: theme.text, fontSize: 14, fontWeight: "900" }}>
                    📢 Tüm Kullanıcılara Duyuru Gönder
                  </Text>
                  <View style={{ flexDirection: isMobileStack ? "column" : "row", gap: 10 }}>
                    <TextInput
                      value={broadcastText}
                      onChangeText={setBroadcastText}
                      placeholder="Örn: Haritada yeni emoji sohbeti aktif! 🎉"
                      placeholderTextColor={theme.muted}
                      maxLength={240}
                      style={{
                        flex: 1,
                        height: 44,
                        borderRadius: 12,
                        borderWidth: 1,
                        borderColor: theme.border,
                        backgroundColor: theme.input,
                        paddingHorizontal: 14,
                        color: theme.text,
                        fontSize: 13,
                      }}
                    />
                    <Pressable
                      onPress={() => void handleBroadcast()}
                      disabled={sendingBroadcast || broadcastText.trim().length < 3}
                      style={{
                        height: 44,
                        paddingHorizontal: 18,
                        borderRadius: 12,
                        backgroundColor:
                          broadcastText.trim().length >= 3 ? "#FF007F" : theme.border,
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      {sendingBroadcast ? (
                        <ActivityIndicator size="small" color="#ffffff" />
                      ) : (
                        <Text style={{ color: "#ffffff", fontSize: 12, fontWeight: "900" }}>
                          Yayınla
                        </Text>
                      )}
                    </Pressable>
                  </View>
                </View>

                {/* İLÇE YOĞUNLUK */}
                <View
                  style={{
                    backgroundColor: theme.card,
                    borderColor: theme.border,
                    borderWidth: 1,
                    borderRadius: 20,
                    padding: 16,
                  }}
                >
                  <View className="flex-row items-center gap-2 mb-3.5">
                    <MapPin size={17} color="#FF007F" />
                    <Text
                      style={{ color: theme.text, fontSize: 14, fontWeight: "900", flexShrink: 1 }}
                      numberOfLines={2}
                    >
                      {t("admin.districtChart")}
                    </Text>
                  </View>

                  <View className="gap-2.5">
                    {(stats?.districts || []).map((d) => {
                      const pct = Math.max(8, Math.round((d.count / maxDistrictCount) * 100));
                      return (
                        <View key={d.district} className="gap-1">
                          <View className="flex-row justify-between gap-2">
                            <Text style={{ color: theme.text, fontSize: 12, fontWeight: "700" }} numberOfLines={1}>
                              {d.district}
                            </Text>
                            <Text style={{ color: theme.sub, fontSize: 12, fontWeight: "700" }}>
                              {d.count}
                            </Text>
                          </View>
                          <View
                            style={{
                              height: 9,
                              borderRadius: 99,
                              backgroundColor: theme.input,
                              overflow: "hidden",
                            }}
                          >
                            <View
                              style={{
                                width: `${pct}%`,
                                height: "100%",
                                borderRadius: 99,
                                backgroundColor: "#FF007F",
                              }}
                            />
                          </View>
                        </View>
                      );
                    })}
                  </View>
                </View>

                {/* 7 GÜNLÜK GRAFİKLER */}
                <View style={{ flexDirection: isDesktop ? "row" : "column", gap: 14 }}>
                  <View
                    style={{
                      flex: 1,
                      backgroundColor: theme.card,
                      borderColor: theme.border,
                      borderWidth: 1,
                      borderRadius: 20,
                      padding: 16,
                    }}
                  >
                    <Text style={{ color: theme.text, fontSize: 14, fontWeight: "900", marginBottom: 14 }}>
                      {t("admin.dailyUsersChart")}
                    </Text>
                    <View className="flex-row items-end justify-between" style={{ height: 112 }}>
                      {(stats?.dailyUsers || []).map((pt) => {
                        const h = Math.max(8, Math.round((pt.count / maxDailyUsers) * 78));
                        return (
                          <View key={pt.day} className="items-center gap-1 flex-1">
                            <Text style={{ color: theme.sub, fontSize: 10, fontWeight: "700" }}>
                              {pt.count}
                            </Text>
                            <View
                              style={{
                                width: isCompactPhone ? 16 : 22,
                                height: h,
                                borderRadius: 7,
                                backgroundColor: "#8b5cf6",
                              }}
                            />
                            <Text style={{ color: theme.muted, fontSize: 9 }}>{pt.day}</Text>
                          </View>
                        );
                      })}
                    </View>
                  </View>

                  <View
                    style={{
                      flex: 1,
                      backgroundColor: theme.card,
                      borderColor: theme.border,
                      borderWidth: 1,
                      borderRadius: 20,
                      padding: 16,
                    }}
                  >
                    <Text style={{ color: theme.text, fontSize: 14, fontWeight: "900", marginBottom: 14 }}>
                      {t("admin.dailyVibesChart")}
                    </Text>
                    <View className="flex-row items-end justify-between" style={{ height: 112 }}>
                      {(stats?.dailyVibes || []).map((pt) => {
                        const h = Math.max(8, Math.round((pt.count / maxDailyVibes) * 78));
                        return (
                          <View key={pt.day} className="items-center gap-1 flex-1">
                            <Text style={{ color: theme.sub, fontSize: 10, fontWeight: "700" }}>
                              {pt.count}
                            </Text>
                            <View
                              style={{
                                width: isCompactPhone ? 16 : 22,
                                height: h,
                                borderRadius: 7,
                                backgroundColor: "#10b981",
                              }}
                            />
                            <Text style={{ color: theme.muted, fontSize: 9 }}>{pt.day}</Text>
                          </View>
                        );
                      })}
                    </View>
                  </View>
                </View>

                {/* DUMMY CONTROL */}
                <View
                  style={{
                    backgroundColor: theme.card,
                    borderColor: theme.border,
                    borderWidth: 1,
                    borderRadius: 20,
                    padding: 16,
                  }}
                >
                  <View className="flex-row items-center gap-2 mb-1.5">
                    <Database size={17} color="#a78bfa" />
                    <Text style={{ color: theme.text, fontSize: 14, fontWeight: "900" }}>
                      {t("admin.dummyControl")}
                    </Text>
                  </View>
                  <Text style={{ color: theme.sub, fontSize: 12, marginBottom: 12 }}>
                    {t("admin.dummyControlSub")}
                  </Text>
                  <View className="flex-row flex-wrap gap-2.5">
                    <Pressable
                      onPress={handleSeedDummy}
                      disabled={busy}
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 7,
                        backgroundColor: "#7c3aed",
                        paddingHorizontal: 14,
                        paddingVertical: 10,
                        borderRadius: 12,
                      }}
                    >
                      {busy ? (
                        <ActivityIndicator size="small" color="#fff" />
                      ) : (
                        <RefreshCw size={14} color="#fff" />
                      )}
                      <Text style={{ color: "#fff", fontSize: 12, fontWeight: "800" }}>
                        {t("admin.refreshDummy")}
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={handleClearDummy}
                      disabled={busy}
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 7,
                        backgroundColor: "rgba(244, 63, 94, 0.14)",
                        borderWidth: 1,
                        borderColor: "rgba(244, 63, 94, 0.4)",
                        paddingHorizontal: 14,
                        paddingVertical: 10,
                        borderRadius: 12,
                      }}
                    >
                      <Trash2 size={14} color="#fb7185" />
                      <Text style={{ color: "#fb7185", fontSize: 12, fontWeight: "800" }}>
                        {t("admin.clearDummy")}
                      </Text>
                    </Pressable>
                  </View>
                </View>
              </>
            ) : null}

            {/* USERS */}
            {tab === "users" ? (
              <>
                <View
                  style={{
                    backgroundColor: theme.card,
                    borderColor: theme.border,
                    borderWidth: 1,
                    borderRadius: 18,
                    padding: 14,
                    gap: 10,
                  }}
                >
                  <View
                    style={{
                      flexDirection: isMobileStack ? "column" : "row",
                      gap: 8,
                    }}
                  >
                    <View
                      style={{
                        flex: 1,
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 8,
                        height: 42,
                        borderRadius: 12,
                        borderWidth: 1,
                        borderColor: theme.border,
                        backgroundColor: theme.input,
                        paddingHorizontal: 12,
                      }}
                    >
                      <Search size={15} color={theme.muted} />
                      <TextInput
                        value={userSearch}
                        onChangeText={setUserSearch}
                        placeholder={t("admin.searchUsers")}
                        placeholderTextColor={theme.muted}
                        style={{ flex: 1, color: theme.text, fontSize: 13 }}
                      />
                    </View>
                    <View className="flex-row gap-2">
                      <Pressable
                        onPress={handleSeedDummy}
                        disabled={busy}
                        style={{
                          flex: isMobileStack ? 1 : undefined,
                          alignItems: "center",
                          justifyContent: "center",
                          backgroundColor: "#7c3aed",
                          paddingHorizontal: 12,
                          height: 42,
                          borderRadius: 12,
                        }}
                      >
                        <Text style={{ color: "#fff", fontSize: 12, fontWeight: "800" }} numberOfLines={1}>
                          + {t("admin.refreshDummy")}
                        </Text>
                      </Pressable>
                      <Pressable
                        onPress={handleClearDummy}
                        disabled={busy}
                        style={{
                          flex: isMobileStack ? 1 : undefined,
                          alignItems: "center",
                          justifyContent: "center",
                          backgroundColor: "rgba(244, 63, 94, 0.14)",
                          paddingHorizontal: 12,
                          height: 42,
                          borderRadius: 12,
                        }}
                      >
                        <Text style={{ color: "#fb7185", fontSize: 12, fontWeight: "800" }} numberOfLines={1}>
                          {t("admin.clearDummy")}
                        </Text>
                      </Pressable>
                    </View>
                  </View>

                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={{ gap: 6, paddingVertical: 2 }}
                  >
                    {[
                      { k: "all", l: `${t("common.all")} (${usersTotal})` },
                      { k: "verified", l: t("admin.filterVerified") },
                      { k: "banned", l: t("admin.filterBanned") },
                      { k: "new", l: t("admin.filterNew") },
                      { k: "real", l: t("admin.filterReal") },
                      { k: "dummy", l: t("admin.filterDummy") },
                      { k: "admin", l: "Admin" },
                    ].map((f) => {
                      const active = userFilter === f.k;
                      return (
                        <Pressable
                          key={f.k}
                          onPress={() => setUserFilter(f.k)}
                          style={{
                            paddingHorizontal: 11,
                            paddingVertical: 6,
                            borderRadius: 99,
                            backgroundColor: active ? "#FF007F" : theme.input,
                            borderWidth: 1,
                            borderColor: active ? "#FF007F" : theme.border,
                          }}
                        >
                          <Text
                            style={{
                              color: active ? "#fff" : theme.sub,
                              fontSize: 11,
                              fontWeight: "800",
                            }}
                          >
                            {f.l}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </ScrollView>
                </View>

                <View className="gap-2.5">
                  {usersList.map((u) => {
                    const av = optimizeImageUrl(u.avatar_url, "avatar");
                    return (
                      <View
                        key={u.id}
                        style={{
                          backgroundColor: theme.card,
                          borderColor: u.is_banned ? "rgba(244, 63, 94, 0.5)" : theme.border,
                          borderWidth: 1,
                          borderRadius: 16,
                          padding: 12,
                          flexDirection: isDesktop ? "row" : "column",
                          alignItems: isDesktop ? "center" : "stretch",
                          justifyContent: "space-between",
                          gap: 10,
                        }}
                      >
                        <View className="flex-row items-center gap-3 flex-1 min-w-0">
                          {av ? (
                            <Image
                              source={{ uri: av }}
                              style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: theme.input }}
                            />
                          ) : (
                            <View
                              style={{
                                width: 42,
                                height: 42,
                                borderRadius: 21,
                                backgroundColor: theme.input,
                                alignItems: "center",
                                justifyContent: "center",
                              }}
                            >
                              <Text style={{ color: theme.text, fontWeight: "800" }}>
                                {(u.name || "?").slice(0, 1)}
                              </Text>
                            </View>
                          )}

                          <View style={{ flex: 1, minWidth: 0 }}>
                            <View className="flex-row items-center gap-1.5 flex-wrap">
                              <Text style={{ color: theme.text, fontWeight: "800", fontSize: 14 }} numberOfLines={1}>
                                {u.name || "(No name)"}
                              </Text>
                              {u.is_verified ? <BadgeCheck size={14} color="#38bdf8" /> : null}
                              {u.role === "admin" ? (
                                <View style={{ backgroundColor: "#7c3aed", borderRadius: 6, paddingHorizontal: 5, paddingVertical: 1 }}>
                                  <Text style={{ color: "#fff", fontSize: 9, fontWeight: "800" }}>ADMIN</Text>
                                </View>
                              ) : null}
                              {u.is_dummy ? (
                                <View style={{ backgroundColor: "rgba(161,161,170,0.2)", borderRadius: 6, paddingHorizontal: 5, paddingVertical: 1 }}>
                                  <Text style={{ color: theme.sub, fontSize: 9, fontWeight: "700" }}>DUMMY</Text>
                                </View>
                              ) : null}
                              {u.is_banned ? (
                                <View style={{ backgroundColor: "rgba(244,63,94,0.2)", borderRadius: 6, paddingHorizontal: 5, paddingVertical: 1 }}>
                                  <Text style={{ color: "#fb7185", fontSize: 9, fontWeight: "800" }}>BAN</Text>
                                </View>
                              ) : null}
                            </View>
                            <Text style={{ color: theme.muted, fontSize: 11, marginTop: 2 }} numberOfLines={1}>
                              {u.city || "-"} · {u.email || "-"} · {u.vibe_count} vibe
                            </Text>
                          </View>
                        </View>

                        <View className="flex-row items-center gap-1.5 flex-wrap">
                          <Pressable
                            onPress={() => openEditModal(u)}
                            style={{
                              flexDirection: "row",
                              alignItems: "center",
                              gap: 4,
                              paddingHorizontal: 9,
                              paddingVertical: 7,
                              borderRadius: 10,
                              backgroundColor: theme.input,
                              borderWidth: 1,
                              borderColor: theme.border,
                            }}
                          >
                            <Pencil size={12} color={theme.text} />
                            <Text style={{ color: theme.text, fontSize: 11, fontWeight: "700" }}>
                              {t("common.edit")}
                            </Text>
                          </Pressable>

                          <Pressable
                            onPress={() => void quickToggleUserFlag(u, "is_verified")}
                            style={{
                              flexDirection: "row",
                              alignItems: "center",
                              gap: 4,
                              paddingHorizontal: 9,
                              paddingVertical: 7,
                              borderRadius: 10,
                              backgroundColor: u.is_verified ? "rgba(56,189,248,0.18)" : theme.input,
                              borderWidth: 1,
                              borderColor: u.is_verified ? "#38bdf8" : theme.border,
                            }}
                          >
                            <BadgeCheck size={12} color={u.is_verified ? "#38bdf8" : theme.sub} />
                            <Text style={{ color: u.is_verified ? "#38bdf8" : theme.sub, fontSize: 11, fontWeight: "700" }}>
                              {u.is_verified ? t("admin.verified") : t("admin.verify")}
                            </Text>
                          </Pressable>

                          <Pressable
                            onPress={() => void quickToggleUserFlag(u, "is_banned")}
                            style={{
                              flexDirection: "row",
                              alignItems: "center",
                              gap: 4,
                              paddingHorizontal: 9,
                              paddingVertical: 7,
                              borderRadius: 10,
                              backgroundColor: u.is_banned ? "rgba(16,185,129,0.18)" : "rgba(245,158,11,0.16)",
                            }}
                          >
                            <Ban size={12} color={u.is_banned ? "#34d399" : "#fbbf24"} />
                            <Text style={{ color: u.is_banned ? "#34d399" : "#fbbf24", fontSize: 11, fontWeight: "700" }}>
                              {u.is_banned ? t("admin.unban") : t("admin.ban")}
                            </Text>
                          </Pressable>

                          <Pressable
                            onPress={() => setConfirmDeleteUser(u)}
                            style={{
                              paddingHorizontal: 8,
                              paddingVertical: 7,
                              borderRadius: 10,
                              backgroundColor: "rgba(244,63,94,0.15)",
                            }}
                          >
                            <Trash2 size={13} color="#fb7185" />
                          </Pressable>
                        </View>
                      </View>
                    );
                  })}
                </View>
              </>
            ) : null}

            {/* VIBES */}
            {tab === "vibes" ? (
              <>
                <View
                  style={{
                    backgroundColor: theme.card,
                    borderColor: theme.border,
                    borderWidth: 1,
                    borderRadius: 18,
                    padding: 14,
                    gap: 10,
                  }}
                >
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 8,
                      height: 42,
                      borderRadius: 12,
                      borderWidth: 1,
                      borderColor: theme.border,
                      backgroundColor: theme.input,
                      paddingHorizontal: 12,
                    }}
                  >
                    <Search size={15} color={theme.muted} />
                    <TextInput
                      value={vibeSearch}
                      onChangeText={setVibeSearch}
                      placeholder={t("admin.searchVibes")}
                      placeholderTextColor={theme.muted}
                      style={{ flex: 1, color: theme.text, fontSize: 13 }}
                    />
                  </View>
                  <View className="flex-row gap-2 flex-wrap">
                    {[
                      { k: "all", l: `${t("common.all")} (${vibesList.length})` },
                      { k: "active", l: t("common.active") },
                      { k: "expired", l: t("admin.expired") },
                    ].map((s) => {
                      const active = vibeStatusFilter === s.k;
                      return (
                        <Pressable
                          key={s.k}
                          onPress={() => setVibeStatusFilter(s.k)}
                          style={{
                            paddingHorizontal: 12,
                            paddingVertical: 6,
                            borderRadius: 99,
                            backgroundColor: active ? "#10b981" : theme.input,
                            borderWidth: 1,
                            borderColor: active ? "#10b981" : theme.border,
                          }}
                        >
                          <Text style={{ color: active ? "#fff" : theme.sub, fontSize: 11, fontWeight: "800" }}>
                            {s.l}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>

                <View className="gap-2.5">
                  {vibesList.map((v) => {
                    const isExpired =
                      !v.is_active ||
                      (v.expires_at != null && new Date(v.expires_at).getTime() <= Date.now());
                    return (
                      <View
                        key={v.id}
                        style={{
                          backgroundColor: theme.card,
                          borderColor: theme.border,
                          borderWidth: 1,
                          borderRadius: 16,
                          padding: 14,
                          flexDirection: isMobileStack ? "column" : "row",
                          alignItems: isMobileStack ? "stretch" : "center",
                          justifyContent: "space-between",
                          gap: 10,
                        }}
                      >
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <View className="flex-row items-center gap-2 mb-1 flex-wrap">
                            <Text style={{ color: theme.text, fontWeight: "800", fontSize: 13 }}>
                              {v.author_name}
                            </Text>
                            <View
                              style={{
                                paddingHorizontal: 6,
                                paddingVertical: 2,
                                borderRadius: 99,
                                backgroundColor: isExpired
                                  ? "rgba(161,161,170,0.2)"
                                  : "rgba(16,185,129,0.2)",
                              }}
                            >
                              <Text
                                style={{
                                  color: isExpired ? theme.sub : "#34d399",
                                  fontSize: 9,
                                  fontWeight: "800",
                                }}
                              >
                                {isExpired ? t("admin.expired") : t("common.active")}
                              </Text>
                            </View>
                            <Text style={{ color: theme.muted, fontSize: 11 }}>
                              {formatRelativeTime(v.created_at, lang)}
                            </Text>
                          </View>
                          <Text style={{ color: theme.text, fontSize: 14, fontWeight: "700" }}>
                            {v.title}
                          </Text>
                          {v.location_tag ? (
                            <Text style={{ color: theme.sub, fontSize: 11, marginTop: 3 }} numberOfLines={1}>
                              📍 {v.location_tag}
                            </Text>
                          ) : null}
                        </View>

                        <Pressable
                          onPress={() => void handleDeleteVibe(v.id)}
                          style={{
                            flexDirection: "row",
                            alignItems: "center",
                            justifyContent: "center",
                            gap: 5,
                            backgroundColor: "rgba(244,63,94,0.15)",
                            paddingHorizontal: 12,
                            paddingVertical: 8,
                            borderRadius: 10,
                            alignSelf: isMobileStack ? "flex-end" : "center",
                          }}
                        >
                          <Trash2 size={13} color="#fb7185" />
                          <Text style={{ color: "#fb7185", fontSize: 11, fontWeight: "800" }}>
                            {t("admin.remove")}
                          </Text>
                        </Pressable>
                      </View>
                    );
                  })}
                </View>
              </>
            ) : null}

            {/* REPORTS */}
            {tab === "reports" ? (
              <>
                <View className="flex-row gap-2 flex-wrap">
                  {[
                    { k: "all", l: t("common.all") },
                    { k: "pending", l: t("admin.pending") },
                    { k: "resolved", l: t("admin.resolved") },
                    { k: "dismissed", l: t("admin.dismissed") },
                  ].map((s) => {
                    const active = reportFilter === s.k;
                    return (
                      <Pressable
                        key={s.k}
                        onPress={() => setReportFilter(s.k)}
                        style={{
                          paddingHorizontal: 12,
                          paddingVertical: 7,
                          borderRadius: 99,
                          backgroundColor: active ? "#FF007F" : theme.card,
                          borderWidth: 1,
                          borderColor: active ? "#FF007F" : theme.border,
                        }}
                      >
                        <Text style={{ color: active ? "#fff" : theme.sub, fontSize: 12, fontWeight: "800" }}>
                          {s.l}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                {reportsList.length === 0 ? (
                  <View
                    style={{
                      backgroundColor: theme.card,
                      borderColor: theme.border,
                      borderWidth: 1,
                      borderRadius: 18,
                      padding: 36,
                      alignItems: "center",
                    }}
                  >
                    <CheckCircle2 size={30} color="#34d399" />
                    <Text style={{ color: theme.text, fontWeight: "800", fontSize: 14, marginTop: 10, textAlign: "center" }}>
                      {t("admin.noReports")}
                    </Text>
                  </View>
                ) : (
                  <View className="gap-3">
                    {reportsList.map((r) => (
                      <View
                        key={r.id}
                        style={{
                          backgroundColor: theme.card,
                          borderColor: r.status === "pending" ? "rgba(244,63,94,0.45)" : theme.border,
                          borderWidth: 1,
                          borderRadius: 16,
                          padding: 14,
                          gap: 8,
                        }}
                      >
                        <View className="flex-row items-center justify-between flex-wrap gap-2">
                          <Text style={{ color: theme.text, fontWeight: "800", fontSize: 14 }}>
                            {r.target_name || "-"}
                          </Text>
                          <Text style={{ color: "#fb7185", fontSize: 10, fontWeight: "900" }}>
                            {r.status.toUpperCase()}
                          </Text>
                        </View>
                        <Text style={{ color: theme.text, fontSize: 13 }}>{r.reason}</Text>
                        <Text style={{ color: theme.muted, fontSize: 11 }}>
                          {r.reporter_name || "-"} · {formatRelativeTime(r.created_at, lang)}
                        </Text>

                        {r.status === "pending" ? (
                          <View className="flex-row flex-wrap gap-2 pt-1">
                            <Pressable
                              onPress={() =>
                                void handleReportAction(r, {
                                  status: "resolved",
                                  ban_target: true,
                                  delete_vibe: Boolean(r.vibe_post_id),
                                })
                              }
                              style={{
                                flexDirection: "row",
                                alignItems: "center",
                                gap: 5,
                                backgroundColor: "#e11d48",
                                paddingHorizontal: 11,
                                paddingVertical: 8,
                                borderRadius: 10,
                              }}
                            >
                              <Ban size={12} color="#fff" />
                              <Text style={{ color: "#fff", fontSize: 11, fontWeight: "800" }}>
                                {t("admin.banAndResolve")}
                              </Text>
                            </Pressable>
                            <Pressable
                              onPress={() => void handleReportAction(r, { status: "resolved" })}
                              style={{
                                flexDirection: "row",
                                alignItems: "center",
                                gap: 5,
                                backgroundColor: "#10b981",
                                paddingHorizontal: 11,
                                paddingVertical: 8,
                                borderRadius: 10,
                              }}
                            >
                              <CheckCircle2 size={12} color="#fff" />
                              <Text style={{ color: "#fff", fontSize: 11, fontWeight: "800" }}>
                                {t("admin.markResolved")}
                              </Text>
                            </Pressable>
                            <Pressable
                              onPress={() => void handleReportAction(r, { status: "dismissed" })}
                              style={{
                                flexDirection: "row",
                                alignItems: "center",
                                gap: 5,
                                backgroundColor: theme.input,
                                borderWidth: 1,
                                borderColor: theme.border,
                                paddingHorizontal: 11,
                                paddingVertical: 8,
                                borderRadius: 10,
                              }}
                            >
                              <XCircle size={12} color={theme.sub} />
                              <Text style={{ color: theme.sub, fontSize: 11, fontWeight: "800" }}>
                                {t("admin.dismiss")}
                              </Text>
                            </Pressable>
                          </View>
                        ) : null}
                      </View>
                    ))}
                  </View>
                )}
              </>
            ) : null}

            {/* SETTINGS */}
            {tab === "settings" ? (
              <View
                style={{
                  backgroundColor: theme.card,
                  borderColor: theme.border,
                  borderWidth: 1,
                  borderRadius: 20,
                  padding: 18,
                  gap: 16,
                  maxWidth: 640,
                }}
              >
                <Text style={{ color: theme.text, fontSize: 16, fontWeight: "900" }}>
                  {t("admin.settingsTitle")}
                </Text>

                <View>
                  <Text style={{ color: theme.sub, fontSize: 12, fontWeight: "700", marginBottom: 6 }}>
                    {t("admin.mapZoomLabel")}
                  </Text>
                  <TextInput
                    value={String(settingsForm.default_map_zoom)}
                    onChangeText={(val) =>
                      setSettingsForm((s) => ({ ...s, default_map_zoom: Number(val) || 11 }))
                    }
                    keyboardType="numeric"
                    style={{
                      height: 44,
                      borderRadius: 12,
                      borderWidth: 1,
                      borderColor: theme.border,
                      backgroundColor: theme.input,
                      color: theme.text,
                      paddingHorizontal: 14,
                    }}
                  />
                </View>

                <View>
                  <Text style={{ color: theme.sub, fontSize: 12, fontWeight: "700", marginBottom: 6 }}>
                    {t("admin.maxDistLabel")}
                  </Text>
                  <TextInput
                    value={String(settingsForm.max_discovery_distance_km)}
                    onChangeText={(val) =>
                      setSettingsForm((s) => ({
                        ...s,
                        max_discovery_distance_km: Number(val) || 50,
                      }))
                    }
                    keyboardType="numeric"
                    style={{
                      height: 44,
                      borderRadius: 12,
                      borderWidth: 1,
                      borderColor: theme.border,
                      backgroundColor: theme.input,
                      color: theme.text,
                      paddingHorizontal: 14,
                    }}
                  />
                </View>

                <View>
                  <Text style={{ color: theme.sub, fontSize: 12, fontWeight: "700", marginBottom: 6 }}>
                    {t("admin.vibeTtlLabel")}
                  </Text>
                  <TextInput
                    value={String(settingsForm.vibe_ttl_hours)}
                    onChangeText={(val) =>
                      setSettingsForm((s) => ({ ...s, vibe_ttl_hours: Number(val) || 24 }))
                    }
                    keyboardType="numeric"
                    style={{
                      height: 44,
                      borderRadius: 12,
                      borderWidth: 1,
                      borderColor: theme.border,
                      backgroundColor: theme.input,
                      color: theme.text,
                      paddingHorizontal: 14,
                    }}
                  />
                </View>

                <View className="flex-row items-center justify-between py-1">
                  <Text style={{ color: theme.text, fontSize: 13, fontWeight: "700", flex: 1, paddingRight: 12 }}>
                    {t("admin.allowSignups")}
                  </Text>
                  <Switch
                    value={settingsForm.allow_new_signups}
                    onValueChange={(v) => setSettingsForm((s) => ({ ...s, allow_new_signups: v }))}
                    trackColor={{ false: "#3f3f46", true: "#10b981" }}
                  />
                </View>

                <View className="flex-row items-center justify-between py-1">
                  <Text style={{ color: theme.text, fontSize: 13, fontWeight: "700", flex: 1, paddingRight: 12 }}>
                    {t("admin.maintenanceMode")}
                  </Text>
                  <Switch
                    value={settingsForm.maintenance_mode}
                    onValueChange={(v) => setSettingsForm((s) => ({ ...s, maintenance_mode: v }))}
                    trackColor={{ false: "#3f3f46", true: "#f43f5e" }}
                  />
                </View>

                <Pressable
                  onPress={handleSaveSettings}
                  disabled={savingSettings}
                  style={{
                    height: 46,
                    borderRadius: 14,
                    backgroundColor: "#FF007F",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  {savingSettings ? (
                    <ActivityIndicator color="#fff" />
                  ) : (
                    <Text style={{ color: "#fff", fontSize: 13, fontWeight: "900" }}>
                      {t("admin.saveSettings")}
                    </Text>
                  )}
                </Pressable>
              </View>
            ) : null}

            {/* DATA & FEATURES ANALYTICS TAB */}
            {tab === "data" ? (
              <View style={{ gap: 16 }}>
                {/* 1. Özgün Özellik Telemetri KPI Kartları */}
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
                  {[
                    {
                      label: lang === "tr" ? "Kesişen Yollar" : "Crossed Paths",
                      value: stats?.featureStats?.totalCrossings ?? 0,
                      sub: `${stats?.featureStats?.crossingPairs ?? 0} ${lang === "tr" ? "benzersiz çift" : "pairs"}`,
                      color: "#22d3ee",
                      icon: Compass,
                    },
                    {
                      label: "Spotify & Müzik",
                      value: stats?.featureStats?.spotifyUsers ?? 0,
                      sub: lang === "tr" ? "bağlı müzik profili" : "music profiles",
                      color: "#1DB954",
                      icon: Music,
                    },
                    {
                      label: lang === "tr" ? "Günlük Kazı Kazan" : "Daily Scratch",
                      value: stats?.featureStats?.totalScratches ?? 0,
                      sub: `%${stats?.featureStats?.scratchConversionPercent ?? 0} ${lang === "tr" ? "sohbet dönüşümü" : "chat conv."}`,
                      color: "#f472b6",
                      icon: Ticket,
                    },
                    {
                      label: lang === "tr" ? "Kör Vibe Yanıtları" : "Blind Vibe",
                      value: stats?.featureStats?.blindAnswersCount ?? 0,
                      sub: lang === "tr" ? "kişilik cevabı" : "personality answers",
                      color: "#a78bfa",
                      icon: EyeOff,
                    },
                    {
                      label: lang === "tr" ? "Şu An Müsait" : "Free Now",
                      value: stats?.featureStats?.freeNowActiveCount ?? 0,
                      sub: lang === "tr" ? "2 saatlik canlı buluşma" : "live now",
                      color: "#34d399",
                      icon: Zap,
                    },
                    {
                      label: lang === "tr" ? "Ort. Mesaj / Eşleşme" : "Avg Msgs / Match",
                      value: stats?.featureStats?.avgMessagesPerMatch ?? 0,
                      sub: `${stats?.featureStats?.completedProfilesCount ?? 0} ${lang === "tr" ? "tam profil" : "complete"}`,
                      color: "#fbbf24",
                      icon: TrendingUp,
                    },
                  ].map((kpi) => {
                    const Icon = kpi.icon;
                    return (
                      <View
                        key={kpi.label}
                        style={{
                          flexBasis: kpiBasis,
                          flexGrow: 1,
                          minWidth: isCompactPhone ? "100%" : 148,
                          backgroundColor: theme.card,
                          borderColor: theme.border,
                          borderWidth: 1,
                          borderRadius: 18,
                          padding: 14,
                        }}
                      >
                        <View className="flex-row items-center justify-between mb-2">
                          <Text
                            style={{ color: theme.sub, fontSize: 11, fontWeight: "700", flex: 1 }}
                            numberOfLines={1}
                          >
                            {kpi.label}
                          </Text>
                          <Icon size={16} color={kpi.color} />
                        </View>
                        <Text style={{ color: theme.text, fontSize: 22, fontWeight: "900" }}>
                          {kpi.value}
                        </Text>
                        <Text style={{ color: theme.muted, fontSize: 11, marginTop: 2 }}>
                          {kpi.sub}
                        </Text>
                      </View>
                    );
                  })}
                </View>

                {/* 2. Canlı PostgreSQL (Neon) Tablo Satır Sayıları */}
                <View
                  style={{
                    backgroundColor: theme.card,
                    borderColor: theme.border,
                    borderWidth: 1,
                    borderRadius: 20,
                    padding: 16,
                  }}
                >
                  <View className="flex-row items-center gap-2 mb-3">
                    <Database size={16} color="#a78bfa" />
                    <Text style={{ color: theme.text, fontSize: 15, fontWeight: "900" }}>
                      {lang === "tr" ? "Canlı PostgreSQL (Neon) Tablo Verileri" : "Live PostgreSQL Table Rows"}
                    </Text>
                  </View>
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                    {Object.entries(stats?.tableCounts || {}).map(([tbl, cnt]) => (
                      <View
                        key={tbl}
                        style={{
                          minWidth: 130,
                          flexGrow: 1,
                          backgroundColor: theme.input,
                          borderColor: theme.border,
                          borderWidth: 1,
                          borderRadius: 12,
                          paddingHorizontal: 12,
                          paddingVertical: 10,
                          flexDirection: "row",
                          alignItems: "center",
                          justifyContent: "space-between",
                        }}
                      >
                        <Text style={{ color: theme.sub, fontSize: 11, fontWeight: "700" }}>
                          {tbl}
                        </Text>
                        <Text style={{ color: "#FF007F", fontSize: 14, fontWeight: "900" }}>
                          {cnt}
                        </Text>
                      </View>
                    ))}
                  </View>
                </View>

                {/* 3. En Popüler Müzik Türleri & Kesişme Noktaları */}
                <View style={{ flexDirection: isDesktop ? "row" : "column", gap: 12 }}>
                  <View
                    style={{
                      flex: 1,
                      backgroundColor: theme.card,
                      borderColor: theme.border,
                      borderWidth: 1,
                      borderRadius: 20,
                      padding: 16,
                      gap: 10,
                    }}
                  >
                    <Text style={{ color: theme.text, fontSize: 14, fontWeight: "900" }}>
                      🎵 {lang === "tr" ? "En Popüler Müzik Türleri" : "Top Music Genres"}
                    </Text>
                    {(stats?.topGenres || []).length === 0 ? (
                      <Text style={{ color: theme.muted, fontSize: 12 }}>Henüz veri yok.</Text>
                    ) : (
                      (stats?.topGenres || []).map((g) => {
                        const maxG = Math.max(1, ...(stats?.topGenres || []).map((x) => x.count));
                        return (
                          <View key={g.genre} style={{ gap: 4 }}>
                            <View className="flex-row justify-between">
                              <Text style={{ color: theme.text, fontSize: 12, fontWeight: "700" }}>
                                {g.genre}
                              </Text>
                              <Text style={{ color: "#1DB954", fontSize: 12, fontWeight: "900" }}>
                                {g.count}
                              </Text>
                            </View>
                            <View
                              style={{
                                height: 6,
                                borderRadius: 99,
                                backgroundColor: theme.input,
                                overflow: "hidden",
                              }}
                            >
                              <View
                                style={{
                                  height: "100%",
                                  width: `${Math.max(8, Math.round((g.count / maxG) * 100))}%`,
                                  backgroundColor: "#1DB954",
                                  borderRadius: 99,
                                }}
                              />
                            </View>
                          </View>
                        );
                      })
                    )}
                  </View>

                  <View
                    style={{
                      flex: 1,
                      backgroundColor: theme.card,
                      borderColor: theme.border,
                      borderWidth: 1,
                      borderRadius: 20,
                      padding: 16,
                      gap: 10,
                    }}
                  >
                    <Text style={{ color: theme.text, fontSize: 14, fontWeight: "900" }}>
                      🧭 {lang === "tr" ? "En Çok Kesişilen Noktalar" : "Top Crossing Hotspots"}
                    </Text>
                    {(stats?.topHotspots || []).length === 0 ? (
                      <Text style={{ color: theme.muted, fontSize: 12 }}>
                        Kullanıcılar konum paylaştıkça burada listelenecek.
                      </Text>
                    ) : (
                      (stats?.topHotspots || []).map((h) => {
                        const maxH = Math.max(1, ...(stats?.topHotspots || []).map((x) => x.count));
                        return (
                          <View key={h.spot} style={{ gap: 4 }}>
                            <View className="flex-row justify-between">
                              <Text style={{ color: theme.text, fontSize: 12, fontWeight: "700" }}>
                                {h.spot}
                              </Text>
                              <Text style={{ color: "#22d3ee", fontSize: 12, fontWeight: "900" }}>
                                {h.count}×
                              </Text>
                            </View>
                            <View
                              style={{
                                height: 6,
                                borderRadius: 99,
                                backgroundColor: theme.input,
                                overflow: "hidden",
                              }}
                            >
                              <View
                                style={{
                                  height: "100%",
                                  width: `${Math.max(8, Math.round((h.count / maxH) * 100))}%`,
                                  backgroundColor: "#22d3ee",
                                  borderRadius: 99,
                                }}
                              />
                            </View>
                          </View>
                        );
                      })
                    )}
                  </View>
                </View>

                {/* 4. Son Kesişen Yollar Kayıtları */}
                <View
                  style={{
                    backgroundColor: theme.card,
                    borderColor: theme.border,
                    borderWidth: 1,
                    borderRadius: 20,
                    padding: 16,
                    gap: 10,
                  }}
                >
                  <Text style={{ color: theme.text, fontSize: 14, fontWeight: "900" }}>
                    🧭 {lang === "tr" ? "Son Kesişen Yollar Kayıtları" : "Recent Crossed Paths"}
                  </Text>
                  {(featureData?.recentCrossings || []).length === 0 ? (
                    <Text style={{ color: theme.muted, fontSize: 12 }}>Henüz kesişme kaydı yok.</Text>
                  ) : (
                    (featureData?.recentCrossings || []).slice(0, 12).map((c) => (
                      <View
                        key={c.id}
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          justifyContent: "space-between",
                          paddingVertical: 8,
                          borderBottomWidth: 1,
                          borderBottomColor: theme.border,
                        }}
                      >
                        <View style={{ flex: 1, paddingRight: 8 }}>
                          <Text style={{ color: theme.text, fontSize: 13, fontWeight: "800" }}>
                            {c.user_a_name} ↔ {c.user_b_name}
                          </Text>
                          <Text style={{ color: theme.sub, fontSize: 11, marginTop: 2 }}>
                            📍 {c.last_location_name || "İstanbul"} · {formatRelativeTime(c.last_crossed_at, lang)}
                          </Text>
                        </View>
                        <View
                          style={{
                            paddingHorizontal: 10,
                            paddingVertical: 4,
                            borderRadius: 99,
                            backgroundColor: "rgba(34, 211, 238, 0.16)",
                          }}
                        >
                          <Text style={{ color: "#22d3ee", fontSize: 12, fontWeight: "900" }}>
                            {c.crossing_count}×
                          </Text>
                        </View>
                      </View>
                    ))
                  )}
                </View>

                {/* 5. Son Günlük Kazı Kazan Eşleşmeleri */}
                <View
                  style={{
                    backgroundColor: theme.card,
                    borderColor: theme.border,
                    borderWidth: 1,
                    borderRadius: 20,
                    padding: 16,
                    gap: 10,
                  }}
                >
                  <Text style={{ color: theme.text, fontSize: 14, fontWeight: "900" }}>
                    🎟️ {lang === "tr" ? "Günlük Kazı Kazan Kayıtları" : "Daily Scratch-Off Log"}
                  </Text>
                  {(featureData?.recentScratches || []).length === 0 ? (
                    <Text style={{ color: theme.muted, fontSize: 12 }}>Henüz kazı kazan kaydı yok.</Text>
                  ) : (
                    (featureData?.recentScratches || []).slice(0, 12).map((s) => (
                      <View
                        key={s.id}
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          justifyContent: "space-between",
                          paddingVertical: 8,
                          borderBottomWidth: 1,
                          borderBottomColor: theme.border,
                        }}
                      >
                        <View style={{ flex: 1, paddingRight: 8 }}>
                          <Text style={{ color: theme.text, fontSize: 13, fontWeight: "800" }}>
                            {s.user_name} → {s.target_name}
                          </Text>
                          <Text style={{ color: theme.sub, fontSize: 11, marginTop: 2 }}>
                            {s.scratch_date} · {s.target_city || "İstanbul"}
                          </Text>
                        </View>
                        <View
                          style={{
                            paddingHorizontal: 10,
                            paddingVertical: 4,
                            borderRadius: 99,
                            backgroundColor:
                              s.matched_action === "connected"
                                ? "rgba(16, 185, 129, 0.18)"
                                : s.revealed
                                  ? "rgba(251, 191, 36, 0.16)"
                                  : theme.input,
                          }}
                        >
                          <Text
                            style={{
                              color:
                                s.matched_action === "connected"
                                  ? "#34d399"
                                  : s.revealed
                                    ? "#fbbf24"
                                    : theme.sub,
                              fontSize: 11,
                              fontWeight: "800",
                            }}
                          >
                            {s.matched_action === "connected"
                              ? "Sohbet Başladı"
                              : s.matched_action === "skipped"
                                ? "Pas Geçti"
                                : s.revealed
                                  ? "Kazındı"
                                  : "Bekliyor"}
                          </Text>
                        </View>
                      </View>
                    ))
                  )}
                </View>

                {/* 6. Spotify & Favori Şarkı Profilleri */}
                <View
                  style={{
                    backgroundColor: theme.card,
                    borderColor: theme.border,
                    borderWidth: 1,
                    borderRadius: 20,
                    padding: 16,
                    gap: 10,
                  }}
                >
                  <Text style={{ color: theme.text, fontSize: 14, fontWeight: "900" }}>
                    🎧 {lang === "tr" ? "Spotify & Favori Şarkı Kullanıcıları" : "Spotify & Music Profiles"}
                  </Text>
                  {(featureData?.spotifyUsers || []).slice(0, 12).map((su) => (
                    <View
                      key={su.id}
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        justifyContent: "space-between",
                        paddingVertical: 8,
                        borderBottomWidth: 1,
                        borderBottomColor: theme.border,
                      }}
                    >
                      <View style={{ flex: 1, paddingRight: 8 }}>
                        <Text style={{ color: theme.text, fontSize: 13, fontWeight: "800" }}>
                          {su.name} {su.spotify_username ? `(@${su.spotify_username})` : ""}
                        </Text>
                        <Text style={{ color: theme.sub, fontSize: 11, marginTop: 2 }}>
                          🎵 {su.favorite_song || "-"} {su.favorite_artist ? `· ${su.favorite_artist}` : ""}
                        </Text>
                      </View>
                      <Text style={{ color: "#1DB954", fontSize: 11, fontWeight: "800" }}>
                        {(su.music_genres || []).slice(0, 2).join(", ")}
                      </Text>
                    </View>
                  ))}
                </View>

                {/* 7. Son Kör Vibe Yanıtları */}
                <View
                  style={{
                    backgroundColor: theme.card,
                    borderColor: theme.border,
                    borderWidth: 1,
                    borderRadius: 20,
                    padding: 16,
                    gap: 10,
                  }}
                >
                  <Text style={{ color: theme.text, fontSize: 14, fontWeight: "900" }}>
                    🕶️ {lang === "tr" ? "Son Kör Vibe Yanıtları" : "Recent Blind Vibe Answers"}
                  </Text>
                  {(featureData?.recentBlindAnswers || []).slice(0, 10).map((ba) => (
                    <View
                      key={ba.id}
                      style={{
                        paddingVertical: 8,
                        borderBottomWidth: 1,
                        borderBottomColor: theme.border,
                      }}
                    >
                      <Text style={{ color: theme.text, fontSize: 12, fontWeight: "800" }}>
                        {ba.user_name} · <Text style={{ color: "#a78bfa" }}>{ba.prompt_key}</Text>
                      </Text>
                      <Text style={{ color: theme.sub, fontSize: 12, marginTop: 3, lineHeight: 18 }}>
                        “{ba.answer_text}”
                      </Text>
                    </View>
                  ))}
                </View>
              </View>
            ) : null}

            {/* MESSAGES / CONVERSATIONS MONITOR TAB */}
            {tab === "messages" ? (
              <View style={{ gap: 14 }}>
                <View
                  style={{
                    backgroundColor: theme.card,
                    borderColor: theme.border,
                    borderWidth: 1,
                    borderRadius: 18,
                    padding: 14,
                    gap: 10,
                  }}
                >
                  <Text style={{ color: theme.text, fontSize: 15, fontWeight: "900" }}>
                    💬 {lang === "tr" ? "Kullanıcı Sohbetleri & Mesaj İzleme" : "User Conversations Monitor"}
                  </Text>
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 8,
                      height: 44,
                      borderRadius: 12,
                      backgroundColor: theme.input,
                      borderColor: theme.border,
                      borderWidth: 1,
                      paddingHorizontal: 12,
                    }}
                  >
                    <Search size={16} color={theme.muted} />
                    <TextInput
                      value={threadSearch}
                      onChangeText={setThreadSearch}
                      onSubmitEditing={() => void loadMessages()}
                      placeholder={
                        lang === "tr"
                          ? "Kullanıcı adı, e-posta veya mesaj içeriği ara..."
                          : "Search user, email or message..."
                      }
                      placeholderTextColor={theme.muted}
                      style={{ flex: 1, color: theme.text, fontSize: 13 }}
                    />
                    <Pressable
                      onPress={() => void loadMessages()}
                      style={{
                        height: 30,
                        paddingHorizontal: 12,
                        borderRadius: 8,
                        backgroundColor: "#FF007F",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <Text style={{ color: "#fff", fontSize: 11, fontWeight: "800" }}>
                        {lang === "tr" ? "Ara" : "Search"}
                      </Text>
                    </Pressable>
                  </View>
                </View>

                {loadingThreads ? (
                  <ActivityIndicator color="#FF007F" style={{ marginVertical: 30 }} />
                ) : threadsList.length === 0 ? (
                  <View
                    style={{
                      backgroundColor: theme.card,
                      borderColor: theme.border,
                      borderWidth: 1,
                      borderRadius: 18,
                      padding: 28,
                      alignItems: "center",
                    }}
                  >
                    <MessageSquare size={28} color={theme.muted} />
                    <Text style={{ color: theme.sub, fontSize: 13, fontWeight: "700", marginTop: 8 }}>
                      {lang === "tr" ? "Eşleşen sohbet bulunamadı." : "No conversations found."}
                    </Text>
                  </View>
                ) : (
                  <View style={{ gap: 10 }}>
                    {threadsList.map((th) => (
                      <Pressable
                        key={th.id}
                        onPress={() => void openThreadDetail(th.id)}
                        style={{
                          backgroundColor: theme.card,
                          borderColor: theme.border,
                          borderWidth: 1,
                          borderRadius: 16,
                          padding: 14,
                          gap: 8,
                        }}
                      >
                        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                          <Text
                            style={{ color: theme.text, fontSize: 14, fontWeight: "900", flex: 1 }}
                            numberOfLines={1}
                          >
                            {th.user_a_name} ↔ {th.user_b_name}
                          </Text>
                          <View
                            style={{
                              backgroundColor: "rgba(255, 0, 127, 0.16)",
                              borderRadius: 99,
                              paddingHorizontal: 9,
                              paddingVertical: 3,
                            }}
                          >
                            <Text style={{ color: "#f472b6", fontSize: 11, fontWeight: "800" }}>
                              {th.message_count} {lang === "tr" ? "mesaj" : "msgs"}
                            </Text>
                          </View>
                        </View>
                        <Text style={{ color: theme.sub, fontSize: 12 }} numberOfLines={2}>
                          {th.last_message || (lang === "tr" ? "(Henüz mesaj yok)" : "(No messages yet)")}
                        </Text>
                        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                          <Text style={{ color: theme.muted, fontSize: 10 }}>
                            {th.last_message_at ? formatRelativeTime(th.last_message_at, lang) : ""}
                          </Text>
                          <Text style={{ color: "#a78bfa", fontSize: 11, fontWeight: "800" }}>
                            {lang === "tr" ? "Sohbeti Aç →" : "Open Thread →"}
                          </Text>
                        </View>
                      </Pressable>
                    ))}
                  </View>
                )}
              </View>
            ) : null}
          </ScrollView>
        </View>
      </View>

      {/* THREAD DETAIL MODAL (ADMIN MESAJ İNCELEME) */}
      <Modal
        visible={activeThreadDetail !== null || loadingThreadDetail}
        transparent
        animationType="slide"
        onRequestClose={() => setActiveThreadDetail(null)}
      >
        <View
          style={{
            flex: 1,
            backgroundColor: "rgba(0,0,0,0.75)",
            justifyContent: "center",
            alignItems: "center",
            padding: 14,
          }}
        >
          <View
            style={{
              width: "100%",
              maxWidth: 560,
              maxHeight: "88%",
              backgroundColor: theme.card,
              borderColor: theme.border,
              borderWidth: 1,
              borderRadius: 22,
              overflow: "hidden",
            }}
          >
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                padding: 16,
                borderBottomWidth: 1,
                borderBottomColor: theme.border,
              }}
            >
              <View style={{ flex: 1, paddingRight: 10 }}>
                <Text style={{ color: theme.text, fontSize: 15, fontWeight: "900" }} numberOfLines={1}>
                  {activeThreadDetail
                    ? `${activeThreadDetail.thread.user_a_name} ↔ ${activeThreadDetail.thread.user_b_name}`
                    : lang === "tr"
                      ? "Sohbet Yükleniyor..."
                      : "Loading..."}
                </Text>
                {activeThreadDetail ? (
                  <Text style={{ color: theme.muted, fontSize: 11, marginTop: 2 }}>
                    {activeThreadDetail.messages.length} {lang === "tr" ? "mesaj kayıtlı" : "messages"}
                  </Text>
                ) : null}
              </View>
              <Pressable
                onPress={() => setActiveThreadDetail(null)}
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 10,
                  backgroundColor: theme.input,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <X size={18} color={theme.sub} />
              </Pressable>
            </View>

            {loadingThreadDetail ? (
              <View style={{ padding: 40, alignItems: "center" }}>
                <ActivityIndicator size="large" color="#FF007F" />
              </View>
            ) : (
              <ScrollView contentContainerStyle={{ padding: 14, gap: 10 }}>
                {(activeThreadDetail?.messages || []).length === 0 ? (
                  <Text style={{ color: theme.sub, textAlign: "center", paddingVertical: 24, fontSize: 13 }}>
                    {lang === "tr" ? "Bu sohbette henüz mesaj yok." : "No messages in this thread."}
                  </Text>
                ) : (
                  (activeThreadDetail?.messages || []).map((m) => {
                    const isUserA = m.sender_id === activeThreadDetail?.thread.user_a_id;
                    return (
                      <View
                        key={m.id}
                        style={{
                          backgroundColor: isUserA ? "rgba(139, 92, 246, 0.14)" : theme.input,
                          borderColor: isUserA ? "rgba(139, 92, 246, 0.35)" : theme.border,
                          borderWidth: 1,
                          borderRadius: 14,
                          padding: 12,
                          gap: 4,
                        }}
                      >
                        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                          <Text style={{ color: isUserA ? "#c4b5fd" : "#f472b6", fontSize: 12, fontWeight: "800" }}>
                            {m.sender_name || "Kullanıcı"}
                          </Text>
                          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                            <Text style={{ color: theme.muted, fontSize: 10 }}>
                              {formatRelativeTime(m.created_at, lang)}
                            </Text>
                            <Pressable
                              onPress={() => void deleteAdminMessage(m.id)}
                              hitSlop={8}
                              style={{ padding: 2 }}
                            >
                              <Trash2 size={13} color="#fb7185" />
                            </Pressable>
                          </View>
                        </View>
                        <Text style={{ color: theme.text, fontSize: 13, lineHeight: 19 }}>{m.body}</Text>
                      </View>
                    );
                  })
                )}
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>

      {/* EDIT USER MODAL (Scrollable for small phones) */}
      <Modal
        visible={editingUser !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setEditingUser(null)}
      >
        <View
          style={{
            flex: 1,
            backgroundColor: "rgba(0,0,0,0.72)",
            alignItems: "center",
            justifyContent: "center",
            padding: 16,
          }}
        >
          <View
            style={{
              width: "100%",
              maxWidth: 460,
              maxHeight: "90%",
              backgroundColor: theme.card,
              borderColor: theme.border,
              borderWidth: 1,
              borderRadius: 22,
              padding: 18,
            }}
          >
            <View className="flex-row items-center justify-between mb-3">
              <Text style={{ color: theme.text, fontSize: 16, fontWeight: "900" }}>
                {t("admin.editUserTitle")}
              </Text>
              <Pressable onPress={() => setEditingUser(null)}>
                <X size={20} color={theme.sub} />
              </Pressable>
            </View>

            <ScrollView contentContainerStyle={{ gap: 12 }} showsVerticalScrollIndicator={false}>
              <TextInput
                value={editName}
                onChangeText={setEditName}
                placeholder={t("settings.name")}
                placeholderTextColor={theme.muted}
                style={{
                  height: 44,
                  borderRadius: 12,
                  borderWidth: 1,
                  borderColor: theme.border,
                  backgroundColor: theme.input,
                  color: theme.text,
                  paddingHorizontal: 12,
                }}
              />
              <TextInput
                value={editCity}
                onChangeText={setEditCity}
                placeholder={t("onboarding.city")}
                placeholderTextColor={theme.muted}
                style={{
                  height: 44,
                  borderRadius: 12,
                  borderWidth: 1,
                  borderColor: theme.border,
                  backgroundColor: theme.input,
                  color: theme.text,
                  paddingHorizontal: 12,
                }}
              />
              <TextInput
                value={editBio}
                onChangeText={setEditBio}
                multiline
                placeholder={t("settings.bio")}
                placeholderTextColor={theme.muted}
                style={{
                  minHeight: 72,
                  borderRadius: 12,
                  borderWidth: 1,
                  borderColor: theme.border,
                  backgroundColor: theme.input,
                  color: theme.text,
                  padding: 12,
                  textAlignVertical: "top",
                }}
              />

              <View className="flex-row items-center justify-between">
                <Text style={{ color: theme.text, fontSize: 13, fontWeight: "700" }}>
                  {t("admin.verified")}
                </Text>
                <Switch
                  value={editVerified}
                  onValueChange={setEditVerified}
                  trackColor={{ false: "#3f3f46", true: "#38bdf8" }}
                />
              </View>

              <View className="flex-row items-center justify-between">
                <Text style={{ color: theme.text, fontSize: 13, fontWeight: "700" }}>
                  {t("admin.ban")}
                </Text>
                <Switch
                  value={editBanned}
                  onValueChange={setEditBanned}
                  trackColor={{ false: "#3f3f46", true: "#f43f5e" }}
                />
              </View>

              {editBanned ? (
                <TextInput
                  value={editBanReason}
                  onChangeText={setEditBanReason}
                  placeholder="Ban reason..."
                  placeholderTextColor={theme.muted}
                  style={{
                    height: 42,
                    borderRadius: 12,
                    borderWidth: 1,
                    borderColor: "rgba(244,63,94,0.5)",
                    backgroundColor: theme.input,
                    color: theme.text,
                    paddingHorizontal: 12,
                  }}
                />
              ) : null}

              <Pressable
                onPress={saveEditUser}
                disabled={savingUser}
                style={{
                  height: 46,
                  borderRadius: 14,
                  backgroundColor: "#FF007F",
                  alignItems: "center",
                  justifyContent: "center",
                  marginTop: 6,
                }}
              >
                {savingUser ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={{ color: "#fff", fontWeight: "900", fontSize: 14 }}>
                    {t("common.save")}
                  </Text>
                )}
              </Pressable>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* CONFIRM DELETE MODAL */}
      <Modal
        visible={confirmDeleteUser !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setConfirmDeleteUser(null)}
      >
        <View
          style={{
            flex: 1,
            backgroundColor: "rgba(0,0,0,0.72)",
            alignItems: "center",
            justifyContent: "center",
            padding: 16,
          }}
        >
          <View
            style={{
              width: "100%",
              maxWidth: 380,
              backgroundColor: theme.card,
              borderColor: theme.border,
              borderWidth: 1,
              borderRadius: 22,
              padding: 20,
            }}
          >
            <Text style={{ color: theme.text, fontSize: 16, fontWeight: "900" }}>
              {t("admin.deleteUserTitle")}
            </Text>
            <Text style={{ color: theme.sub, fontSize: 13, marginTop: 8, lineHeight: 20 }}>
              {t("admin.deleteUserConfirm", { name: confirmDeleteUser?.name || "" })}
            </Text>
            <View className="flex-row gap-3 mt-5">
              <Pressable
                onPress={() => setConfirmDeleteUser(null)}
                style={{
                  flex: 1,
                  height: 44,
                  borderRadius: 12,
                  backgroundColor: theme.input,
                  borderWidth: 1,
                  borderColor: theme.border,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Text style={{ color: theme.text, fontWeight: "700", fontSize: 13 }}>
                  {t("common.cancel")}
                </Text>
              </Pressable>
              <Pressable
                onPress={() => confirmDeleteUser && void handleDeleteUser(confirmDeleteUser)}
                style={{
                  flex: 1,
                  height: 44,
                  borderRadius: 12,
                  backgroundColor: "#e11d48",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Text style={{ color: "#fff", fontWeight: "800", fontSize: 13 }}>
                  {t("common.delete")}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      <LanguagePickerModal visible={langModalOpen} onClose={() => setLangModalOpen(false)} />
    </SafeAreaView>
  );
}
