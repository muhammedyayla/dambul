import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { View, Text, Pressable, Animated } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CheckCircle2, AlertCircle, Info, X } from "lucide-react-native";
import { apiGet, ApiError } from "../api";
import { clearToken } from "../auth";
import {
  ensureCrossedPathsTrackingIfPermitted,
  stopCrossedPathsBackgroundTracking,
} from "../lib/backgroundLocation";
import {
  DEFAULT_PUBLIC_CONFIG,
  type PublicAppConfig,
  type SessionUser,
} from "../types";

export type ToastType = "success" | "error" | "info";

type ToastState = {
  id: number;
  message: string;
  type: ToastType;
} | null;

type UserContextValue = {
  user: SessionUser | null;
  loading: boolean;
  error: string | null;
  config: PublicAppConfig;
  unreadChatCount: number;
  setUser: React.Dispatch<React.SetStateAction<SessionUser | null>>;
  setUnreadChatCount: React.Dispatch<React.SetStateAction<number>>;
  refreshUser: (opts?: { silent?: boolean }) => Promise<SessionUser | null>;
  refreshConfig: () => Promise<PublicAppConfig>;
  refreshUnreadChat: () => Promise<number>;
  clearUser: () => Promise<void>;
  showToast: (message: string, type?: ToastType) => void;
};

const UserContext = createContext<UserContextValue | null>(null);

export function UserProvider({ children }: { children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  const [user, setUser] = useState<SessionUser | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [config, setConfig] = useState<PublicAppConfig>(DEFAULT_PUBLIC_CONFIG);
  const [unreadChatCount, setUnreadChatCount] = useState(0);
  const [toast, setToast] = useState<ToastState>(null);

  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastOpacity = useRef(new Animated.Value(0)).current;
  const prevUnreadRef = useRef<number | null>(null);

  const hideToast = useCallback(() => {
    Animated.timing(toastOpacity, {
      toValue: 0,
      duration: 180,
      useNativeDriver: true,
    }).start(() => setToast(null));
  }, [toastOpacity]);

  const showToast = useCallback(
    (message: string, type: ToastType = "info") => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      setToast({ id: Date.now(), message, type });
      Animated.timing(toastOpacity, {
        toValue: 1,
        duration: 200,
        useNativeDriver: true,
      }).start();
      toastTimerRef.current = setTimeout(() => {
        hideToast();
      }, 3400);
    },
    [hideToast, toastOpacity]
  );

  const refreshConfig = useCallback(async (): Promise<PublicAppConfig> => {
    try {
      const cfg = await apiGet<Partial<PublicAppConfig>>("/api/config/public");
      const merged: PublicAppConfig = {
        default_map_zoom: Number(cfg.default_map_zoom) || DEFAULT_PUBLIC_CONFIG.default_map_zoom,
        max_discovery_distance_km:
          Number(cfg.max_discovery_distance_km) || DEFAULT_PUBLIC_CONFIG.max_discovery_distance_km,
        vibe_ttl_hours: Number(cfg.vibe_ttl_hours) || DEFAULT_PUBLIC_CONFIG.vibe_ttl_hours,
        maintenance_mode: Boolean(cfg.maintenance_mode),
        allow_new_signups: cfg.allow_new_signups !== false,
      };
      setConfig(merged);
      return merged;
    } catch {
      return DEFAULT_PUBLIC_CONFIG;
    }
  }, []);

  const refreshUnreadChat = useCallback(
    async (opts?: { notify?: boolean }): Promise<number> => {
      try {
        const r = await apiGet<{ count: number }>("/api/chat/unread-count");
        const n = Number(r?.count) || 0;
        if (
          opts?.notify &&
          prevUnreadRef.current !== null &&
          n > prevUnreadRef.current &&
          user?.notifications_enabled !== false
        ) {
          const diff = n - prevUnreadRef.current;
          showToast(`+${diff} 💬`, "info");
        }
        prevUnreadRef.current = n;
        setUnreadChatCount(n);
        return n;
      } catch {
        return 0;
      }
    },
    [showToast, user?.notifications_enabled]
  );

  const refreshUser = useCallback(async (opts?: { silent?: boolean }): Promise<SessionUser | null> => {
    if (!opts?.silent) setLoading(true);
    setError(null);
    try {
      const me = await apiGet<SessionUser>("/api/auth/me");
      setUser(me);
      void refreshUnreadChat();
      return me;
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Profil bilgileri alınamadı.";
      if (err instanceof ApiError && err.status === 401) {
        setUser(null);
        setUnreadChatCount(0);
      }
      setError(msg);
      return null;
    } finally {
      if (!opts?.silent) setLoading(false);
    }
  }, [refreshUnreadChat]);

  const clearUser = useCallback(async () => {
    await stopCrossedPathsBackgroundTracking();
    await clearToken();
    setUser(null);
    prevUnreadRef.current = null;
    setUnreadChatCount(0);
    setError(null);
  }, []);

  useEffect(() => {
    void refreshConfig();
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, [refreshConfig]);

  // Oturum açıkken okunmamış mesaj (+1) rozetini canlı tut ve izinliyse arka plan Kesişen Yollar takibini başlat
  useEffect(() => {
    if (!user?.id) return;
    void ensureCrossedPathsTrackingIfPermitted();
    void refreshUnreadChat({ notify: false });
    const timer = setInterval(() => {
      void refreshUnreadChat({ notify: true });
    }, 12000);
    return () => clearInterval(timer);
  }, [user?.id, refreshUnreadChat]);

  return (
    <UserContext.Provider
      value={{
        user,
        loading,
        error,
        config,
        unreadChatCount,
        setUser,
        setUnreadChatCount,
        refreshUser,
        refreshConfig,
        refreshUnreadChat,
        clearUser,
        showToast,
      }}
    >
      {children}

      {/* Global Toast Notification (Web, iOS & Android uyumlu) */}
      {toast ? (
        <Animated.View
          pointerEvents="box-none"
          style={{
            opacity: toastOpacity,
            position: "absolute",
            top: Math.max(insets.top, 14) + 8,
            left: 16,
            right: 16,
            zIndex: 9999,
            alignItems: "center",
          }}
        >
          <View
            style={{
              maxWidth: 440,
              width: "100%",
              flexDirection: "row",
              alignItems: "center",
              gap: 10,
              paddingHorizontal: 16,
              paddingVertical: 12,
              borderRadius: 16,
              backgroundColor:
                toast.type === "error"
                  ? "#2a0e16"
                  : toast.type === "success"
                    ? "#0b261d"
                    : "#18181b",
              borderWidth: 1,
              borderColor:
                toast.type === "error"
                  ? "rgba(244, 63, 94, 0.55)"
                  : toast.type === "success"
                    ? "rgba(16, 185, 129, 0.55)"
                    : "rgba(139, 92, 246, 0.55)",
              shadowColor: "#000",
              shadowOpacity: 0.45,
              shadowRadius: 16,
              elevation: 16,
            }}
          >
            {toast.type === "success" ? (
              <CheckCircle2 size={18} color="#34d399" />
            ) : toast.type === "error" ? (
              <AlertCircle size={18} color="#fb7185" />
            ) : (
              <Info size={18} color="#c4b5fd" />
            )}
            <Text style={{ flex: 1, color: "#ffffff", fontSize: 13, fontWeight: "700" }}>
              {toast.message}
            </Text>
            <Pressable onPress={hideToast} hitSlop={8}>
              <X size={16} color="#a1a1aa" />
            </Pressable>
          </View>
        </Animated.View>
      ) : null}
    </UserContext.Provider>
  );
}

export function useUser(): UserContextValue {
  const ctx = useContext(UserContext);
  if (!ctx) {
    throw new Error("useUser must be used within UserProvider");
  }
  return ctx;
}
