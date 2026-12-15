# Dambull — Canlı Proje Durumu (STATE.md)
_Son güncelleme: 2026-12-16_

## Çalışan Ana Özellikler
- **Kimlik Doğrulama & Güvenlik Sertleştirmesi (`server/security.ts`)**:
  - Google OAuth 2.0 (HMAC-SHA256 imzalı `state` + 10 dk TTL + replay koruması, tek kullanımlık 90 sn `?code=` -> `POST /api/auth/exchange`, kesin redirect/origin allowlist).
  - Mobil Google token doğrulaması (`iss`/`aud`/`azp`/`exp`/`email_verified`), JWT HS256/issuer/audience sabitleme + `users.token_version` ile logout/ban/silme anında iptal, üretimde zorunlu `>=32` karakter `JWT_SECRET`/`SESSION_SECRET`.
  - Katmanlı sliding-window rate limiting, HTTP güvenlik başlıkları + `Cache-Control: no-store`, strict CORS allowlist, magic-byte (JPEG/PNG/WebP) upload + path traversal & Cloudinary IDOR koruması, kapsamlı `blocks`/`is_banned`/UUID doğrulamaları, scoped Ably `capability`, harita koordinat fuzzing (~120–200m) + WebView/Leaflet XSS (`innerHTML` sıfırlandı).
  - Kurucu süper admin: `muhammeddyayla@gmail.com` (`role: 'admin'`, `is_verified: true`) + `admin_audit_logs` kayıtları.
- **3 Adımlı Modern Onboarding**:
  - Temel profil + animasyonlu Yaş/Boy slider'ları, 6'lı Kişilik Ölçeği (`AnimatedSlider`), profil detayları, `ProfileCompletionBanner`.
- **Keşif / Swipe (3D Sayfa Çevirme + Temiz Fotoğraf + Kimya Laboratuvarı + Kıvılcım Notu)**:
  - `PanResponder` tamamen kaldırıldı (`PanResponder.js:509` çökmesi giderildi); `Gesture.Pan()` + Reanimated 4 ile 3D **sayfa çevirme (page-turn)** efekti, alttan yükselen sonraki kart önizlemesi, ücretsiz geri alma (Free Undo) ve **✨ Kıvılcım Notu (Spark Note)** (`likes.note`).
  - `ProfileDetailView`: Yarım ekranı kapatan koyu katman kaldırıldı; altta hafif SVG `<LinearGradient>` geçişi, durum/vibe rozetleri fotoğrafın altında ayrı şeritte, sol/sağ tıklamayla animasyonlu doğrudan fotoğraf geçişi.
  - **🧬 Kimya Laboratuvarı**: Çift katmanlı `VibeRadarChart` (sen vs. o), Burç Elementi uyumu, ortak ilgi/alışkanlık/dil vurguları ve 6 eksenli uyum çubukları.
- **Günlük Kazı Kazan (`/scratch`)**:
  - Ekranın büyük kısmını kaplayan dev kazı kazan alanı (`~64%` yükseklik), metalik altın folyo altında **doğrudan kullanıcının gerçek profil fotoğrafı** (`hint.preview_photo`), 3D parmak eğimi + akan ışık yansıması + altın toz/konfeti açılış animasyonu.
  - Kazıma aşaması ayrı scroll'suz flex sahnede, açılmış profil aşaması her zaman kaydırılabilir `ScrollView` içinde; "Profili Gör" ve geri dönüşte kaydırma/state kaybı tamamen giderildi.
- **Sohbet & Özgün Etkileşimli Özellikler (`/chat/[threadId]`)**:
  - **⚡ Kıvılcım Düellosu (Spark Sync)**: İki taraflı kör 3 turluk uyum mini-oyunu (`chat_spark_games`); ikisi de yanıtlamadan cevaplar açılmaz, aynı anda patlayarak uyum yüzdesini ve karşılaştırmayı gösterir.
  - **📅 Buluşma Planlayıcı (Date Blueprint)**: Sohbet içinde aktivite/zaman/mekan kartı önerme (`date_proposals`), tek dokunuşla Kabul/Başka Zaman/Reddet ve güvenli buluşma kontrol listesi.
  - 1-1 sohbet, okundu bilgisi, nazik kapanış (`chat_threads.closed_at`), akıllı buzkıranlar, okunmamış rozeti, el sallama.
- **Keşif Haritası, Kesişen Yollar, Kör Vibe, Şu An Müsait & Uygulama Geneli Animasyonlar**:
  - Web Leaflet + Native WebView MapLibre GL v5 (XSS & URL korumalı), sabit ızgara kümeleme, sinematik konum uçuşu, gerçek `user_location_history` kesişimleri (`<=250m`), Kör Vibe (kilitliyken fotoğraf sunucuda bulanıklaştırılır/gizlenir), Şu An Müsait (2 saat).
  - Tüm tab bar, Pulse, Sohbet, Bildirimler, Kararlar, Kör Vibe ve Kesişen Yollar ekranları Reanimated 4 mikro animasyonları ve `<AppLoader />` ile güncellendi.

## Veritabanı Tabloları (PostgreSQL / Neon — `server/db.ts`)
`users`, `user_profiles`, `user_photos`, `likes` (`+note`), `chat_threads` (`+closed_at/closed_by`), `messages`, `notifications`, `vibe_posts`, `vibe_messages`, `reports`, `blocks`, `app_settings`, `path_crossings`, `user_location_history`, `daily_scratches`, `blind_vibe_answers`, `admin_audit_logs`, `chat_spark_games`, `date_proposals`.

## Bilinen Eksikler / Ortam Bağımlılıkları
- **Üretim Ortamı Değişkenleri**: Üretimde (`NODE_ENV=production`) `JWT_SECRET` ve `SESSION_SECRET` (`>=32` karakter), `ALLOWED_FRONTEND_ORIGINS` ve `PUBLIC_API_URL` tanımlanmalıdır (`.example_env` güncellendi).
- **Arka Plan Konum (Fiziksel Cihaz)**: EAS Build / Development Build gerektirir.
- **Ably Realtime**: Geçerli `ably_token` yoksa sunucu sessizce REST moduna düşer.
- **Push Bildirimleri**: Expo Push Notifications (FCM/APNs) henüz entegre değil; bildirimler `/api/notifications` üzerinden çalışır.

## Son Doğrulama Durumu
- `npm run typecheck` (`server` + `expo-app`): **0 hata** (2026-12-16).
- `server/security.ts` güvenlik birim testleri: **10/10 geçti** (2026-12-16).
