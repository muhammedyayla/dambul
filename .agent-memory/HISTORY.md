# Dambull — Kısa İşlem Günlüğü (HISTORY.md)
_En yeni kayıt üstte tutulur, maksimum son 20 kayıt._

- **2026-12-15** — 5 Production Görevi Tamamlandı (Spotify Temizliği, Gerçek Kesişen Yollar, Kazı Kazan, Sinematik Harita Uçuşu, Global AppLoader):
  - **Spotify Tamamen Kaldırıldı**: `music-match.tsx` silindi; OAuth/sync/disconnect/music-matches route'ları, Onboarding 4. adımı, Pulse/Settings/Profile/Admin/Scratch/Crossings referansları, `.example_env` ve `user_profiles` Spotify kolonları (`DROP COLUMN IF EXISTS`) temizlendi.
  - **Kesişen Yollar Production**: `app.json` iOS/Android arka plan konum + foreground service izinleri, `src/lib/backgroundLocation.ts` (`expo-task-manager` + `expo-location` 150m/5 dk pil dostu görev), PostgreSQL `user_location_history` tablosu + bounding box / Haversine (`250m`, `±60 dk`) gerçek kesişim sorgusu ve `/api/crossings/:id/connect` (`likes` + `chat_threads`) eklendi; sahte fallback kaldırıldı.
  - **Kazı Kazan Yenilendi**: `Gesture.Pan` + `GestureDetector` (`react-native-gesture-handler`), quadratic Bézier SVG `<Mask>` metalik altın folyo, throttled `expo-haptics` ve ~%57 eşikte Reanimated fade/scale açılma animasyonu uygulandı.
  - **Harita Sinematik Konum Uçuşu**: `MapFlightOverlay.tsx` + `cinematicFlyToLocation` ile Web (Leaflet) ve Native (MapLibre GL v5) için 3 aşamalı dünya dönüşü → yönlü neon uçak & jet izi → iniş radar/pulse animasyonu (yakın mesafede kısa seri mod) eklendi.
  - **Global `<AppLoader />`**: `assets/icon.png` + Reanimated dönen neon halka & nefes alma animasyonlu `<AppLoader />` oluşturulup tüm `ActivityIndicator`, `BrandedLoader` ve `Skeleton` yüklemeleri (harita yüklemeleri dahil) değiştirildi; `BrandedLoader.tsx` ve `Skeleton.tsx` silindi.

- **2026-12-15** — Hafıza & Verimlilik Sistemi kuruldu:
  - Kök `AGENTS.md`, `.agent-memory/{STATE,FILE_MAP,DECISIONS,HISTORY}.md` ve `.antigravityignore` oluşturuldu.
  - Mevcut proje durumu (Expo 58 + Express 5 + Neon PG), 15 DB tablosu, tüm API/ekran yolları ve kritik bug önleme kuralları işlendi.
  - Önceki tur tamamlananlar: SQL `08P01` fix (`scratch`/`blind-vibe`), Leaflet web harita geçişi, harita "✕" kesişim konumu & sabit zoom kümeleme, SVG mask parmak kaydırmalı Kazı Kazan, gerçek Spotify OAuth 2.0 + canlı parça kesişimi, 4 adımlı animasyonlu Onboarding + `ProfileCompletionBanner`, Admin paneli demografi & şifresiz Mesajlar sekmesi + tab kırpılma fix, uygulama geneli invalid Tailwind (`h-13`/`h-15`) responsive temizliği.
