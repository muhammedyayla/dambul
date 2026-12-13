import type { SessionUser } from "../types";
import type { ProfileDetailUser } from "../components/ProfileDetailView";
import type { LangCode } from "../i18n/translations";
import { translateProfileOption } from "../i18n/profileOptionTranslations";

export type CompatibilityResult = {
  score: number; // 55..99
  sharedInterests: string[];
};

/**
 * İki kullanıcının 6 eksenli Vibe Radarı + ortak yaşam tarzı/aktivite/spor etiketlerinden
 * gerçek Vibe Uyum Yüzdesi ve ortak noktalar üretir.
 */
export function computeVibeCompatibility(
  me: SessionUser | null | undefined,
  other: Partial<ProfileDetailUser> | null | undefined
): CompatibilityResult {
  if (!me || !other) return { score: 78, sharedInterests: [] };

  const axes: [number, number][] = [
    [me.personality_humor ?? 50, other.personality_humor ?? 50],
    [me.personality_energy ?? 50, other.personality_energy ?? 50],
    [me.personality_lifestyle ?? 50, other.personality_lifestyle ?? 50],
    [me.personality_first_step ?? 50, other.personality_first_step ?? 50],
    [me.personality_love_language ?? 50, other.personality_love_language ?? 50],
    [me.personality_weekend ?? 50, other.personality_weekend ?? 50],
  ];

  let totalDiff = 0;
  for (const [a, b] of axes) {
    totalDiff += Math.abs(a - b);
  }
  const avgSimilarity = 1 - totalDiff / (axes.length * 100); // 0..1

  const mySet = new Set(
    [
      ...(me.lifestyle_tags || []),
      ...(me.favorite_activities || []),
      ...(me.sports || []),
    ].map((s) => s.toLowerCase().trim())
  );

  const otherItems = [
    ...(other.lifestyle_tags || []),
    ...(other.favorite_activities || []),
    ...(other.sports || []),
  ];

  const sharedInterests: string[] = [];
  for (const item of otherItems) {
    if (mySet.has(item.toLowerCase().trim()) && !sharedInterests.includes(item)) {
      sharedInterests.push(item);
    }
  }

  let bonus = Math.min(14, sharedInterests.length * 4);
  if (me.looking_for && other.looking_for && me.looking_for === other.looking_for) {
    bonus += 5;
  }

  const raw = Math.round(52 + avgSimilarity * 38 + bonus);
  const score = Math.max(55, Math.min(99, raw));
  return { score, sharedInterests: sharedInterests.slice(0, 4) };
}

/**
 * Eşleşme sonrası "Selam" tıkanıklığını çözen akıllı, ortak nokta bazlı buzkıran önerileri.
 */
export function buildSmartIcebreakers(
  me: SessionUser | null | undefined,
  other: {
    name?: string;
    city?: string | null;
    lifestyle_tags?: string[] | null;
    favorite_activities?: string[] | null;
    sports?: string[] | null;
    live_vibe?: string | null;
  } | null | undefined,
  lang: LangCode
): string[] {
  const isTr = lang === "tr";
  const { sharedInterests } = computeVibeCompatibility(me, other);
  const starters: string[] = [];

  if (sharedInterests.length > 0) {
    const first = translateProfileOption(sharedInterests[0], lang);
    starters.push(
      isTr
        ? `İkimiz de "${first}" seviyoruz! Bu konuda favorin ne? ✨`
        : `We both love "${first}"! What's your favorite pick? ✨`
    );
  }

  if (other?.city) {
    const shortCity = other.city.split(",")[0].trim();
    starters.push(
      isTr
        ? `${shortCity} tarafında gizli favori kahve/mekan önerin var mı? ☕`
        : `Got a hidden favorite coffee spot around ${shortCity}? ☕`
    );
  }

  if (other?.live_vibe) {
    const vibeText = translateProfileOption(other.live_vibe, lang);
    starters.push(
      isTr
        ? `"${vibeText}" modun harika görünüyor, günün nasıl geçiyor? 🔥`
        : `Love your "${vibeText}" vibe — how's your day going? 🔥`
    );
  }

  if (starters.length < 3) {
    starters.push(
      isTr
        ? "Hafta sonu planın: spontane macera mı, sakin kahve & sohbet mi? 🎲"
        : "Weekend vibe: spontaneous adventure or chill coffee & talk? 🎲"
    );
  }
  if (starters.length < 3) {
    starters.push(
      isTr
        ? "İki doğru bir yalan oynayalım mı, yoksa direkt kahve planına mı geçelim? 😄"
        : "Two truths and a lie, or straight to planning coffee? 😄"
    );
  }

  return starters.slice(0, 3);
}
