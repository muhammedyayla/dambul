# Dambull — Ajan Anayasası (AGENTS.md)

## Proje Özeti & Teknoloji Yığını
**Dambull**, konum tabanlı sosyal keşif, harita, eşleşme, canlı vibe sohbeti, kesişen yollar, kör vibe, günlük kazı kazan ve Spotify canlı müzik eşleşmesi sunan cross-platform (iOS, Android, Web) bir uygulamadır.

- **Frontend (`expo-app/`)**: Expo SDK 58, Expo Router 58, React 19, React Native 0.88, TypeScript 6, NativeWind 4 + Tailwind CSS 3.4, Lucide icons, `react-native-svg`, `react-native-reanimated`.
- **Harita**: Web → `leaflet` (Carto Dark Matter tiles), Native → `react-native-webview` içinde MapLibre GL v5.
- **Backend (`server/`)**: Node.js (ESM), Express 5, `tsx`, Passport Google OAuth 2.0 + JWT Bearer, `pg` (Neon PostgreSQL), Cloudinary / Vercel Blob upload, opsiyonel Ably realtime, Spotify Web API OAuth 2.0.
- **Doğrulama Komutu**: Kök dizinde `npm run typecheck` (hem `server` hem `expo-app` için `tsc --noEmit`).

> Not: Kök dizindeki eski `.agent/memory/` klasörü terk edilmiş Flutter taslağıdır; **tek güncel hafıza kaynağı `.agent-memory/` klasörüdür.**

---

## Zorunlu Başlangıç Rutini (Her Görevde)
1. Projeyi baştan tarama.
2. İlk olarak **SADECE** `.agent-memory/STATE.md` dosyasını oku.
3. İlgili dosya yollarını bulmak için `.agent-memory/FILE_MAP.md` dosyasına bak.
4. Mimari kısıt veya UI/kütüphane kararı gerekiyorsa `.agent-memory/DECISIONS.md` dosyasını oku.
5. Geçmiş bağlam gerekirse `.agent-memory/HISTORY.md` dosyasının sadece üst kayıtlarına bak.

---

## Token Tasarrufu Kuralları
- **ASLA okuma / tarama**: `node_modules/`, `.expo/`, `dist/`, `build/`, `android/build/`, `ios/Pods/`, `.git/`, `package-lock.json`, `yarn.lock`, `uploads/`, büyük görsel/medya dosyaları (`*.png`, `*.jpg`, `*.mp4`), eski `.agent/memory/`.
- **Büyük dosyaların tamamını okuma** (özellikle `server/index.ts`, `expo-app/app/admin.tsx`, `expo-app/app/(tabs)/map.tsx`, `expo-app/app/settings.tsx`): önce sembol/grep araması yap, yalnızca ilgili fonksiyon ve satır aralığını oku.
- **Minimal düzenleme & kısa rapor**: Sadece değişen satırları `edit_file` ile güncelle, uzun tekrar eden kod blokları veya gereksiz açıklamalar yazma.
- **Tek seferde doğrula**: Değişiklik bitince `npm run typecheck` çalıştır.

---

## Zorunlu Bitiş Rutini (Kod Değişikliği Yapılan Her Görevde)
Kullanıcı hatırlatmasa bile görevi bitirmeden önce:
1. `.agent-memory/STATE.md`: Yeni eklenen/düzeltilen işleri işle, biten bug/TODO maddelerini temizle (**maksimum 150 satır**).
2. `.agent-memory/FILE_MAP.md`: Yeni dosya eklendiyse, taşındıysa veya yeni API/ekran eklendiyse güncelle.
3. `.agent-memory/HISTORY.md`: En üste `YYYY-MM-DD` tarihli 3–5 maddelik özet ekle (**en fazla son 20 kayıt** tut, eski kayıtları kırp).
4. `.agent-memory/DECISIONS.md`: Yeni bir mimari karar, kütüphane kısıtı veya "ASLA YAPMA" kuralı oluştuysa ekle.
