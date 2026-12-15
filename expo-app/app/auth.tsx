import React, { useEffect } from "react";
import { Platform } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { apiFetch, apiPost } from "../src/api";
import { clearToken, setToken } from "../src/auth";
import { useUser } from "../src/context/UserContext";
import { useI18n } from "../src/i18n";
import { AppLoader } from "../src/components/AppLoader";
import { profileComplete, type SessionUser } from "../src/types";

type AuthExchangeResponse = {
  token: string;
  user: SessionUser;
};

const inflightExchanges = new Map<string, Promise<AuthExchangeResponse>>();

function exchangeCodeOnce(code: string): Promise<AuthExchangeResponse> {
  const existing = inflightExchanges.get(code);
  if (existing) return existing;
  const req = apiPost<AuthExchangeResponse>("/api/auth/exchange", { code }).finally(() => {
    setTimeout(() => inflightExchanges.delete(code), 15_000);
  });
  inflightExchanges.set(code, req);
  return req;
}

/**
 * Mobil & Web Google OAuth deep-link callback ekranı:
 * dambul://auth?code=... (tek kullanımlık kod) veya legacy ?token=... dönüşlerini yakalar,
 * kodu /api/auth/exchange ile doğrular, JWT token'ı kaydeder ve kullanıcıyı yönlendirir.
 */
export default function AuthCallbackScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ code?: string; token?: string; error?: string }>();
  const { setUser, showToast } = useUser();
  const { t } = useI18n();

  useEffect(() => {
    let cancelled = false;

    async function completeAuth() {
      let errParam = typeof params.error === "string" ? params.error : "";
      let codeParam = typeof params.code === "string" ? params.code : "";
      let tokenParam = typeof params.token === "string" ? params.token : "";

      if (Platform.OS === "web" && typeof window !== "undefined") {
        const searchParams = new URLSearchParams(window.location.search);
        if (!errParam) errParam = searchParams.get("error") || "";
        if (!codeParam) codeParam = searchParams.get("code") || "";
        if (!tokenParam) tokenParam = searchParams.get("token") || "";
        if (searchParams.has("code") || searchParams.has("token") || searchParams.has("error")) {
          window.history.replaceState({}, "", window.location.pathname);
        }
      }

      if (errParam) {
        await clearToken();
        if (!cancelled) {
          showToast(errParam, "error");
          router.replace("/login");
        }
        return;
      }

      if (codeParam) {
        try {
          const exchanged = await exchangeCodeOnce(codeParam);
          if (!exchanged?.token) {
            await clearToken();
            if (!cancelled) {
              showToast(t("login.sessionFailed"), "error");
              router.replace("/login");
            }
            return;
          }
          await setToken(exchanged.token);
        } catch {
          await clearToken();
          if (!cancelled) {
            showToast(t("login.sessionFailed"), "error");
            router.replace("/login");
          }
          return;
        }
      } else if (tokenParam) {
        await setToken(tokenParam);
      }

      try {
        const res = await apiFetch("/api/auth/me");
        if (cancelled) return;
        if (res.ok) {
          const me = (await res.json()) as SessionUser;
          setUser(me);
          if (!profileComplete(me)) {
            router.replace("/onboarding");
          } else if (!me.gender?.trim()) {
            router.replace("/gender");
          } else {
            router.replace("/(tabs)/map");
          }
          return;
        }
      } catch {
        /* fallback to login */
      }

      await clearToken();
      if (!cancelled) {
        showToast(t("login.sessionFailed"), "error");
        router.replace("/login");
      }
    }

    void completeAuth();
    return () => {
      cancelled = true;
    };
  }, [params.code, params.token, params.error, router, setUser, showToast, t]);

  return <AppLoader fullScreen label={t("common.appName")} subtitle={t("common.loading")} size="xl" />;
}
