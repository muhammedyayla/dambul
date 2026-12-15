# Dambull — Mimari Kararlar & ASLA YAPMA Listesi (DECISIONS.md)

## Kesinleşmiş Mimari & Kütüphane Kararları
- **Web Haritası = Leaflet**: Metro bundler `maplibre-gl` v6 Web Worker yükleyemediği için web haritası (`DiscoveryMap.web.tsx`) `leaflet` + Carto Dark Matter raster tiles kullanır; tüm HTML/URL çıktıları `escapeHtml` + `safeImageUrl` ile temizlenir.
- **Native Harita = WebView + MapLibre GL v5 (Zero-`innerHTML`)**: Native harita (`DiscoveryMap.native.tsx`) kullanıcı verilerini asla `innerHTML` içine koymaz (`document.createElement` + `textContent` + `safeImgUrl`), `allowFileAccess={false}` ve `onShouldStartLoadWithRequest` ile harici navigasyonu engeller.
- **Keşfet (Swipe) = `Gesture.Pan()` + Reanimated 4 3D Sayfa Çevirme**: `PanResponder` + RN `Animated` kullanılmaz; yatay kaydırma `.activeOffsetX([-18, 18]).failOffsetY([-16, 16])` ile dikey profil kaydırmasından ayrıştırılır.
- **Kazı Kazan = Ayrı Flex Kazıma Sahnesi + Gerçek Profil Fotoğrafı**: Kazıma (`!revealed`) aşaması dış `ScrollView` içine sarılmaz (scroll çakışması sıfır); gerçek profil fotoğrafı (`hint.preview_photo`) doğrudan SVG `<Mask>` folyo altında yer alır. Açılmış kart ayrı `ScrollView style={{ flex: 1 }}` içindedir ve dev fotoğraf `<Pressable>` ile sarılmaz.
- **Güvenlik Mimarisi (`server/security.ts`)**: Sıfır harici bağımlılıkla HMAC-SHA256 OAuth `state`, 90 sn tek kullanımlık `?code=` -> `POST /api/auth/exchange`, HS256 JWT + `token_version` iptali, magic-byte (JPEG/PNG/WebP) upload, `dambull/${uid}/${uuid}` / `local/${uid}/${uuid}.${ext}` sahiplik bağlama, katmanlı sliding-window rate limiting, scoped Ably `capability`, harita koordinat fuzzing ve `isBlockedOrBanned` tüm etkileşim uçlarında zorunludur.
- **Özgün Sohbet Özellikleri**: İki taraflı kör **Kıvılcım Düellosu (`chat_spark_games`)** ve etkileşimli **Buluşma Planlayıcı (`date_proposals`)** sohbet akışına yerleşiktir; keşfette **Kıvılcım Notu (`likes.note`)** ve profilde **Çift Katmanlı Kimya Laboratuvarı (`VibeRadarChart` `compareWith`)** mevcuttur.
- **Sabit Koordinatlı Kümeleme & Gerçek Kesişen Yollar**: `mapCluster.ts` tam sayı zoom ızgarası kullanır; kesişimler `user_location_history` (250m, ±60 dk, 30 dk max backdate) ile hesaplanır.
- **Global Yükleme Ekranı = `<AppLoader />`**: Proje genelinde düz `ActivityIndicator` kullanılmaz.
- **Spotify Kaldırıldı**: Yeniden eklenmemelidir.
- **Yönetici Yetkisi = Yalnızca Kurucu Google Hesabı**: Şifre ile admin girişi kapalı (`403`); yalnızca `OWNER_ADMIN_EMAIL` (`muhammeddyayla@gmail.com`) admin yetkisi alır ve kritik işlemler `admin_audit_logs` tablosuna işlenir.
- **Tema & UI**: Koyu tema (`#09090b`, `#FF007F`, `#a78bfa`, `#38bdf8`, kazı kazan `#fbbf24`).

## ASLA YAPMA (Kritik Tuzaklar)
1. **`PanResponder.onPanResponderMove` içinde `Animated.event(..., { useNativeDriver: true })` kullanma**: Native RN'de `PanResponder.js:509` çökmesine yol açar; kaydırma için `react-native-gesture-handler` (`Gesture.Pan`) + Reanimated kullan.
2. **İstemciden gelen ham `public_id` veya URL ile dosya/Cloudinary silme yapma**: Path traversal ve cross-user IDOR oluşturur; her zaman `user_photos` sahipliğini ve `local/${uid}/` + `path.resolve` sınırını doğrula.
3. **OAuth callback'te doğrudan `?token=<JWT>` döndürme veya doğrulamasız redirect kabul etme**: Her zaman HMAC imzalı `state`, sıkı allowlist ve tek kullanımlık `?code=` -> `/api/auth/exchange` kullan.
4. **WebView/Leaflet marker oluştururken kullanıcı metin/URL'lerini `innerHTML` içine koyma**: `document.createElement`/`textContent` ve `safeImageUrl` kullan; MapLibre kök `div`'ine CSS `transform` animasyonu koyma (`.dm-cross-inner` / `.dm-landing-inner` kullan).
5. **Kazı Kazan kartını kazıma sırasında `ScrollView` içine veya açılmış dev fotoğrafı `<Pressable>` içine sarma**: Parmakla kazıma ve profil görüntüleme dönüşünde kaydırma/jest çakışmasına yol açar.
6. **Tailwind v3'te olmayan spacing sınıflarını (`h-13`, `w-13`, `h-15`, `w-15`) kullanma**: Çift sayılı sınıflar veya açık `style={{ width, height }}` kullan.
7. **`appendPreferenceClauses` çağrısında `distanceSelectSql` yoksa `{ applyDistance: false, includeDistanceSelect: false }` geçmeyi unutma** (Postgres `08P01` hatası).
8. **Onboarding veya Gender sonrası `UserContext` yenilemeden yönlendirme yapma** (`setUser` + `await refreshUser({ silent: true })`).
9. **Mobil yatay tab `ScrollView`'larına sabit yükseklik vermeyi unutma** (`height: 56..60, flexShrink: 0`) ve dikey `ProfileDetailView` `ScrollView`'unda `style={{ flex: 1 }}` eklemeyi unutma.
10. **React Native 0.88 `StyleSheet.absoluteFillObject` kullanma**: Açık `{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }` kullan.
11. **Ably'yi key formatı doğrulamadan veya `capability` kısıtı olmadan başlatma**.
12. **Expo Router `unstable_settings` içinde `initialRouteName` kullanma** (`anchor: "(tabs)"` kullan) ve eski `.agent/memory/` klasörüne bakma.
