import React, { useState } from "react";
import { View, Text, Modal, Pressable, Platform } from "react-native";
import { AppLoader } from "./AppLoader";
import { MapPin, ShieldCheck, X } from "lucide-react-native";
import * as Location from "expo-location";
import { apiPatch } from "../api";
import { useI18n } from "../i18n";
import type { SessionUser } from "../types";

type Props = {
  visible: boolean;
  onClose: () => void;
  onLocationUpdated: (coords: { lat: number; lng: number; city?: string | null }, updatedUser?: SessionUser) => void;
};

async function reverseGeocodeCity(lat: number, lng: number, lang: string): Promise<string | null> {
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&zoom=13&accept-language=${encodeURIComponent(lang)}`,
      { headers: { Accept: "application/json" } }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      address?: {
        suburb?: string;
        city_district?: string;
        town?: string;
        city?: string;
        province?: string;
      };
    };
    const a = data.address || {};
    const city = a.city || a.province || a.town;
    const district = a.city_district || a.suburb;
    if (city && district && city !== district) return `${city}, ${district}`;
    return city || district || null;
  } catch {
    return null;
  }
}

export function LocationPermissionModal({ visible, onClose, onLocationUpdated }: Props) {
  const { lang } = useI18n();
  const isTr = lang === "tr";
  const [requesting, setRequesting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleAllow = async () => {
    setRequesting(true);
    setErrorMsg(null);
    try {
      let lat: number | null = null;
      let lng: number | null = null;

      if (Platform.OS === "web") {
        if (typeof navigator === "undefined" || !navigator.geolocation) {
          throw new Error(
            isTr
              ? "Tarayıcınız konum servisini desteklemiyor."
              : "Your browser does not support geolocation."
          );
        }
        const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
          navigator.geolocation.getCurrentPosition(resolve, reject, {
            enableHighAccuracy: false,
            timeout: 10000,
            maximumAge: 60000,
          });
        });
        lat = pos.coords.latitude;
        lng = pos.coords.longitude;
      } else {
        const perm = await Location.requestForegroundPermissionsAsync();
        if (perm.status !== "granted") {
          setErrorMsg(
            isTr
              ? "Konum izni reddedildi. Cihaz ayarlarından dilediğiniz zaman açabilirsiniz."
              : "Location permission denied. You can enable it anytime in device settings."
          );
          setRequesting(false);
          return;
        }
        const pos = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
        });
        lat = pos.coords.latitude;
        lng = pos.coords.longitude;
      }

      if (lat != null && lng != null) {
        const city = await reverseGeocodeCity(lat, lng, lang);
        const body: Record<string, unknown> = { lat, lng };
        if (city) body.city = city;
        const updated = await apiPatch<SessionUser>("/api/users/me", body).catch(() => undefined);
        onLocationUpdated({ lat, lng, city }, updated);
        onClose();
      }
    } catch (err: any) {
      setErrorMsg(
        err?.message ||
          (isTr
            ? "Konum alınamadı. Lütfen konum servislerinizin açık olduğundan emin olun."
            : "Could not read location. Please make sure location services are enabled.")
      );
    } finally {
      setRequesting(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View className="flex-1 bg-black/75 items-center justify-center p-5">
        <View className="w-full max-w-sm rounded-3xl border border-zinc-800 bg-zinc-950 p-6">
          <Pressable
            onPress={onClose}
            className="absolute top-4 right-4 h-8 w-8 items-center justify-center rounded-full bg-zinc-900"
          >
            <X size={16} color="#a1a1aa" />
          </Pressable>

          <View className="items-center mb-4">
            <View className="h-16 w-16 rounded-full bg-pink-500/15 border border-pink-500/40 items-center justify-center mb-3">
              <MapPin size={30} color="#FF007F" />
            </View>
            <Text className="text-xl font-black text-white text-center">
              {isTr ? "Yakınındakileri Keşfet" : "Discover People Nearby"}
            </Text>
            <Text className="text-xs text-zinc-400 text-center mt-2 leading-5">
              {isTr
                ? "Haritadaki emojileri, mesafe filtresini ve çevrendeki insanları doğru gösterebilmemiz için konum iznine ihtiyacımız var."
                : "We use your approximate location to show nearby people, distance filters, and live map emojis around you."}
            </Text>
          </View>

          <View className="flex-row items-center gap-2.5 rounded-2xl border border-emerald-500/25 bg-emerald-950/20 px-3.5 py-3 mb-5">
            <ShieldCheck size={18} color="#34d399" />
            <Text className="text-[11px] text-emerald-200/90 flex-1 leading-4">
              {isTr
                ? "Tam adresin asla paylaşılmaz. İstediğin an Ayarlar'dan haritada görünürlüğü kapatabilirsin."
                : "Your exact address is never shared. You can hide yourself on the map anytime in Settings."}
            </Text>
          </View>

          {errorMsg ? (
            <Text className="text-xs text-rose-400 text-center mb-3">{errorMsg}</Text>
          ) : null}

          <Pressable
            onPress={() => void handleAllow()}
            disabled={requesting}
            className="h-12 items-center justify-center rounded-2xl bg-[#FF007F] active:opacity-90"
          >
            {requesting ? (
              <AppLoader size="xs" accentColor="#ffffff" />
            ) : (
              <Text className="text-sm font-black text-white">
                {isTr ? "Konuma İzin Ver" : "Allow Location"}
              </Text>
            )}
          </Pressable>

          <Pressable onPress={onClose} className="mt-3 py-2 items-center">
            <Text className="text-xs font-semibold text-zinc-500">
              {isTr ? "Şimdilik Geç" : "Not Now"}
            </Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}
