# Dambull — Dosya Haritası (FILE_MAP.md)

## Backend (`server/`)
- **Ana API Sunucusu (Auth + OAuth Code Exchange, Users, Map, Swipe + Spark Note, Chat + Spark Sync + Date Blueprint, Vibe, Crossings, Scratch + Preview Photo, Blind Vibe, Free Now, Photos)**: `server/index.ts`
- **Güvenlik Katmanı (UUID/URL/Magic-Byte doğrulama, HMAC OAuth state, Tek Kullanımlık Code Store, Rate Limiter, Security Headers, Fuzzing, Block/Ban Kontrolü, Admin Audit Log)**: `server/security.ts`
- **Admin API (Stats + Demografi, Users + Photo Cleanup, Messages Viewer, Vibes, Reports, Settings, Broadcast, Audit Logs, Dummy Seed)**: `server/adminRoutes.ts`
- **PostgreSQL Pool, Şema & Migration (`token_version`, `likes.note`, `chat_threads.closed_at`, `admin_audit_logs`, `chat_spark_games`, `date_proposals` dahil), Süper Admin & Seed Backfill**: `server/db.ts`
- **Dummy Veri Üretici / Temizleyici**: `server/seedData.ts`, `server/seed.ts`
- **Ortam Değişkeni Şablonu (JWT/Session/CORS/Google/Cloudinary dahil)**: `.example_env`

## Expo Router Ekranları (`expo-app/app/`)
- **Kök Layout (`GestureHandlerRootView` + Background Location Task kaydı) & Stack Tanımları**: `expo-app/app/_layout.tsx`
- **Açılış & Auth Yönlendirme**: `expo-app/app/index.tsx`
- **Giriş & OAuth Code Exchange Callback**: `expo-app/app/login.tsx`, `expo-app/app/auth.tsx`
- **3 Adımlı Profil Kurulumu (Onboarding)**: `expo-app/app/onboarding.tsx`
- **Eksik Cinsiyet Tamamlama**: `expo-app/app/gender.tsx`
- **Animasyonlu Alt Sekme Düzeni (Map, Swipe, Pulse, Chat, Notifications)**: `expo-app/app/(tabs)/_layout.tsx`
- **Harita & Yakındakiler + Sinematik Uçuş + Kesişim "✕" Detay Modalı**: `expo-app/app/(tabs)/map.tsx`
- **Keşfet — 3D Sayfa Çevirme Swipe + Free Undo + Kıvılcım Notu (Spark Note)**: `expo-app/app/(tabs)/swipe.tsx`
- **Dambull Özel Hub (Pulse + Free Now + Spark Sync/Date Blueprint Tanıtımı)**: `expo-app/app/(tabs)/pulse.tsx`
- **Sohbet Listesi & Birebir Sohbet (Kıvılcım Düellosu + Buluşma Planlayıcı dahil)**: `expo-app/app/(tabs)/chat.tsx`, `expo-app/app/chat/[threadId].tsx`
- **Bildirimler (Animasyonlu)**: `expo-app/app/(tabs)/notifications.tsx`
- **Vibe Akışı & Vibe Detay**: `expo-app/app/(tabs)/vibe.tsx`, `expo-app/app/vibe/[postId].tsx`
- **Dev Fotoğraflı Günlük Kazı Kazan (`Gesture.Pan` + SVG Mask + 3D Tilt + Shimmer + Konfeti)**: `expo-app/app/scratch.tsx`
- **Kör Vibe (Blurlu Q&A, Animasyonlu)**: `expo-app/app/blind-vibe.tsx`
- **Kesişen Yollar Listesi, Arka Plan Takip Kontrolü & Mahalle Geçmişi**: `expo-app/app/crossings.tsx`
- **Profil Detay Sayfası (Vibe % Başlık + Akıcı Scroll)**: `expo-app/app/profile/[userId].tsx`
- **Ayarlar & Profil Düzenleme**: `expo-app/app/settings.tsx`
- **Geçmiş Kararlar (Animasyonlu)**: `expo-app/app/decisions.tsx`
- **Admin Kontrol Paneli (Güvenli Logout & URI Encoding dahil)**: `expo-app/app/admin.tsx`

## Paylaşılan Bileşenler & Yardımcılar (`expo-app/src/`)
- **API İstemcisi (Release HTTPS Korumalı), Token & Güvenli Upload (MIME/5MB)**: `expo-app/src/api.ts`, `expo-app/src/auth.ts`, `expo-app/src/upload.ts`, `expo-app/src/types.ts`
- **Global Kullanıcı & Toast Context**: `expo-app/src/context/UserContext.tsx`
- **Pil Dostu Arka Plan Konum Görevi**: `expo-app/src/lib/backgroundLocation.ts`
- **Çoklu Dil (TR / EN)**: `expo-app/src/i18n/index.tsx`, `expo-app/src/i18n/translations.ts`, `expo-app/src/i18n/profileOptionTranslations.ts`
- **Profil Seçenek Sabitleri**: `expo-app/src/constants/profileOptions.ts`
- **Harita Bileşenleri (XSS/DOM & WebView Sertleştirilmiş) & Sinematik Uçuş Katmanı**: `expo-app/src/components/DiscoveryMap.web.tsx`, `expo-app/src/components/DiscoveryMap.native.tsx`, `expo-app/src/components/DiscoveryMap.types.ts`, `expo-app/src/components/MapFlightOverlay.tsx`
- **Global Markalı Yükleyici & Reanimated Hareket Primitifleri**: `expo-app/src/components/AppLoader.tsx`, `expo-app/src/components/MotionPrimitives.tsx`
- **Sabit Izgara Harita Kümeleme**: `expo-app/src/lib/mapCluster.ts`
- **Görsel URL Optimizasyonu, Zaman, Kimya/Burç/Vibe Uyumu Motoru**: `expo-app/src/lib/imageUrl.ts`, `expo-app/src/lib/time.ts`, `expo-app/src/lib/vibeCompatibility.ts`, `expo-app/src/lib/openProfile.ts`
- **Özgün Sohbet Özellikleri (Kıvılcım Düellosu & Buluşma Planlayıcı)**: `expo-app/src/components/SparkSyncModal.tsx`, `expo-app/src/components/DateBlueprintModal.tsx`
- **Animasyonlu Kaydırıcı & Kişilik Ölçeği**: `expo-app/src/components/AnimatedSlider.tsx`, `expo-app/src/components/PersonalitySliders.tsx`
- **Profil Tamamlama Banner'ı**: `expo-app/src/components/ProfileCompletionBanner.tsx`
- **Profil Detay (Temiz Foto Galeri + Kimya Laboratuvarı), Çift Katmanlı Radar & Modallar**: `expo-app/src/components/ProfileDetailView.tsx`, `expo-app/src/components/VibeRadarChart.tsx`, `expo-app/src/components/PhotoManagerModal.tsx`, `expo-app/src/components/LocationPermissionModal.tsx`, `expo-app/src/components/EmojiChatModal.tsx`, `expo-app/src/components/ErrorBoundary.tsx`
