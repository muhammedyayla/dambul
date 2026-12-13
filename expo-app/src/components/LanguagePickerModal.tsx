import React from "react";
import { View, Text, Pressable, Modal, ScrollView } from "react-native";
import { Check, Globe, X } from "lucide-react-native";
import { SUPPORTED_LANGUAGES, useI18n, type LangCode } from "../i18n";

export function LanguagePickerModal({
  visible,
  onClose,
}: {
  visible: boolean;
  onClose: () => void;
}) {
  const { lang, setLang, t } = useI18n();

  const handleSelect = async (code: LangCode) => {
    await setLang(code);
    onClose();
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable
        onPress={onClose}
        style={{
          flex: 1,
          backgroundColor: "rgba(0,0,0,0.72)",
          justifyContent: "center",
          alignItems: "center",
          padding: 20,
        }}
      >
        <Pressable
          onPress={(e) => e.stopPropagation()}
          style={{
            width: "100%",
            maxWidth: 400,
            maxHeight: "82%",
            backgroundColor: "#141419",
            borderRadius: 24,
            borderWidth: 1,
            borderColor: "#272732",
            padding: 20,
          }}
        >
          <View className="flex-row items-center justify-between mb-4">
            <View className="flex-row items-center gap-2.5">
              <Globe size={20} color="#FF007F" />
              <Text className="text-lg font-black text-white">{t("common.language")}</Text>
            </View>
            <Pressable
              onPress={onClose}
              className="h-9 w-9 items-center justify-center rounded-full bg-zinc-900"
            >
              <X size={18} color="#a1a1aa" />
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={{ gap: 8 }} showsVerticalScrollIndicator={false}>
            {SUPPORTED_LANGUAGES.map((item) => {
              const selected = item.code === lang;
              return (
                <Pressable
                  key={item.code}
                  onPress={() => void handleSelect(item.code)}
                  className={`flex-row items-center justify-between px-4 py-3 rounded-2xl border ${
                    selected
                      ? "border-[#FF007F] bg-[#FF007F]/15"
                      : "border-zinc-800 bg-zinc-900/70 active:bg-zinc-800"
                  }`}
                >
                  <View className="flex-row items-center gap-3">
                    <Text style={{ fontSize: 22 }}>{item.flag}</Text>
                    <View>
                      <Text className="text-sm font-bold text-white">{item.nativeName}</Text>
                      <Text className="text-[11px] text-zinc-400">{item.label}</Text>
                    </View>
                  </View>
                  {selected ? <Check size={18} color="#FF007F" strokeWidth={3} /> : null}
                </Pressable>
              );
            })}
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
