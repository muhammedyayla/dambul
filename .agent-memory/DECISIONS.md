# Dambull — Mimari Kararlar & ASLA YAPMA Listesi (DECISIONS.md)

## Kesinleşmiş Mimari & Kütüphane Kararları
- **Web Haritası = Leaflet**: Metro bundler `maplibre-gl` v6 Web Worker (`maplibre-gl-worker.mjs`) yükleyemediği için web haritası (`DiscoveryMap.web.tsx`) `leaflet` + Carto Dark Matter raster tiles kullanır.
- **Native Harita = WebView + MapLibre GL v5**: Native iOS/Android haritası `DiscoveryMap.native.tsx` içinde `react-native-webview` üzerinden çalışır (`maxPitch: 55`, `minZoom: 1.4` sinematik uçuş için).
- **Sabit Koordinatlı Kümeleme**: `mapCluster.ts` hücre boyutunu yalnızca tam sayı zoom seviyesine kilitler ve `zoom >= 12` seviyesinde kullanıcıları tekil pin tutar (pan sırasında pinler kaymaz).
- **Kesişen Yollar = Gerçek Zaman-Mekan (PostgreSQL `user_location_history`) + Pil Dostu Arka Plan Takibi**: Sahte/fallback kesişim üretimi yoktur. Kesişim yalnızca `user_location_history` üzerinde bounding box + Haversine `<= 250m` + `±60 dk` penceresiyle kaydedilir. Native arka plan görevi `expo-app/src/lib/backgroundLocation.ts` (`TaskManager.defineTask`) kök `_layout.tsx` içinde import edilir.
- **Kazı Kazan = `Gesture.Pan` (`react-native-gesture-handler`) + `react-native-svg` `<Mask>` + `expo-haptics` + `react-native-reanimated`**: Kök `_layout.tsx` `GestureHandlerRootView` ile sarılıdır; ~%57 kazıma eşiğinde kalan folyo fade/scale ile açılır, kazıma sırasında üst `ScrollView` `scrollEnabled={!isScratching}` ile kilitlenir.
- **Global Yükleme Ekranı = `<AppLoader />`**: Proje genelinde düz `ActivityIndicator` kullanılmaz; tüm sayfa, harita, modal ve buton yüklemeleri `assets/icon.png` tabanlı Reanimated `<AppLoader />` bileşenini kullanır.
- **Spotify Kaldırıldı**: Spotify entegrasyonu ve müzik eşleşmesi tamamen projeden çıkarılmıştır; yeniden eklenmemelidir.
- **Yönetici Yetkisi = Yalnızca Kurucu Google Hesabı**: Şifre ile admin girişi kalıcı olarak kapalıdır (`403`). Yalnızca `muhammeddyayla@gmail.com` (`isOwnerAdminEmail`) otomatik `role = 'admin'` ve `is_verified = true` alır.
- **Admin Sohbet İzleme**: `messages` tablosu şifresiz saklandığından admin panelinde ayrı **Mesajlar** sekmesi üzerinden arama ve moderasyon desteklenir.
- **Tema & UI**: Koyu tema (`#09090b` zemin, `#FF007F` neon pembe ana vurgu, `#a78bfa` mor, `#38bdf8` mavi). Kişilik/Yaş/Boy seçimleri animasyonlu parmak kaydırmalı `AnimatedSlider` ile yapılır.

## ASLA YAPMA (Kritik Tuzaklar)
1. **MapLibre marker kök `div`'ine CSS `transform` animasyonu koyma**: MapLibre konumlandırmak için kök `div`'e inline `transform: translate(...)` uygular; animasyon bunu ezip marker'ı sol üst köşeye `(0,0)` kilitler. Animasyonu her zaman iç sarmalayıcıya (`.dm-cross-inner`, `.dm-landing-inner`) koy.
2. **Tailwind v3'te olmayan spacing sınıflarını kullanma**: Proje `tailwindcss@3.4` kullanır; `h-13`, `w-13`, `h-15`, `w-15` gibi tek sayılı sınıflar NativeWind tarafından yok sayılır ve avatar/buton boyutunu bozar. `h-12`/`h-14`/`h-16` veya açık `style={{ width, height }}` kullan.
3. **`appendPreferenceClauses` çağrısında `distanceSelectSql` kullanmıyorsan parametreyi unutma**: `SELECT` içinde `distanceSelectSql` yoksa mutlaka `{ applyDistance: false, includeDistanceSelect: false }` geç; yoksa Postgres `08P01` parametre sayısı hatası fırlatır.
4. **Onboarding veya Gender sonrası `UserContext` yenilemeden yönlendirme yapma**: `apiPatch("/api/users/me")` sonrası `setUser` + `await refreshUser({ silent: true })` çağırmadan `/(tabs)/map` ekranına geçme; aksi halde eski state yüzünden `/gender` sonsuz döngüsüne girer.
5. **Mobil yatay tab `ScrollView`'larına sabit yükseklik vermeyi unutma**: Flex sütun içinde `height` verilmeyen yatay `ScrollView` butonları üstten/alttan keser; dışına `height: 56..60, flexShrink: 0` kapsayıcı koy.
6. **Ably'yi key formatını doğrulamadan başlatma**: `process.env.ably_token` yalnızca `isValidAblyKey` geçerse kullanılmalı.
7. **Expo Router `unstable_settings` içinde `initialRouteName` kullanma**: `anchor: "(tabs)"` kullan.
8. **React Native 0.88 `StyleSheet.absoluteFillObject` kullanma**: Yeni üretilen RN 0.88 tiplerinde `absoluteFillObject` yoktur; açık `{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }` kullan.
9. **Eski `.agent/memory/` Flutter dokümanlarına göre kod yazma**: Gerçek proje Expo/React Native + Express/PostgreSQL'dir.
