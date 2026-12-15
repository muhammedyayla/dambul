# Dambull — Canlı Proje Durumu (STATE.md)
_Son güncelleme: 2026-12-15_

## Çalışan Ana Özellikler
- **Kimlik Doğrulama**: Google OAuth 2.0 (web cookie + mobil deep-link JWT Bearer), dev ortamında `/api/auth/dev-login`. Kurucu süper admin: `muhammeddyayla@gmail.com` (`role: 'admin'`, `is_verified: true` otomatik garanti).
- **3 Adımlı Modern Onboarding**:
  1. Temel profil (fotoğraf, ad, cinsiyet, tercih, şehir + animasyonlu kaydırmalı Yaş & Boy slider'ları).
  2. Biyografi + renkli, parmakla kaydırılabilen animasyonlu 6'lı Kişilik Ölçeği (`AnimatedSlider`).
  3. Profil detayları (ne arıyorsun, burç, MBTI, alışkanlıklar, eğitim, iletişim, evcil hayvan, yaşam tarzı).
  - 1. adımdan sonra "Hızlı Başla / Sonra Tamamla" destekli; eksik adımlar için `ProfileCompletionBanner` gösterilir.
- **Keşif Haritası & Sinematik Konum Uçuşu**:
  - Web: Leaflet + Carto Dark Matter (`DiscoveryMap.web.tsx`). Native: WebView + MapLibre GL v5 (`DiscoveryMap.native.tsx`).
  - Sabit tam sayı zoom ızgaralı kümeleme (`mapCluster.ts`); harita kaydırılırken kullanıcı pinleri yer değiştirmez.
  - **"Şu Anki Konumuma Gel" Sinematik Uçuşu (`cinematicFlyToLocation` + `MapFlightOverlay`)**: 1) Dünya görünümüne uzaklaşma + dönüş (bearing/pitch), 2) Rotaya göre açılanmış animasyonlu uçak + neon jet izi, 3) Uçak fade-out + kullanıcı konum pininde 3 halkalı radar/pulse. Yakın konumda kısa/seri varyant.
  - Haritada neon pembe-turuncu **"✕"** kesişim marker'ları (tıklanınca mahalle detayı, kesişim noktaları ve `/api/crossings/:id/connect` ile doğrudan eşleşme/sohbet).
- **Kesişen Yollar (Crossed Paths — Production)**:
  - `app.json`: iOS `NSLocationAlwaysAndWhenInUseUsageDescription`, `UIBackgroundModes: ["location"]`; Android `ACCESS_BACKGROUND_LOCATION`, `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_LOCATION` ve `expo-location` plugin arka plan ayarları.
  - Pil dostu arka plan takibi (`expo-app/src/lib/backgroundLocation.ts`): `expo-task-manager` + `expo-location` (`distanceInterval: 150m`, `deferredUpdatesInterval: 5 dk`, `timeInterval: 2 dk`, `pausesUpdatesAutomatically: true`, Android foreground service).
  - Backend: Gerçek `user_location_history` tablosu (7 gün saklama), `/api/location/ping` tekli + toplu (`points[]`) kayıt, PostgreSQL bounding box + Haversine (`<= 250m`) + zaman penceresi (`±60 dk`) gerçek kesişim sorgusu (sahte fallback yok).
  - Eşleşme & sohbet: `POST /api/crossings/:crossingId/connect` gerçek `likes` + `chat_threads` + `messages` tablolarına bağlı.
- **Vibe & Emoji Sohbet**: Haritaya canlı emoji vibe bırakma, vibe bazlı grup sohbeti (Ably varsa realtime, yoksa polling/REST).
- **Swipe & Kararlar**: Kart kaydırma, ücretsiz geri alma (Free Undo), geçmiş kararlar ekranı (`/decisions`).
- **Sohbet & Bildirimler**: 1-1 sohbet, okundu bilgisi, nazik kapanış (anti-ghosting), okunmamış rozeti, el sallama (`/api/wave`).
- **Dambull Özel (Pulse Hub)**:
  - **Günlük Kazı Kazan (`/scratch`)**: `react-native-gesture-handler` (`Gesture.Pan`) + `react-native-svg` `<Mask>` metalik altın folyo gerçek zamanlı kazıma + throttled `expo-haptics` + ~%57 kazındığında Reanimated fade/scale açılma + anında eşleşme & sohbet.
  - **Kör Vibe (`/blind-vibe`)**: Fotoğraf blurlu Q&A eşleşmesi; kilidi açınca sohbet başlar (telefon/tablet/web responsive).
  - **Şu An Müsait (Free Now)**: 2 saatlik anlık buluşma modu.
- **Global Markalı Yükleyici (`<AppLoader />`)**: Uygulama geneli tüm sayfa, harita, modal ve buton yüklemeleri `assets/icon.png` + Reanimated nefes alma & dönen neon halka bileşenini kullanır (düz `ActivityIndicator` yok).
- **Admin Paneli (`/admin`)**: Yalnızca `muhammeddyayla@gmail.com`. Sekmeler: Genel Bakış (KPI + demografi), Kullanıcılar, Mesajlar, Özellikler, Vibe'lar, Şikayetler, Ayarlar.

## Veritabanı Tabloları (PostgreSQL / Neon — `server/db.ts`)
`users`, `user_profiles`, `user_photos`, `likes`, `chat_threads`, `messages`, `notifications`, `vibe_posts`, `vibe_messages`, `reports`, `blocks`, `app_settings`, `path_crossings`, `user_location_history`, `daily_scratches`, `blind_vibe_answers`.

## Bilinen Eksikler / Ortam Bağımlılıkları
- **Arka Plan Konum (Fiziksel Cihaz)**: Kod ve `app.json` hazır; Expo Go yerine **EAS Build / Development Build** (`npx eas build`) gerekir ve App Store / Play Store incelemesinde arka plan konum kullanım açıklaması/videosu sunulmalıdır.
- **Ably Realtime**: `.env`'de geçerli `ably_token` (`appId.keyId:secret`) yoksa sunucu sessizce REST moduna düşer (`isValidAblyKey`).
- **Push Bildirimleri**: Expo Push Notifications (FCM/APNs) henüz entegre değil; bildirimler uygulama içi `/api/notifications` üzerinden çalışır.

## Son Doğrulama Durumu
- `npm run typecheck` (`server` + `expo-app`): **0 hata** (2026-12-15).
