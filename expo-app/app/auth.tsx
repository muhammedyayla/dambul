import React, { useEffect } from "react";
import { useLocalSearchParams, useRouter } from "expo-router";
import { apiFetch } from "../src/api";
import { setToken } from "../src/auth";
import { useUser } from "../src/context/UserContext";
import { useI18n } from "../src/i18n";
import { BrandedLoader } from "../src/components/BrandedLoader";
import { profileComplete, type SessionUser } from "../src/types";

/**
 * Mobil & Web Google OAuth deep-link callback ekranı:
 * dambul://auth?token=... veya exp://.../auth?token=... dönüşlerini yakalar,
 * JWT token'ı kaydeder ve kullanıcıyı hatasız şekilde uygulamaya yönlendirir.
 */
export default function AuthCallbackScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ token?: string; error?: string }>();
  const { setUser, showToast } = useUser();
  const { t } = useI18n();

  useEffect(() => {
    let cancelled = false;

    async function completeAuth() {
      const errParam = typeof params.error === "string" ? params.error : "";
      if (errParam) {
        showToast(errParam, "error");
        if (!cancelled) router.replace("/login");
        return;
      }

      const tokenParam = typeof params.token === "string" ? params.token : "";
      if (tokenParam) {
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

      if (!cancelled) {
        showToast(t("login.sessionFailed"), "error");
        router.replace("/login");
      }
    }

    void completeAuth();
    return () => {
      cancelled = true;
    };
  }, [params.token, params.error, router, setUser, showToast, t]);

  return <BrandedLoader label={t("common.appName")} subtitle={t("common.loading")} size={88} />;
}
