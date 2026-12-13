import React, { useState } from "react";
import { View, Text, Modal, Pressable, ScrollView } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ShieldCheck, FileText, Lock, X } from "lucide-react-native";
import { useI18n } from "../i18n";

export type LegalTab = "kvkk" | "privacy" | "terms";

type Props = {
  visible: boolean;
  initialTab?: LegalTab;
  onClose: () => void;
};

export function LegalKvkkModal({ visible, initialTab = "kvkk", onClose }: Props) {
  const { lang, t } = useI18n();
  const [activeTab, setActiveTab] = useState<LegalTab>(initialTab);
  const isTr = lang === "tr";

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView edges={["top", "bottom"]} style={{ flex: 1, backgroundColor: "#09090b" }}>
        {/* Header */}
        <View className="flex-row items-center justify-between px-5 py-4 border-b border-zinc-900">
          <View className="flex-row items-center gap-2.5 flex-1 pr-2">
            <View className="h-9 w-9 rounded-xl bg-pink-500/15 border border-pink-500/35 items-center justify-center">
              <ShieldCheck size={18} color="#FF007F" />
            </View>
            <Text className="text-base font-black text-white" numberOfLines={1}>
              {isTr ? "KVKK, Gizlilik & Koşullar" : "Privacy, KVKK & Terms"}
            </Text>
          </View>
          <Pressable
            onPress={onClose}
            className="h-9 w-9 items-center justify-center rounded-full bg-zinc-900"
          >
            <X size={18} color="#ffffff" />
          </Pressable>
        </View>

        {/* Tabs */}
        <View className="flex-row gap-2 px-4 py-3 border-b border-zinc-900">
          {(
            [
              { key: "kvkk", label: isTr ? "KVKK Aydınlatma" : "Data Protection", icon: ShieldCheck },
              { key: "privacy", label: isTr ? "Gizlilik" : "Privacy", icon: Lock },
              { key: "terms", label: isTr ? "Koşullar (18+)" : "Terms (18+)", icon: FileText },
            ] as const
          ).map((item) => {
            const active = activeTab === item.key;
            return (
              <Pressable
                key={item.key}
                onPress={() => setActiveTab(item.key)}
                className={`flex-1 py-2 px-2.5 rounded-xl border items-center ${
                  active
                    ? "bg-[#FF007F]/20 border-[#FF007F]"
                    : "bg-zinc-900 border-zinc-800"
                }`}
              >
                <Text
                  className={`text-xs font-bold ${active ? "text-pink-200" : "text-zinc-400"}`}
                  numberOfLines={1}
                >
                  {item.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 48, gap: 16 }}>
          {activeTab === "kvkk" ? (
            isTr ? (
              <>
                <Text className="text-base font-black text-white">
                  6698 Sayılı KVKK Aydınlatma Metni
                </Text>
                <Text className="text-xs leading-6 text-zinc-300">
                  Dambull olarak kişisel verilerinizin güvenliğine en üst düzeyde önem veriyoruz.
                  6698 sayılı Kişisel Verilerin Korunması Kanunu (KVKK) kapsamında veri sorumlusu
                  sıfatıyla işlenen verileriniz ve haklarınız aşağıda özetlenmiştir:
                </Text>
                <Section
                  title="1. İşlenen Kişisel Veriler"
                  body="Kimlik ve hesap bilgileri (ad, doğum tarihi, cinsiyet, e-posta), profil bilgileri (biyografi, fotoğraflar, ilgi alanları, kişilik ölçeği), konum izni vermeniz halinde yaklaşık konum bilgisi ve uygulama içi mesajlaşma/etkinlik kayıtları."
                />
                <Section
                  title="2. İşleme Amaçları"
                  body="Yakınınızdaki profilleri ve harita emojilerini göstermek, tercihlerinize (yaş, mesafe, boy, cinsiyet) göre eşleşme sunmak, güvenli sohbet ve topluluk moderasyonu sağlamak."
                />
                <Section
                  title="3. Konum Gizliliği"
                  body="Konum izni tamamen isteğe bağlıdır. Haritada gösterilme seçeneğini Ayarlar ekranından tek dokunuşla kapatabilirsiniz. Tam ev adresiniz hiçbir kullanıcıya gösterilmez."
                />
                <Section
                  title="4. KVKK Madde 11 Haklarınız & Hesap Silme"
                  body="Verilerinize erişme, düzeltme ve silme hakkına sahipsiniz. Ayarlar → Hesabımı Kalıcı Sil adımıyla profilinizi, fotoğraflarınızı ve tüm mesajlarınızı dilediğiniz an kalıcı olarak silebilirsiniz."
                />
              </>
            ) : (
              <>
                <Text className="text-base font-black text-white">
                  Data Protection & KVKK / GDPR Notice
                </Text>
                <Section
                  title="1. Data We Process"
                  body="Account basics (name, birth date, gender, email), profile details (bio, photos, interests, personality scale), approximate location only with your permission, and in-app chat/map emoji interactions."
                />
                <Section
                  title="2. Location Privacy"
                  body="Location permission is optional. You can hide yourself from the map at any time in Settings. Exact street addresses are never disclosed."
                />
                <Section
                  title="3. Your Rights & Permanent Deletion"
                  body="You have full rights to access, update, or permanently delete your account and all photos/messages directly inside Settings → Delete My Account."
                />
              </>
            )
          ) : activeTab === "privacy" ? (
            isTr ? (
              <>
                <Text className="text-base font-black text-white">Gizlilik Politikası</Text>
                <Section
                  title="Karşılıklı Okundu Bilgisi Gizliliği"
                  body="Ayarlar'dan Görüldü / Okundu Bilgisini kapattığınızda ne siz karşı tarafın okuma durumunu görebilirsiniz ne de karşı taraf sizinkini görebilir."
                />
                <Section
                  title="Görsel ve Veri Güvenliği"
                  body="Yüklenen fotoğraflar şifreli HTTPS bağlantısı üzerinden optimize edilerek saklanır. Verileriniz üçüncü parti reklam ağlarına satılmaz."
                />
                <Section
                  title="Engelleme & Şikayet"
                  body="Rahatsız edici herhangi bir profili tek dokunuşla engelleyebilir veya moderasyon ekibimize bildirebilirsiniz. Engellenen kullanıcılar sizi haritada, keşfette veya sohbette göremez."
                />
              </>
            ) : (
              <>
                <Text className="text-base font-black text-white">Privacy Policy</Text>
                <Section
                  title="Mutual Read Receipt Privacy"
                  body="When you disable Read Receipts in Settings, neither you nor the other person can see whether messages were read."
                />
                <Section
                  title="Media & Security"
                  body="Photos are uploaded over encrypted HTTPS and optimized for fast loading. We never sell your personal data to third-party ad brokers."
                />
                <Section
                  title="Blocking & Moderation"
                  body="You can block or report any user in one tap. Blocked accounts immediately lose visibility across Map, Discover, and Chat."
                />
              </>
            )
          ) : isTr ? (
            <>
              <Text className="text-base font-black text-white">
                Kullanım Koşulları & 18+ Topluluk Kuralları
              </Text>
              <Section
                title="1. 18 Yaş Sınırı"
                body="Dambull yalnızca 18 yaş ve üzeri yetişkinler içindir. 18 yaşından küçük kişilerin hesap oluşturması kesinlikle yasaktır."
              />
              <Section
                title="2. Saygılı İletişim & Anti-Taciz"
                body="Hakaret, nefret söylemi, sahte/taklit profil, spam, dolandırıcılık ve uygunsuz içerik paylaşımı hesabın kalıcı olarak askıya alınmasına neden olur."
              />
              <Section
                title="3. Gerçek Hayatta Güvenli Buluşma"
                body="İlk buluşmalarda halka açık mekanları tercih edin ve sohbet içindeki 'Güvenli Buluşma Kartı' özelliğini kullanarak güvendiğiniz bir yakınınıza konum/plan bilgisi paylaşın."
              />
            </>
          ) : (
            <>
              <Text className="text-base font-black text-white">
                Terms of Service & 18+ Community Guidelines
              </Text>
              <Section
                title="1. 18+ Age Requirement"
                body="Dambull is strictly for adults aged 18 and older. Underage accounts are strictly prohibited."
              />
              <Section
                title="2. Respectful Conduct"
                body="Harassment, hate speech, impersonation, spam, or explicit abuse will result in immediate account suspension."
              />
              <Section
                title="3. Real-World Safety"
                body="Always meet in public places first and use the in-chat Safe Date Check-In card to share your plan with a trusted friend."
              />
            </>
          )}
        </ScrollView>

        <View className="px-5 py-3 border-t border-zinc-900">
          <Pressable
            onPress={onClose}
            className="h-12 items-center justify-center rounded-2xl bg-[#FF007F] active:opacity-90"
          >
            <Text className="text-sm font-black text-white">{t("common.done")}</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    </Modal>
  );
}

function Section({ title, body }: { title: string; body: string }) {
  return (
    <View className="rounded-2xl border border-zinc-800/80 bg-zinc-900/60 p-4 gap-1.5">
      <Text className="text-sm font-bold text-white">{title}</Text>
      <Text className="text-xs leading-5 text-zinc-400">{body}</Text>
    </View>
  );
}
