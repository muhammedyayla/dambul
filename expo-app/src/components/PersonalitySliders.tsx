import React from "react";
import { View, Text, Pressable } from "react-native";
import type { PersonalityKey } from "../types";
import { useI18n } from "../i18n";

/** 0–19 çubuk indeksi → DB’de 0–100 */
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
      label: t("slider.humor"),
      left: t("slider.humorLeft"),
      right: t("slider.humorRight"),
    },
    {
      key: "personality_energy",
      label: t("slider.energy"),
      left: t("slider.energyLeft"),
      right: t("slider.energyRight"),
    },
    {
      key: "personality_lifestyle",
      label: t("slider.lifestyle"),
      left: t("slider.lifestyleLeft"),
      right: t("slider.lifestyleRight"),
    },
    {
      key: "personality_first_step",
      label: t("slider.firstStep"),
      left: t("slider.firstStepLeft"),
      right: t("slider.firstStepRight"),
    },
    {
      key: "personality_love_language",
      label: t("slider.loveLanguage"),
      left: t("slider.loveLanguageLeft"),
      right: t("slider.loveLanguageRight"),
    },
    {
      key: "personality_weekend",
      label: t("slider.weekend"),
      left: t("slider.weekendLeft"),
      right: t("slider.weekendRight"),
    },
  ] as const;

  return (
    <View className="gap-y-4">
      {traits.map((trait) => (
        <BarScale20
          key={trait.key}
          label={trait.label}
          left={trait.left}
          right={trait.right}
          value={dbToBars(values[trait.key] ?? 50)}
          onChange={(v) => onChange(trait.key, barsToDb(v))}
        />
      ))}
    </View>
  );
}

function BarScale20({
  label,
  left,
  right,
  value,
  onChange,
}: {
  label: string;
  left: string;
  right: string;
  value: number;
  onChange: (v: number) => void;
}) {
  return (
    <View className="my-1">
      <View className="flex-row justify-between items-center mb-1.5 gap-2">
        <Text className="text-[11px] text-zinc-500 flex-shrink" numberOfLines={1}>
          {left}
        </Text>
        <Text className="text-xs font-semibold text-zinc-200" numberOfLines={1}>
          {label}
        </Text>
        <Text className="text-[11px] text-zinc-500 flex-shrink text-right" numberOfLines={1}>
          {right}
        </Text>
      </View>
      <View className="flex-row items-center gap-[2px]">
        {Array.from({ length: 20 }, (_, i) => (
          <Pressable
            key={i}
            onPress={() => onChange(i)}
            className={`h-9 flex-1 rounded-[2px] border border-zinc-800 ${
              i <= value ? "bg-violet-600" : "bg-zinc-800/80"
            }`}
          />
        ))}
      </View>
    </View>
  );
}
