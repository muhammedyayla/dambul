import type { LangCode } from "../i18n/translations";

const LOCALE_MAP: Record<LangCode, string> = {
  tr: "tr-TR",
  en: "en-US",
  ar: "ar-SA",
  es: "es-ES",
  fr: "fr-FR",
  de: "de-DE",
  ru: "ru-RU",
};

const RELATIVE_LABELS: Record<
  LangCode,
  { now: string; min: (n: number) => string; hr: (n: number) => string; day: (n: number) => string }
> = {
  tr: {
    now: "az önce",
    min: (n) => `${n} dk önce`,
    hr: (n) => `${n} saat önce`,
    day: (n) => `${n} gün önce`,
  },
  en: {
    now: "just now",
    min: (n) => `${n}m ago`,
    hr: (n) => `${n}h ago`,
    day: (n) => `${n}d ago`,
  },
  ar: {
    now: "الآن",
    min: (n) => `منذ ${n} د`,
    hr: (n) => `منذ ${n} س`,
    day: (n) => `منذ ${n} ي`,
  },
  es: {
    now: "ahora mismo",
    min: (n) => `hace ${n} min`,
    hr: (n) => `hace ${n} h`,
    day: (n) => `hace ${n} d`,
  },
  fr: {
    now: "à l'instant",
    min: (n) => `il y a ${n} min`,
    hr: (n) => `il y a ${n} h`,
    day: (n) => `il y a ${n} j`,
  },
  de: {
    now: "gerade eben",
    min: (n) => `vor ${n} Min.`,
    hr: (n) => `vor ${n} Std.`,
    day: (n) => `vor ${n} T.`,
  },
  ru: {
    now: "только что",
    min: (n) => `${n} мин назад`,
    hr: (n) => `${n} ч назад`,
    day: (n) => `${n} дн назад`,
  },
};

export function formatRelativeTime(iso: string | Date, lang: LangCode = "tr"): string {
  const d = typeof iso === "string" ? new Date(iso) : iso;
  if (Number.isNaN(d.getTime())) return "";
  const sec = Math.max(0, Math.floor((Date.now() - d.getTime()) / 1000));
  const labels = RELATIVE_LABELS[lang] || RELATIVE_LABELS.tr;
  if (sec < 45) return labels.now;
  if (sec < 3600) return labels.min(Math.floor(sec / 60));
  if (sec < 86400) return labels.hr(Math.floor(sec / 3600));
  if (sec < 604800) return labels.day(Math.floor(sec / 86400));
  return d.toLocaleDateString(LOCALE_MAP[lang] || "tr-TR");
}

/** Geriye dönük uyumluluk için */
export function formatRelativeTr(iso: string | Date, lang: LangCode = "tr"): string {
  return formatRelativeTime(iso, lang);
}
