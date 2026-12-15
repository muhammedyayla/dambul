import React, { useEffect, useState } from "react";
import { View, Text, Pressable, Image, Platform } from "react-native";
import { AppLoader } from "../src/components/AppLoader";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import * as Linking from "expo-linking";
import { AlertCircle, Check, ShieldCheck, X } from "lucide-react-native";
import { API_BASE, apiFetch, apiPost } from "../src/api";
import { clearToken, setToken } from "../src/auth";
import { useUser } from "../src/context/UserContext";
import { useI18n } from "../src/i18n";
import { LanguagePickerModal } from "../src/components/LanguagePickerModal";
import { LegalKvkkModal, type LegalTab } from "../src/components/LegalKvkkModal";
import { profileComplete, type SessionUser } from "../src/types";

const APP_ICON = require("../assets/icon.png");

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

// Ensures auth session finishes cleanly if redirected back
WebBrowser.maybeCompleteAuthSession();

export default function LoginScreen() {
  const router = useRouter();
  const { setUser, showToast } = useUser();
  const { t, lang, languageOption } = useI18n();
  const isTr = lang === "tr";

  const [loading, setLoading] = useState(false);
  const [langOpen, setLangOpen] = useState(false);
  const [legalOpen, setLegalOpen] = useState(false);
  const [legalTab, setLegalTab] = useState<LegalTab>("kvkk");
  const [acceptedTerms, setAcceptedTerms] = useState(true);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const navigateForUser = (user: SessionUser) => {
    setUser(user);
    if (!profileComplete(user)) {
      router.replace("/onboarding");
    } else if (!user.gender?.trim()) {
      router.replace("/gender");
    } else {
      router.replace("/(tabs)/map");
    }
  };

  const checkSessionAndNavigate = async (): Promise<boolean> => {
    try {
      const res = await apiFetch("/api/auth/me");
      if (res.ok) {
        const u = (await res.json()) as SessionUser;
        navigateForUser(u);
        return true;
      }
      if (res.status === 401 || res.status === 403) {
        await clearToken();
      }
    } catch {
      /* ignore */
    }
    return false;
  };

  const exchangeCodeAndNavigate = async (code: string): Promise<boolean> => {
    try {
      const res = await exchangeCodeOnce(code);
      if (!res?.token) {
        await clearToken();
        return false;
      }
      await setToken(res.token);
      const ok = await checkSessionAndNavigate();
      if (!ok) {
        await clearToken();
        return false;
      }
      return true;
    } catch {
      await clearToken();
      return false;
    }
  };

  // Web Google OAuth callback dönüşünde ?code=... (tek kullanımlık), legacy ?token=... veya ?error=... yakala
  useEffect(() => {
    if (Platform.OS !== "web" || typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const returnedCode = params.get("code");
    const returnedToken = params.get("token");
    const returnedError = params.get("error");

    if (returnedCode || returnedToken || returnedError) {
      window.history.replaceState({}, "", window.location.pathname);
    }

    if (returnedError) {
      void clearToken();
      setErrorBanner(returnedError);
      return;
    }

    if (returnedCode) {
      setLoading(true);
      void (async () => {
        try {
          const ok = await exchangeCodeAndNavigate(returnedCode);
          if (!ok) {
            setErrorBanner(t("login.sessionFailed"));
          }
        } finally {
          setLoading(false);
        }
      })();
      return;
    }

    if (returnedToken) {
      setLoading(true);
      void (async () => {
        try {
          await setToken(returnedToken);
          const ok = await checkSessionAndNavigate();
          if (!ok) {
            await clearToken();
            setErrorBanner(t("login.sessionFailed"));
          }
        } finally {
          setLoading(false);
        }
      })();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleGoogleAuth = async () => {
    setErrorBanner(null);
    if (!acceptedTerms) {
      setErrorBanner(
        isTr
          ? "Devam etmek için 18+ yaş, KVKK ve Kullanım Koşulları onayını işaretleyin."
          : "Please accept the 18+ Terms, Privacy Policy & Data Notice to continue."
      );
      return;
    }

    setLoading(true);
    try {
      if (Platform.OS === "web") {
        if (typeof window === "undefined") {
          throw new Error("Web OAuth only works in browser.");
        }
        const originParam = encodeURIComponent(window.location.origin);
        window.location.assign(`${API_BASE}/api/auth/google?frontend_origin=${originParam}`);
        return;
      }

      const redirectUrl = Linking.createURL("auth");
      const authUrl = `${API_BASE}/api/auth/google?mobile_redirect_uri=${encodeURIComponent(redirectUrl)}`;
      const result = await WebBrowser.openAuthSessionAsync(authUrl, redirectUrl);

      if (result.type === "success" && result.url) {
        let code: string | null = null;
        let token: string | null = null;
        let errParam: string | null = null;
        try {
          const urlObj = new URL(result.url);
          code = urlObj.searchParams.get("code");
          token = urlObj.searchParams.get("token");
          errParam = urlObj.searchParams.get("error");
        } catch {
          const codeMatch = result.url.match(/[?&#]code=([^&#]+)/);
          code = codeMatch ? decodeURIComponent(codeMatch[1]) : null;
          const tokenMatch = result.url.match(/[?&#]token=([^&#]+)/);
          token = tokenMatch ? decodeURIComponent(tokenMatch[1]) : null;
          const errMatch = result.url.match(/[?&#]error=([^&#]+)/);
          errParam = errMatch ? decodeURIComponent(errMatch[1]) : null;
        }

        if (errParam) {
          await clearToken();
          setErrorBanner(errParam);
          return;
        }

        if (code) {
          const success = await exchangeCodeAndNavigate(code);
          if (!success) {
            setErrorBanner(t("login.sessionFailed"));
          }
          return;
        }

        if (token) {
          await setToken(token);
          const success = await checkSessionAndNavigate();
          if (!success) {
            await clearToken();
            setErrorBanner(t("login.sessionFailed"));
          }
          return;
        }
      } else if (result.type === "cancel" || result.type === "dismiss") {
        return;
      }

      const success = await checkSessionAndNavigate();
      if (!success) {
        setTimeout(async () => {
          const retryOk = await checkSessionAndNavigate();
          if (!retryOk) showToast(t("login.sessionFailed"), "error");
        }, 1200);
      }
    } catch (err: any) {
      setErrorBanner(err?.message || t("login.connectError"));
    } finally {
      setLoading(false);
    }
  };

  const openLegal = (tab: LegalTab) => {
    setLegalTab(tab);
    setLegalOpen(true);
  };

  return (
    <SafeAreaView className="flex-1 bg-zinc-950 justify-center px-6">
      {/* Dil Seçici */}
      <Pressable
        onPress={() => setLangOpen(true)}
        className="absolute top-12 right-5 z-20 flex-row items-center gap-1.5 rounded-full border border-zinc-800 bg-zinc-900 px-3.5 py-2 active:bg-zinc-800"
      >
        <Text style={{ fontSize: 15 }}>{languageOption.flag}</Text>
        <Text className="text-xs font-bold text-zinc-200">{languageOption.nativeName}</Text>
      </Pressable>

      <View className="w-full max-w-sm self-center items-center">
        {/* Marka İkonu */}
        <View
          className="mb-5"
          style={{
            width: 96,
            height: 96,
            borderRadius: 26,
            overflow: "hidden",
            borderWidth: 1.5,
            borderColor: "rgba(255, 0, 127, 0.45)",
            backgroundColor: "#111116",
          }}
        >
          <Image
            source={APP_ICON}
            style={{ width: "100%", height: "100%" }}
            resizeMode="cover"
          />
        </View>

        <Text className="text-4xl font-black tracking-tight text-white mb-2">
          {t("common.appName")}
        </Text>
        <Text className="text-zinc-300 text-base font-medium mb-1.5 text-center">
          {t("login.subtitle")}
        </Text>
        <Text className="text-zinc-500 text-xs text-center mb-7 px-3 leading-5">
          {t("login.noPasswordHint")}
        </Text>

        {/* Özel İkonlu Hata Kutusu */}
        {errorBanner ? (
          <View className="w-full flex-row items-center gap-2.5 rounded-2xl border border-rose-500/45 bg-rose-950/35 px-4 py-3 mb-5">
            <AlertCircle size={18} color="#fb7185" />
            <Text className="flex-1 text-xs font-semibold text-rose-200 leading-4">
              {errorBanner}
            </Text>
            <Pressable onPress={() => setErrorBanner(null)} hitSlop={8}>
              <X size={15} color="#fda4af" />
            </Pressable>
          </View>
        ) : null}

        {/* Giriş & Kayıt Butonları (Temiz Production Arayüzü — Test/Admin Butonu Yok) */}
        <View className="w-full gap-3">
          <Pressable
            onPress={() => void handleGoogleAuth()}
            disabled={loading}
            className="h-14 w-full flex-row items-center justify-center gap-2.5 rounded-2xl bg-white active:bg-zinc-200"
          >
            {loading ? (
              <AppLoader size="xs" accentColor="#FF007F" />
            ) : (
              <>
                <Text className="text-base font-black text-zinc-900">G</Text>
                <Text className="text-base font-bold text-zinc-900">
                  {t("login.googleSignIn")}
                </Text>
              </>
            )}
          </Pressable>

          <Pressable
            onPress={() => void handleGoogleAuth()}
            disabled={loading}
            className="h-14 w-full items-center justify-center rounded-2xl border border-pink-500/45 bg-pink-500/10 active:bg-pink-500/20"
          >
            <Text className="text-sm font-bold text-pink-200">{t("login.googleSignUp")}</Text>
          </Pressable>
        </View>

        {/* KVKK / Gizlilik / 18+ Onay Alanı */}
        <View className="w-full mt-6 rounded-2xl border border-zinc-800/80 bg-zinc-900/50 p-3.5">
          <Pressable
            onPress={() => setAcceptedTerms((v) => !v)}
            className="flex-row items-start gap-2.5"
          >
            <View
              className={`h-5 w-5 rounded-md border items-center justify-center mt-0.5 ${
                acceptedTerms
                  ? "bg-[#FF007F] border-[#FF007F]"
                  : "bg-zinc-950 border-zinc-600"
              }`}
            >
              {acceptedTerms ? <Check size={13} color="#ffffff" strokeWidth={3} /> : null}
            </View>
            <Text className="flex-1 text-[11px] text-zinc-400 leading-4">
              {isTr
                ? "18 yaşından büyüğüm; KVKK Aydınlatma Metni, Gizlilik Politikası ve Kullanım Koşullarını okudum, onaylıyorum."
                : "I confirm I am 18+ and agree to the Privacy Policy, Data Protection Notice, and Terms of Service."}
            </Text>
          </Pressable>

          <View className="flex-row items-center justify-center flex-wrap gap-3 mt-3 pt-2.5 border-t border-zinc-800/70">
            <Pressable onPress={() => openLegal("kvkk")} className="flex-row items-center gap-1">
              <ShieldCheck size={12} color="#f472b6" />
              <Text className="text-[11px] font-bold text-pink-300 underline">
                {isTr ? "KVKK Metni" : "Data Notice"}
              </Text>
            </Pressable>
            <Pressable onPress={() => openLegal("privacy")}>
              <Text className="text-[11px] font-bold text-zinc-300 underline">
                {isTr ? "Gizlilik Politikası" : "Privacy Policy"}
              </Text>
            </Pressable>
            <Pressable onPress={() => openLegal("terms")}>
              <Text className="text-[11px] font-bold text-zinc-300 underline">
                {isTr ? "Koşullar (18+)" : "Terms (18+)"}
              </Text>
            </Pressable>
          </View>
        </View>
      </View>

      <LanguagePickerModal visible={langOpen} onClose={() => setLangOpen(false)} />
      <LegalKvkkModal
        visible={legalOpen}
        initialTab={legalTab}
        onClose={() => setLegalOpen(false)}
      />
    </SafeAreaView>
  );
}
