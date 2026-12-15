import type { SessionUser } from "../types";
import type { ProfileDetailUser } from "../components/ProfileDetailView";
import type { LangCode } from "../i18n/translations";
import { translateProfileOption } from "../i18n/profileOptionTranslations";

export type VibeAxisKey =
  | "humor"
  | "energy"
  | "lifestyle"
  | "weekend"
  | "loveLanguage"
  | "firstStep";

export type VibeAxisBreakdown = {
  key: VibeAxisKey;
  label_tr: string;
  label_en: string;
  mine: number;
  theirs: number;
  matchPct: number;
};

export type ZodiacElement = "fire" | "earth" | "air" | "water";

export type ZodiacChemistry = {
  mySign: string;
  theirSign: string;
  myElement: ZodiacElement;
  theirElement: ZodiacElement;
  score: number;
  tier: "soulmate" | "electric" | "balanced" | "magnetic";
  emoji: string;
  summary_tr: string;
  summary_en: string;
};

export type SharedTraitCategory =
  | "looking_for"
  | "language"
  | "pets"
  | "alcohol"
  | "smoking"
  | "zodiac"
  | "lifestyle"
  | "activity"
  | "sport"
  | "communication";

export type SharedTrait = {
  category: SharedTraitCategory;
  rawValue: string;
  label_tr: string;
  label_en: string;
  emoji: string;
};

export type CompatibilityResult = {
  score: number; // 55..99
  sharedInterests: string[];
  axes: VibeAxisBreakdown[];
  zodiacChemistry: ZodiacChemistry | null;
  sharedTraits: SharedTrait[];
};

const AXIS_DEFINITIONS: Array<{
  key: VibeAxisKey;
  field:
    | "personality_humor"
    | "personality_energy"
    | "personality_lifestyle"
    | "personality_weekend"
    | "personality_love_language"
    | "personality_first_step";
  label_tr: string;
  label_en: string;
}> = [
  { key: "humor", field: "personality_humor", label_tr: "Mizah", label_en: "Humor" },
  { key: "energy", field: "personality_energy", label_tr: "Enerji", label_en: "Energy" },
  {
    key: "lifestyle",
    field: "personality_lifestyle",
    label_tr: "Yaşam Tarzı",
    label_en: "Lifestyle",
  },
  {
    key: "weekend",
    field: "personality_weekend",
    label_tr: "Hafta Sonu",
    label_en: "Weekend",
  },
  {
    key: "loveLanguage",
    field: "personality_love_language",
    label_tr: "Sevgi Dili",
    label_en: "Love Language",
  },
  {
    key: "firstStep",
    field: "personality_first_step",
    label_tr: "İlk Adım",
    label_en: "First Step",
  },
];

const ZODIAC_ELEMENT_MAP: Record<string, ZodiacElement> = {
  // Fire / Ateş
  koc: "fire",
  koç: "fire",
  aries: "fire",
  aslan: "fire",
  leo: "fire",
  yay: "fire",
  sagittarius: "fire",
  // Earth / Toprak
  boga: "earth",
  boğa: "earth",
  taurus: "earth",
  basak: "earth",
  başak: "earth",
  virgo: "earth",
  oglak: "earth",
  oğlak: "earth",
  capricorn: "earth",
  // Air / Hava
  ikizler: "air",
  gemini: "air",
  terazi: "air",
  libra: "air",
  kova: "air",
  aquarius: "air",
  // Water / Su
  yengec: "water",
  yengeç: "water",
  cancer: "water",
  akrep: "water",
  scorpio: "water",
  balik: "water",
  balık: "water",
  pisces: "water",
};

const ELEMENT_META: Record<
  ZodiacElement,
  { emoji: string; tr: string; en: string }
> = {
  fire: { emoji: "🔥", tr: "Ateş", en: "Fire" },
  earth: { emoji: "🌿", tr: "Toprak", en: "Earth" },
  air: { emoji: "💨", tr: "Hava", en: "Air" },
  water: { emoji: "🌊", tr: "Su", en: "Water" },
};

function normalizeToken(value: string | null | undefined): string {
  return (value || "")
    .toLocaleLowerCase("tr-TR")
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function getZodiacElement(sign?: string | null): ZodiacElement | null {
  if (!sign) return null;
  const cleaned = normalizeToken(sign);
  if (ZODIAC_ELEMENT_MAP[cleaned]) return ZODIAC_ELEMENT_MAP[cleaned];
  const firstWord = cleaned.split(" ")[0];
  return ZODIAC_ELEMENT_MAP[firstWord] || null;
}

export function getZodiacElementLabel(element: ZodiacElement, lang: LangCode): string {
  return lang === "tr" ? ELEMENT_META[element].tr : ELEMENT_META[element].en;
}

export function computeZodiacChemistry(
  mySign?: string | null,
  theirSign?: string | null
): ZodiacChemistry | null {
  if (!mySign || !theirSign) return null;
  const myEl = getZodiacElement(mySign);
  const theirEl = getZodiacElement(theirSign);
  if (!myEl || !theirEl) return null;

  const sameSign = normalizeToken(mySign) === normalizeToken(theirSign);
  const pair = [myEl, theirEl].sort().join("+");

  if (myEl === theirEl) {
    const meta = ELEMENT_META[myEl];
    return {
      mySign,
      theirSign,
      myElement: myEl,
      theirElement: theirEl,
      score: sameSign ? 91 : 94,
      tier: "soulmate",
      emoji: meta.emoji,
      summary_tr: sameSign
        ? `Aynı burç enerjisi (${meta.tr}): Birbirinizin dilini tek bakışta anlarsınız!`
        : `Çifte ${meta.tr} uyumu: Doğal akış, güçlü anlayış ve yüksek çekim!`,
      summary_en: sameSign
        ? `Mirror ${meta.en} signs: You speak the exact same unspoken language!`
        : `Double ${meta.en} harmony: Effortless flow, intuition, and magnetic pull!`,
    };
  }

  if (pair === "air+fire") {
    return {
      mySign,
      theirSign,
      myElement: myEl,
      theirElement: theirEl,
      score: 96,
      tier: "electric",
      emoji: "⚡",
      summary_tr: "Ateş & Hava: Bitmeyen enerji, spontane maceralar ve anında kıvılcım!",
      summary_en: "Fire & Air: Endless energy, spontaneous adventures, electric sparks!",
    };
  }

  if (pair === "earth+water") {
    return {
      mySign,
      theirSign,
      myElement: myEl,
      theirElement: theirEl,
      score: 95,
      tier: "soulmate",
      emoji: "✨",
      summary_tr: "Toprak & Su: Güven veren sıcaklık, derin bağ ve huzurlu uyum!",
      summary_en: "Earth & Water: Grounded warmth, deep trust, and natural harmony!",
    };
  }

  if (pair === "fire+water") {
    return {
      mySign,
      theirSign,
      myElement: myEl,
      theirElement: theirEl,
      score: 82,
      tier: "magnetic",
      emoji: "❤️‍🔥",
      summary_tr: "Ateş & Su: Tutku ve derin duygunun mıknatıs gibi zıt çekimi!",
      summary_en: "Fire & Water: Passion meets deep emotion — an irresistible magnetic pull!",
    };
  }

  if (pair === "earth+fire") {
    return {
      mySign,
      theirSign,
      myElement: myEl,
      theirElement: theirEl,
      score: 80,
      tier: "balanced",
      emoji: "🔥",
      summary_tr: "Ateş & Toprak: Heyecan ile istikrarı birleştiren güçlü ikili!",
      summary_en: "Fire & Earth: Thrill meets stability — a grounded powerhouse duo!",
    };
  }

  if (pair === "air+water") {
    return {
      mySign,
      theirSign,
      myElement: myEl,
      theirElement: theirEl,
      score: 81,
      tier: "magnetic",
      emoji: "💫",
      summary_tr: "Hava & Su: Zeki sohbetler ve güçlü sezgiler birbirini tamamlıyor!",
      summary_en: "Air & Water: Sharp conversations blend beautifully with deep intuition!",
    };
  }

  // air+earth
  return {
    mySign,
    theirSign,
    myElement: myEl,
    theirElement: theirEl,
    score: 77,
    tier: "balanced",
    emoji: "🌙",
    summary_tr: "Hava & Toprak: Hayal gücü ile gerçekçiliğin şaşırtıcı dengesi!",
    summary_en: "Air & Earth: Fresh imagination balanced by calm, grounded clarity!",
  };
}

function buildDefaultAxes(
  me?: SessionUser | null,
  other?: Partial<ProfileDetailUser> | null
): VibeAxisBreakdown[] {
  return AXIS_DEFINITIONS.map((def) => {
    const mine = Math.max(0, Math.min(100, me?.[def.field] ?? 50));
    const theirs = Math.max(0, Math.min(100, other?.[def.field] ?? 50));
    const matchPct = Math.max(0, Math.min(100, Math.round(100 - Math.abs(mine - theirs))));
    return {
      key: def.key,
      label_tr: def.label_tr,
      label_en: def.label_en,
      mine,
      theirs,
      matchPct,
    };
  });
}

function detectSharedTraits(
  me: SessionUser,
  other: Partial<ProfileDetailUser>
): SharedTrait[] {
  const traits: SharedTrait[] = [];
  const seen = new Set<string>();

  const pushTrait = (
    category: SharedTraitCategory,
    rawValue: string,
    emoji: string,
    prefixTr?: string,
    prefixEn?: string
  ) => {
    const dedupeKey = `${category}:${normalizeToken(rawValue)}`;
    if (!rawValue || seen.has(dedupeKey)) return;
    seen.add(dedupeKey);
    const enTranslated = translateProfileOption(rawValue, "en");
    traits.push({
      category,
      rawValue,
      emoji,
      label_tr: prefixTr ? `${prefixTr}: ${rawValue}` : rawValue,
      label_en: prefixEn ? `${prefixEn}: ${enTranslated}` : enTranslated,
    });
  };

  if (me.looking_for && other.looking_for && normalizeToken(me.looking_for) === normalizeToken(other.looking_for)) {
    pushTrait("looking_for", other.looking_for, "🎯");
  }

  // Languages (match by normalized text without flags/parentheses)
  const myLangMap = new Set(
    (me.languages || []).map((l) => normalizeToken(l).split("(")[0].trim())
  );
  for (const langItem of other.languages || []) {
    const norm = normalizeToken(langItem).split("(")[0].trim();
    if (norm && myLangMap.has(norm)) {
      pushTrait("language", langItem, "🗣️");
    }
  }

  if (me.pets && other.pets && normalizeToken(me.pets) === normalizeToken(other.pets)) {
    pushTrait("pets", other.pets, "🐾");
  }

  if (
    me.alcohol_habit &&
    other.alcohol_habit &&
    normalizeToken(me.alcohol_habit) === normalizeToken(other.alcohol_habit)
  ) {
    pushTrait("alcohol", other.alcohol_habit, "🥂", "Alkol", "Drinks");
  }

  if (
    me.smoking_habit &&
    other.smoking_habit &&
    normalizeToken(me.smoking_habit) === normalizeToken(other.smoking_habit)
  ) {
    pushTrait("smoking", other.smoking_habit, "🌿", "Tütün", "Smoking");
  }

  if (
    me.communication_style &&
    other.communication_style &&
    normalizeToken(me.communication_style) === normalizeToken(other.communication_style)
  ) {
    pushTrait("communication", other.communication_style, "💬");
  }

  if (me.zodiac_sign && other.zodiac_sign) {
    const myEl = getZodiacElement(me.zodiac_sign);
    const theirEl = getZodiacElement(other.zodiac_sign);
    if (normalizeToken(me.zodiac_sign) === normalizeToken(other.zodiac_sign)) {
      pushTrait("zodiac", other.zodiac_sign, "♈");
    } else if (myEl && theirEl && myEl === theirEl) {
      const meta = ELEMENT_META[myEl];
      traits.push({
        category: "zodiac",
        rawValue: other.zodiac_sign,
        emoji: meta.emoji,
        label_tr: `Aynı Element (${meta.tr})`,
        label_en: `Same Element (${meta.en})`,
      });
    }
  }

  const myLifestyle = new Set((me.lifestyle_tags || []).map((s) => normalizeToken(s)));
  for (const tag of other.lifestyle_tags || []) {
    if (myLifestyle.has(normalizeToken(tag))) {
      pushTrait("lifestyle", tag, "✨");
    }
  }

  const myActivities = new Set((me.favorite_activities || []).map((s) => normalizeToken(s)));
  for (const act of other.favorite_activities || []) {
    if (myActivities.has(normalizeToken(act))) {
      pushTrait("activity", act, "⚡");
    }
  }

  const mySports = new Set((me.sports || []).map((s) => normalizeToken(s)));
  for (const sp of other.sports || []) {
    if (mySports.has(normalizeToken(sp))) {
      pushTrait("sport", sp, "🏃");
    }
  }

  return traits;
}

/**
 * İki kullanıcının 6 eksenli Vibe Radarı + burç elementi + ortak yaşam tarzı/aktivite/spor/alışkanlık
 * verilerinden gerçek Vibe Uyum Yüzdesi, 6 eksen kırılımı, Burç Kimyası ve Ortak Noktalar üretir.
 */
export function computeVibeCompatibility(
  me: SessionUser | null | undefined,
  other: Partial<ProfileDetailUser> | null | undefined
): CompatibilityResult {
  const axes = buildDefaultAxes(me, other);
  if (!me || !other) {
    return {
      score: 78,
      sharedInterests: [],
      axes,
      zodiacChemistry: null,
      sharedTraits: [],
    };
  }

  const avgSimilarity =
    axes.reduce((acc, ax) => acc + ax.matchPct / 100, 0) / axes.length;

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

  const zodiacChemistry = computeZodiacChemistry(me.zodiac_sign, other.zodiac_sign);
  const sharedTraits = detectSharedTraits(me, other);

  let bonus = Math.min(14, sharedInterests.length * 4);
  if (me.looking_for && other.looking_for && me.looking_for === other.looking_for) {
    bonus += 5;
  }
  if (zodiacChemistry && zodiacChemistry.score >= 90) {
    bonus += 3;
  }

  const raw = Math.round(52 + avgSimilarity * 38 + bonus);
  const score = Math.max(55, Math.min(99, raw));

  return {
    score,
    sharedInterests: sharedInterests.slice(0, 4),
    axes,
    zodiacChemistry,
    sharedTraits,
  };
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

/**
 * Swipe "Kıvılcım Notu" (Spark Note) için profil verilerine göre 3 akıllı 1 satırlık iltifat chip'i üretir.
 */
export function buildSparkNoteSuggestions(
  me: SessionUser | null | undefined,
  other: Partial<ProfileDetailUser> | null | undefined,
  lang: LangCode
): string[] {
  const isTr = lang === "tr";
  const compat = computeVibeCompatibility(me, other);
  const chips: string[] = [];

  if (compat.sharedInterests.length > 0) {
    const shared = translateProfileOption(compat.sharedInterests[0], lang);
    chips.push(
      isTr
        ? `"${shared}" tutkunu olmamız tesadüf olamaz ✨`
        : `Both being into "${shared}" has to be a sign ✨`
    );
  } else if (other?.favorite_activities && other.favorite_activities.length > 0) {
    const act = translateProfileOption(other.favorite_activities[0], lang);
    chips.push(
      isTr
        ? `${act} detayın direkt dikkatimi çekti, harika zevk! ✨`
        : `Your "${act}" vibe caught my eye immediately! ✨`
    );
  }

  if (compat.zodiacChemistry && compat.zodiacChemistry.score >= 82) {
    const myS = translateProfileOption(compat.zodiacChemistry.mySign, lang);
    const thS = translateProfileOption(compat.zodiacChemistry.theirSign, lang);
    chips.push(
      isTr
        ? `${myS} × ${thS} enerjisi %${compat.zodiacChemistry.score} — tanışmaya değer! ${compat.zodiacChemistry.emoji}`
        : `${myS} × ${thS} chemistry is ${compat.zodiacChemistry.score}% — had to say hi! ${compat.zodiacChemistry.emoji}`
    );
  } else if (other?.live_vibe) {
    const vibe = translateProfileOption(other.live_vibe, lang);
    chips.push(
      isTr
        ? `"${vibe}" enerjine bayıldım, aynı frekanstayız 🔥`
        : `Obsessed with your "${vibe}" energy 🔥`
    );
  }

  const bestAxis = [...compat.axes].sort((a, b) => b.matchPct - a.matchPct)[0];
  if (bestAxis && bestAxis.matchPct >= 82 && chips.length < 3) {
    const axisName = isTr ? bestAxis.label_tr : bestAxis.label_en;
    chips.push(
      isTr
        ? `${axisName} uyumumuz %${bestAxis.matchPct}! Bence kahve borcumuz var ☕`
        : `${bestAxis.matchPct}% ${axisName} match! Feels like a coffee date waiting to happen ☕`
    );
  }

  if (other?.city && chips.length < 3) {
    const shortCity = other.city.split(",")[0].trim();
    chips.push(
      isTr
        ? `${shortCity}'de senin kadar iyi enerjili biriyle karşılaşmak güzel 💫`
        : `Best vibe I've seen around ${shortCity} today 💫`
    );
  }

  const fallbacks = isTr
    ? [
        `%${compat.score} vibe uyumumuz var, kesinlikle tanışmalıyız ✨`,
        "Profilindeki enerji gerçekten çok sıcak, bir kahve içelim mi? ☕",
        "Gülümsemen ve tarzın çok hoşuma gitti, selam! 💫",
      ]
    : [
        `${compat.score}% vibe match — definitely couldn't scroll past ✨`,
        "Love the warmth in your profile, coffee sometime? ☕",
        "Your energy stands out effortlessly — hi! 💫",
      ];

  for (const fb of fallbacks) {
    if (chips.length >= 3) break;
    if (!chips.includes(fb)) chips.push(fb);
  }

  return chips.slice(0, 3);
}
