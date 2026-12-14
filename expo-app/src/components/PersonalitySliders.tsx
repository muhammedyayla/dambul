import React from "react";
import { View, Text } from "react-native";
import type { PersonalityKey } from "../types";
import { useI18n } from "../i18n";
import { AnimatedSlider } from "./AnimatedSlider";

/** 0–19 çubuk indeksi → DB’de 0–100 (geriye dönük uyumluluk için korunur) */
export function barsToDb(b: number): number {
  return Math.round((b / 19) * 100);
}

/** DB'deki 0–100 → 0–19 çubuk indeksi */
export function dbToBars(v: number): number {
  return Math.round((v / 100) * 19);
}

type PersonalitySlidersProps = {
  values: {
    personality_humor: number;
    personality_energy: number;
    personality_lifestyle: number;
    personality_first_step: number;
    personality_love_language: number;
    personality_weekend: number;
  };
  onChange: (key: PersonalityKey, dbValue: number) => void;
};

export function PersonalitySliders({ values, onChange }: PersonalitySlidersProps) {
  const { t } = useI18n();
  const traits = [
    {
      key: "personality_humor",
      emoji: "😄",
      accent: "#f43f5e",
      tint: "rgba(244, 63, 94, 0.14)",
      label: t("slider.humor"),
      left: t("slider.humorLeft"),
      right: t("slider.humorRight"),
    },
    {
      key: "personality_energy",
      emoji: "⚡",
      accent: "#f59e0b",
      tint: "rgba(245, 158, 11, 0.14)",
      label: t("slider.energy"),
      left: t("slider.energyLeft"),
      right: t("slider.energyRight"),
    },
    {
      key: "personality_lifestyle",
      emoji: "🌿",
      accent: "#10b981",
      tint: "rgba(16, 185, 129, 0.14)",
      label: t("slider.lifestyle"),
      left: t("slider.lifestyleLeft"),
      right: t("slider.lifestyleRight"),
    },
    {
      key: "personality_first_step",
      emoji: "💬",
      accent: "#06b6d4",
      tint: "rgba(6, 182, 212, 0.14)",
      label: t("slider.firstStep"),
      left: t("slider.firstStepLeft"),
      right: t("slider.firstStepRight"),
    },
    {
      key: "personality_love_language",
      emoji: "💗",
      accent: "#ec4899",
      tint: "rgba(236, 72, 153, 0.14)",
      label: t("slider.loveLanguage"),
      left: t("slider.loveLanguageLeft"),
      right: t("slider.loveLanguageRight"),
    },
    {
      key: "personality_weekend",
      emoji: "🌙",
      accent: "#818cf8",
      tint: "rgba(129, 140, 248, 0.14)",
      label: t("slider.weekend"),
      left: t("slider.weekendLeft"),
      right: t("slider.weekendRight"),
    },
  ] as const;

  return (
    <View className="gap-3.5">
      {traits.map((trait) => {
        const currentVal = Math.max(0, Math.min(100, Math.round(values[trait.key] ?? 50)));
        return (
          <View
            key={trait.key}
            className="rounded-2xl border border-zinc-800/90 bg-zinc-900/75 px-4 pt-3.5 pb-2.5"
          >
            {/* Header row */}
            <View className="flex-row items-center justify-between mb-1">
              <View className="flex-row items-center gap-2">
                <View
                  style={{ backgroundColor: trait.tint }}
                  className="h-7 w-7 rounded-xl items-center justify-center"
                >
                  <Text style={{ fontSize: 14 }}>{trait.emoji}</Text>
                </View>
                <Text className="text-xs font-black text-white tracking-wide">
                  {trait.label}
                </Text>
              </View>
              <View
                style={{
                  backgroundColor: trait.tint,
                  borderColor: `${trait.accent}55`,
                }}
                className="rounded-full border px-2.5 py-0.5"
              >
                <Text style={{ color: trait.accent }} className="text-[11px] font-black">
                  %{currentVal}
                </Text>
              </View>
            </View>

            {/* Draggable Animated Slider */}
            <AnimatedSlider
              value={currentVal}
              min={0}
              max={100}
              step={1}
              accentColor={trait.accent}
              trackBg="#18181b"
              height={9}
              thumbSize={26}
              onChange={(v) => onChange(trait.key, Math.round(v))}
            />

            {/* Left / Right pole labels */}
            <View className="flex-row justify-between items-center mt-0.5 gap-3">
              <Text
                className="text-[11px] font-semibold flex-shrink"
                style={{ color: currentVal < 40 ? trait.accent : "#71717a" }}
                numberOfLines={1}
              >
                {trait.left}
              </Text>
              <Text
                className="text-[11px] font-semibold flex-shrink text-right"
                style={{ color: currentVal > 60 ? trait.accent : "#71717a" }}
                numberOfLines={1}
              >
                {trait.right}
              </Text>
            </View>
          </View>
        );
      })}
    </View>
  );
}
