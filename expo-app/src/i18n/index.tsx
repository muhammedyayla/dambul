import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  SUPPORTED_LANGUAGES,
  TRANSLATIONS,
  type LangCode,
  type LanguageOption,
  type TranslationKey,
} from "./translations";

const LANG_STORAGE_KEY = "dambul_app_language";

type I18nContextValue = {
  lang: LangCode;
  languageOption: LanguageOption;
  isRTL: boolean;
  setLang: (code: LangCode) => Promise<void>;
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string;
};

const I18nContext = createContext<I18nContextValue | null>(null);

function applyDocumentDirection(code: LangCode) {
  if (Platform.OS === "web" && typeof document !== "undefined") {
    const opt = SUPPORTED_LANGUAGES.find((l) => l.code === code);
    document.documentElement.lang = code;
    document.documentElement.dir = opt?.rtl ? "rtl" : "ltr";
  }
}

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<LangCode>("tr");

  useEffect(() => {
    void (async () => {
      try {
        const stored = (await AsyncStorage.getItem(LANG_STORAGE_KEY)) as LangCode | null;
        if (stored && stored in TRANSLATIONS) {
          setLangState(stored);
          applyDocumentDirection(stored);
        }
      } catch {
        /* ignore */
      }
    })();
  }, []);

  const setLang = useCallback(async (code: LangCode) => {
    if (!(code in TRANSLATIONS)) return;
    setLangState(code);
    applyDocumentDirection(code);
    try {
      await AsyncStorage.setItem(LANG_STORAGE_KEY, code);
    } catch {
      /* ignore */
    }
  }, []);

  const t = useCallback(
    (key: TranslationKey, vars?: Record<string, string | number>): string => {
      const table = TRANSLATIONS[lang] || TRANSLATIONS.tr;
      let text = table[key] ?? TRANSLATIONS.tr[key] ?? key;
      if (vars) {
        for (const [k, v] of Object.entries(vars)) {
          text = text.replace(new RegExp(`\\{${k}\\}`, "g"), String(v));
        }
      }
      return text;
    },
    [lang]
  );

  const languageOption = useMemo(
    () => SUPPORTED_LANGUAGES.find((l) => l.code === lang) || SUPPORTED_LANGUAGES[0],
    [lang]
  );

  const value = useMemo<I18nContextValue>(
    () => ({
      lang,
      languageOption,
      isRTL: Boolean(languageOption.rtl),
      setLang,
      t,
    }),
    [lang, languageOption, setLang, t]
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    throw new Error("useI18n must be used within I18nProvider");
  }
  return ctx;
}

export { SUPPORTED_LANGUAGES, type LangCode, type LanguageOption, type TranslationKey };
