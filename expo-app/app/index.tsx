import { useEffect } from "react";
import { Platform } from "react-native";
import { useRouter } from "expo-router";
import { apiFetch } from "../src/api";
import { getToken } from "../src/auth";
import { useUser } from "../src/context/UserContext";
import { useI18n } from "../src/i18n";
import { BrandedLoader } from "../src/components/BrandedLoader";
import { profileComplete, type SessionUser } from "../src/types";

export default function IndexScreen() {
  const router = useRouter();
  const { setUser } = useUser();
  const { t } = useI18n();

  useEffect(() => {
    let cancelled = false;

    async function checkAuth() {
      try {
        const token = await getToken();
        // Native'de token yoksa doğrudan login; Web'de session cookie de olabilir
        if (!token && Platform.OS !== "web") {
          if (!cancelled) router.replace("/login");
          return;
        }

        const res = await apiFetch("/api/auth/me");
        if (cancelled) return;
        if (res.status === 401 || res.status === 403 || !res.ok) {
          router.replace("/login");
          return;
        }
        const u = (await res.json()) as SessionUser;
        setUser(u);
        if (!profileComplete(u)) {
          router.replace("/onboarding");
        } else if (!u.gender?.trim()) {
          router.replace("/gender");
        } else {
          router.replace("/(tabs)/map");
        }
      } catch {
        if (!cancelled) {
          router.replace("/login");
        }
      }
    }

    void checkAuth();

    return () => {
      cancelled = true;
    };
  }, [router, setUser]);

  return <BrandedLoader label={t("common.appName")} subtitle={t("index.loading")} size={92} />;
}
