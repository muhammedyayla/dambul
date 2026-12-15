# Dambull — Dosya Haritası (FILE_MAP.md)

## Backend (`server/`)
- **Ana API Sunucusu (Auth, Users, Map, Swipe, Chat, Vibe, Crossings + Location History, Scratch, Blind Vibe, Free Now, Photos)**: `server/index.ts`
- **Admin API (Stats + Demografi, Users, Messages Viewer, Vibes, Reports, Settings, Broadcast, Dummy Seed)**: `server/adminRoutes.ts`
- **PostgreSQL Pool, Şema & Migration (`user_location_history` dahil, eski Spotify kolon temizliği), Süper Admin & Seed Backfill**: `server/db.ts`
- **Dummy Veri Üretici / Temizleyici**: `server/seedData.ts`, `server/seed.ts`
- **Ortam Değişkeni Şablonu**: `.example_env`

## Expo Router Ekranları (`expo-app/app/`)
- **Kök Layout (`GestureHandlerRootView` + Background Location Task kaydı) & Stack Tanımları**: `expo-app/app/_layout.tsx`
- **Açılış & Auth Yönlendirme**: `expo-app/app/index.tsx`
- **Giriş & OAuth Callback**: `expo-app/app/login.tsx`, `expo-app/app/auth.tsx`
- **3 Adımlı Profil Kurulumu (Onboarding)**: `expo-app/app/onboarding.tsx`
- **Eksik Cinsiyet Tamamlama**: `expo-app/app/gender.tsx`
- **Alt Sekme Düzeni (Map, Swipe, Pulse, Chat, Notifications)**: `expo-app/app/(tabs)/_layout.tsx`
- **Harita & Yakındakiler + Sinematik Uçuş + Kesişim "✕" Detay Modalı**: `expo-app/app/(tabs)/map.tsx`
- **Kart Kaydırma (Swipe + Free Undo)**: `expo-app/app/(tabs)/swipe.tsx`
- **Dambull Özel Hub (Pulse + Free Now)**: `expo-app/app/(tabs)/pulse.tsx`
- **Sohbet Listesi & Birebir Sohbet**: `expo-app/app/(tabs)/chat.tsx`, `expo-app/app/chat/[threadId].tsx`
- **Bildirimler**: `expo-app/app/(tabs)/notifications.tsx`
- **Vibe Akışı & Vibe Detay**: `expo-app/app/(tabs)/vibe.tsx`, `expo-app/app/vibe/[postId].tsx`
- **Günlük Kazı Kazan (`Gesture.Pan` + SVG Mask + Haptics + Reanimated)**: `expo-app/app/scratch.tsx`
- **Kör Vibe (Blurlu Q&A)**: `expo-app/app/blind-vibe.tsx`
- **Kesişen Yollar Listesi, Arka Plan Takip Kontrolü & Mahalle Geçmişi**: `expo-app/app/crossings.tsx`
- **Profil Detay Sayfası**: `expo-app/app/profile/[userId].tsx`
- **Ayarlar & Profil Düzenleme**: `expo-app/app/settings.tsx`
- **Geçmiş Kararlar**: `expo-app/app/decisions.tsx`
- **Admin Kontrol Paneli (Demografi + Mesaj İzleme dahil)**: `expo-app/app/admin.tsx`

## Paylaşılan Bileşenler & Yardımcılar (`expo-app/src/`)
- **API İstemcisi, Token & Upload**: `expo-app/src/api.ts`, `expo-app/src/auth.ts`, `expo-app/src/upload.ts`, `expo-app/src/types.ts`
- **Global Kullanıcı & Toast Context**: `expo-app/src/context/UserContext.tsx`
- **Pil Dostu Arka Plan Konum Görevi (`expo-task-manager` + `expo-location`)**: `expo-app/src/lib/backgroundLocation.ts`
- **Çoklu Dil (TR / EN)**: `expo-app/src/i18n/index.tsx`, `expo-app/src/i18n/translations.ts`, `expo-app/src/i18n/profileOptionTranslations.ts`
- **Profil Seçenek Sabitleri**: `expo-app/src/constants/profileOptions.ts`
- **Harita Bileşenleri & Sinematik Uçuş Katmanı**: `expo-app/src/components/DiscoveryMap.web.tsx`, `expo-app/src/components/DiscoveryMap.native.tsx`, `expo-app/src/components/DiscoveryMap.types.ts`, `expo-app/src/components/MapFlightOverlay.tsx`
- **Global Markalı Yükleyici (`assets/icon.png` + Reanimated)**: `expo-app/src/components/AppLoader.tsx`
- **Sabit Izgara Harita Kümeleme**: `expo-app/src/lib/mapCluster.ts`
- **Görsel URL Optimizasyonu, Zaman, Vibe Uyumu**: `expo-app/src/lib/imageUrl.ts`, `expo-app/src/lib/time.ts`, `expo-app/src/lib/vibeCompatibility.ts`, `expo-app/src/lib/openProfile.ts`
- **Animasyonlu Kaydırıcı & Kişilik Ölçeği**: `expo-app/src/components/AnimatedSlider.tsx`, `expo-app/src/components/PersonalitySliders.tsx`
- **Profil Tamamlama Banner'ı**: `expo-app/src/components/ProfileCompletionBanner.tsx`
- **Profil Detay, Fotoğraf, Konum, Emoji Sohbet & Diğer Modallar**: `expo-app/src/components/ProfileDetailView.tsx`, `expo-app/src/components/PhotoManagerModal.tsx`, `expo-app/src/components/LocationPermissionModal.tsx`, `expo-app/src/components/EmojiChatModal.tsx`, `expo-app/src/components/VibeRadarChart.tsx`, `expo-app/src/components/ErrorBoundary.tsx`
