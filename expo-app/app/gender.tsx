import React, { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { AppLoader } from "../src/components/AppLoader";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Check } from "lucide-react-native";
import { apiPatch } from "../src/api";
import { useI18n } from "../src/i18n";
import { useUser } from "../src/context/UserContext";

export default function GenderScreen() {
  const router = useRouter();
  const { t } = useI18n();
  const { setUser, refreshUser } = useUser();
  const [gender, setGender] = useState<"female" | "male" | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    if (!gender || saving) return;
    setSaving(true);
    setError(null);
    try {
      await apiPatch("/api/users/me", { gender });
      setUser((prev) => (prev ? { ...prev, gender } : prev));
      await refreshUser({ silent: true });
      router.replace("/(tabs)/map");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Cinsiyet kaydedilemedi. Tekrar deneyin.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView className="flex-1 justify-center bg-zinc-950 px-6">
      <View className="w-full max-w-sm self-center">
        <Text className="text-3xl font-black text-white">{t("gender.title")}</Text>
        <Text className="mt-2 text-sm leading-6 text-zinc-400">
          {t("gender.subtitle")}
        </Text>

        <View className="mt-8 gap-3">
          {([
            { label: t("gender.female"), value: "female" },
            { label: t("gender.male"), value: "male" },
          ] as const).map((option) => (
            <Pressable
              key={option.value}
              onPress={() => setGender(option.value)}
              className={`h-14 flex-row items-center justify-between rounded-2xl border px-5 ${
                gender === option.value
                  ? "border-violet-500 bg-violet-600/20"
                  : "border-zinc-800 bg-zinc-900"
              }`}
            >
              <Text
                className={`text-base font-semibold ${
                  gender === option.value ? "text-violet-300" : "text-zinc-300"
                }`}
              >
                {option.label}
              </Text>
              {gender === option.value ? <Check size={20} color="#c4b5fd" /> : null}
            </Pressable>
          ))}
        </View>

        {error ? <Text className="mt-4 text-sm text-rose-400">{error}</Text> : null}

        <Pressable
          onPress={() => void save()}
          disabled={!gender || saving}
          className={`mt-6 h-14 items-center justify-center rounded-2xl ${
            gender && !saving ? "bg-violet-600 active:bg-violet-700" : "bg-zinc-800"
          }`}
        >
          {saving ? (
            <AppLoader size="xs" accentColor="#c4b5fd" />
          ) : (
            <Text className="text-base font-bold text-white">{t("gender.continue")}</Text>
          )}
        </Pressable>
      </View>
    </SafeAreaView>
  );
}
