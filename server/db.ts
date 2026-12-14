import pg from "pg";
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";
import { randomBytes, scryptSync, timingSafeEqual } from "crypto";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Hem proje kökünden hem `cd server` içerisinden çalıştırıldığında .env dosyasını bul
dotenv.config({ path: path.resolve(__dirname, "../.env") });
dotenv.config();

/** Neon / Postgres URI — tek satır; `psql '...'` sarmalayıcısı yok. */
function normalizeConnectionString(raw: string): string {
  let s = raw.replace(/\r/g, "").trim();
  if (
    (s.startsWith('"') && s.endsWith('"')) ||
    (s.startsWith("'") && s.endsWith("'"))
  ) {
    s = s.slice(1, -1).trim();
  }
  if (s.toLowerCase().startsWith("psql ")) {
    const m = s.match(/['"](postgres(ql)?:\/\/[^'"]+)['"]/);
    if (m) s = m[1];
  }
  return s;
}

function hostHint(cs: string): string | null {
  const i = cs.indexOf("@");
  if (i === -1) return null;
  const after = cs.slice(i + 1);
  const slash = after.indexOf("/");
  const q = after.indexOf("?");
  let end = after.length;
  if (slash >= 0) end = Math.min(end, slash);
  if (q >= 0) end = Math.min(end, q);
  const hostPort = after.slice(0, end);
  return hostPort.split(":")[0] || null;
}

function resolveConnectionString(): string {
  const raw = normalizeConnectionString(
    process.env.neon_connection_string || process.env.DATABASE_URL || ""
  );
  if (!raw) {
    console.error(
      "[db] Eksik: neon_connection_string veya DATABASE_URL\n" +
        "Neon: Connection details → URI (postgresql://...@ep-....neon.tech/...)"
    );
    process.exit(1);
  }

  if (hostHint(raw) === "base") {
    console.error("[db] Yer tutucu host 'base' kullanılmış; Neon URI’sini düzeltin.");
    process.exit(1);
  }

  return raw;
}

const connectionString = resolveConnectionString();

export const pool = new pg.Pool({ connectionString });

pool.on("error", (err) => {
  console.error("[db] Beklenmeyen veritabanı bağlantı hatası (idle client error):", err?.message || err);
});

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string | null | undefined): boolean {
  if (!stored || !stored.includes(":")) return false;
  const [salt, keyHex] = stored.split(":");
  if (!salt || !keyHex) return false;
  try {
    const derived = scryptSync(password, salt, 64);
    const keyBuf = Buffer.from(keyHex, "hex");
    if (derived.length !== keyBuf.length) return false;
    return timingSafeEqual(derived, keyBuf);
  } catch {
    return false;
  }
}

export const DEFAULT_APP_SETTINGS: Record<string, unknown> = {
  default_map_zoom: 11,
  max_discovery_distance_km: 50,
  vibe_ttl_hours: 24,
  maintenance_mode: false,
  allow_new_signups: true,
};

export const OWNER_ADMIN_EMAIL = (process.env.OWNER_ADMIN_EMAIL || "muhammeddyayla@gmail.com")
  .trim()
  .toLowerCase();
export const SUPER_ADMIN_EMAIL = OWNER_ADMIN_EMAIL;
export const SUPER_ADMIN_PASSWORD = "";

export function isOwnerAdminEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  return email.trim().toLowerCase() === OWNER_ADMIN_EMAIL;
}

export async function getAppSettings(): Promise<Record<string, unknown>> {
  const settings: Record<string, unknown> = { ...DEFAULT_APP_SETTINGS };
  try {
    const r = await pool.query("SELECT key, value FROM app_settings");
    for (const row of r.rows) {
      settings[row.key] = row.value;
    }
  } catch {
    // Tablo henüz yoksa varsayılanlar döner
  }
  return settings;
}

export async function initSchema(): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      google_id TEXT UNIQUE NOT NULL,
      email TEXT,
      name TEXT NOT NULL DEFAULT '',
      avatar_url TEXT,
      city TEXT,
      lat DOUBLE PRECISION,
      lng DOUBLE PRECISION,
      height INTEGER,
      gender TEXT,
      bio TEXT,
      tags JSONB DEFAULT '[]'::jsonb,
      personality_humor INT DEFAULT 50,
      personality_energy INT DEFAULT 50,
      personality_lifestyle INT DEFAULT 50,
      personality_first_step INT DEFAULT 50,
      personality_love_language INT DEFAULT 50,
      personality_weekend INT DEFAULT 50,
      show_on_map BOOLEAN DEFAULT TRUE,
      pref_gender TEXT DEFAULT 'everyone',
      pref_age_min INT DEFAULT 18,
      pref_age_max INT DEFAULT 100,
      pref_distance_km INT DEFAULT 50,
      pref_height_min INT DEFAULT 130,
      pref_height_max INT DEFAULT 230,
      vibration_enabled BOOLEAN DEFAULT TRUE,
      notifications_enabled BOOLEAN DEFAULT TRUE,
      birth_date DATE,
      extra_photos JSONB DEFAULT '[]'::jsonb,
      abstract_qa JSONB DEFAULT '[]'::jsonb,
      role TEXT NOT NULL DEFAULT 'user',
      is_verified BOOLEAN NOT NULL DEFAULT FALSE,
      is_banned BOOLEAN NOT NULL DEFAULT FALSE,
      ban_reason TEXT,
      is_dummy BOOLEAN NOT NULL DEFAULT FALSE,
      password_hash TEXT,
      read_receipts_enabled BOOLEAN NOT NULL DEFAULT TRUE,
      free_now_until TIMESTAMPTZ,
      free_now_activity TEXT,
      last_active_at TIMESTAMPTZ DEFAULT NOW(),
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS likes (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      from_user UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      to_user UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      type TEXT NOT NULL,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      UNIQUE(from_user, to_user)
    );
    CREATE TABLE IF NOT EXISTS notifications (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      actor_id UUID REFERENCES users(id) ON DELETE SET NULL,
      action TEXT NOT NULL,
      read BOOLEAN DEFAULT FALSE,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS chat_threads (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_a UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      user_b UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      CONSTRAINT chat_users_ordered CHECK (user_a::text < user_b::text),
      UNIQUE(user_a, user_b)
    );
    CREATE TABLE IF NOT EXISTS messages (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      thread_id UUID NOT NULL REFERENCES chat_threads(id) ON DELETE CASCADE,
      sender_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      body TEXT NOT NULL,
      delivered_at TIMESTAMPTZ DEFAULT NOW(),
      read_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS vibe_posts (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      emoji TEXT NOT NULL DEFAULT '🔥',
      location_tag TEXT,
      lat DOUBLE PRECISION,
      lng DOUBLE PRECISION,
      category TEXT DEFAULT 'general',
      expires_at TIMESTAMPTZ,
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS vibe_messages (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      vibe_id UUID NOT NULL REFERENCES vibe_posts(id) ON DELETE CASCADE,
      sender_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      body TEXT NOT NULL,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS user_photos (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      url TEXT NOT NULL,
      public_id TEXT,
      order_index INT NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_user_photos_user_id ON user_photos(user_id);
    CREATE TABLE IF NOT EXISTS user_profiles (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
      preferred_gender VARCHAR(20),
      live_vibe TEXT,
      languages TEXT[],
      looking_for VARCHAR(50),
      personality_type VARCHAR(100),
      alcohol_habit VARCHAR(50),
      smoking_habit VARCHAR(50),
      education_level VARCHAR(100),
      family_plans VARCHAR(100),
      communication_style VARCHAR(100),
      pets VARCHAR(50),
      zodiac_sign VARCHAR(20),
      lifestyle_tags TEXT[],
      favorite_activities TEXT[],
      sports TEXT[],
      spotify_username TEXT,
      favorite_song TEXT,
      favorite_artist TEXT,
      music_genres TEXT[],
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_user_profiles_user_id ON user_profiles(user_id);
    CREATE TABLE IF NOT EXISTS reports (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      reporter_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      target_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      vibe_post_id UUID REFERENCES vibe_posts(id) ON DELETE SET NULL,
      reason TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      admin_note TEXT,
      resolved_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS blocks (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      blocker_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      blocked_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      UNIQUE(blocker_id, blocked_id)
    );
    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value JSONB NOT NULL,
      updated_at TIMESTAMPTZ DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS path_crossings (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_a UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      user_b UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      crossing_count INT NOT NULL DEFAULT 1,
      last_location_name TEXT,
      last_lat DOUBLE PRECISION,
      last_lng DOUBLE PRECISION,
      spots JSONB NOT NULL DEFAULT '[]'::jsonb,
      last_crossed_at TIMESTAMPTZ DEFAULT NOW(),
      created_at TIMESTAMPTZ DEFAULT NOW(),
      CONSTRAINT path_crossings_ordered CHECK (user_a::text < user_b::text),
      UNIQUE(user_a, user_b)
    );
    CREATE TABLE IF NOT EXISTS daily_scratches (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      target_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      scratch_date DATE NOT NULL DEFAULT CURRENT_DATE,
      revealed BOOLEAN NOT NULL DEFAULT FALSE,
      matched_action TEXT,
      thread_id UUID REFERENCES chat_threads(id) ON DELETE SET NULL,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      UNIQUE(user_id, scratch_date)
    );
    CREATE TABLE IF NOT EXISTS blind_vibe_answers (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      prompt_key TEXT NOT NULL,
      answer_text TEXT NOT NULL,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW(),
      UNIQUE(user_id, prompt_key)
    );
  `);

  const migrations = [
    `ALTER TABLE user_photos ADD COLUMN IF NOT EXISTS public_id TEXT`,
    `ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS live_vibe TEXT`,
    `ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS spotify_username TEXT`,
    `ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS favorite_song TEXT`,
    `ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS favorite_artist TEXT`,
    `ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS music_genres TEXT[]`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS free_now_until TIMESTAMPTZ`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS free_now_activity TEXT`,
    `ALTER TABLE vibe_posts ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES users(id) ON DELETE CASCADE`,
    `ALTER TABLE vibe_posts ADD COLUMN IF NOT EXISTS title TEXT`,
    `ALTER TABLE vibe_posts ADD COLUMN IF NOT EXISTS emoji TEXT DEFAULT '🔥'`,
    `UPDATE vibe_posts SET emoji = CASE category WHEN 'coffee' THEN '☕' WHEN 'music' THEN '🎸' WHEN 'sport' THEN '🏃' WHEN 'art' THEN '🎨' WHEN 'food' THEN '🍽️' WHEN 'beach' THEN '🌊' WHEN 'nightlife' THEN '🌙' ELSE '🔥' END WHERE emoji IS NULL OR emoji = '' OR (emoji = '🔥' AND category IN ('coffee', 'music', 'sport', 'art', 'food', 'beach', 'nightlife'))`,
    `ALTER TABLE vibe_posts ADD COLUMN IF NOT EXISTS location_tag TEXT`,
    `ALTER TABLE vibe_posts ADD COLUMN IF NOT EXISTS lat DOUBLE PRECISION`,
    `ALTER TABLE vibe_posts ADD COLUMN IF NOT EXISTS lng DOUBLE PRECISION`,
    `ALTER TABLE vibe_posts ADD COLUMN IF NOT EXISTS category TEXT DEFAULT 'general'`,
    `ALTER TABLE vibe_posts ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ`,
    `ALTER TABLE vibe_posts ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE`,
    `ALTER TABLE vibe_posts ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW()`,
    `ALTER TABLE vibe_posts ALTER COLUMN author_id DROP NOT NULL`,
    `UPDATE vibe_posts SET user_id = author_id WHERE user_id IS NULL AND author_id IS NOT NULL`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS birth_date DATE`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS height INTEGER`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS gender TEXT`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS bio TEXT`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS tags JSONB DEFAULT '[]'::jsonb`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS personality_humor INT DEFAULT 50`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS personality_energy INT DEFAULT 50`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS personality_lifestyle INT DEFAULT 50`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS personality_first_step INT DEFAULT 50`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS personality_love_language INT DEFAULT 50`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS personality_weekend INT DEFAULT 50`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS show_on_map BOOLEAN DEFAULT TRUE`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS pref_gender TEXT DEFAULT 'everyone'`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS pref_age_min INT DEFAULT 18`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS pref_age_max INT DEFAULT 100`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS pref_distance_km INT DEFAULT 50`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS pref_height_min INT DEFAULT 130`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS pref_height_max INT DEFAULT 230`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS vibration_enabled BOOLEAN DEFAULT TRUE`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS notifications_enabled BOOLEAN DEFAULT TRUE`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS extra_photos JSONB DEFAULT '[]'::jsonb`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS abstract_qa JSONB DEFAULT '[]'::jsonb`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'user'`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS is_verified BOOLEAN NOT NULL DEFAULT FALSE`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS is_banned BOOLEAN NOT NULL DEFAULT FALSE`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS ban_reason TEXT`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS is_dummy BOOLEAN NOT NULL DEFAULT FALSE`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS password_hash TEXT`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS read_receipts_enabled BOOLEAN NOT NULL DEFAULT TRUE`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS last_active_at TIMESTAMPTZ DEFAULT NOW()`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW()`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW()`,
    `ALTER TABLE messages ADD COLUMN IF NOT EXISTS delivered_at TIMESTAMPTZ DEFAULT NOW()`,
    `ALTER TABLE messages ADD COLUMN IF NOT EXISTS read_at TIMESTAMPTZ`,
    `UPDATE messages SET delivered_at = created_at WHERE delivered_at IS NULL`,
    `ALTER TABLE reports ADD COLUMN IF NOT EXISTS vibe_post_id UUID REFERENCES vibe_posts(id) ON DELETE SET NULL`,
    `ALTER TABLE reports ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'pending'`,
    `ALTER TABLE reports ADD COLUMN IF NOT EXISTS admin_note TEXT`,
    `ALTER TABLE reports ADD COLUMN IF NOT EXISTS resolved_at TIMESTAMPTZ`,
    `CREATE INDEX IF NOT EXISTS idx_vibe_posts_created_at ON vibe_posts(created_at DESC)`,
    `CREATE INDEX IF NOT EXISTS idx_vibe_messages_vibe_id ON vibe_messages(vibe_id, created_at ASC)`,
    `CREATE INDEX IF NOT EXISTS idx_messages_thread_unread ON messages(thread_id, sender_id) WHERE read_at IS NULL`,
    `CREATE INDEX IF NOT EXISTS idx_messages_thread_created ON messages(thread_id, created_at DESC)`,
    `CREATE INDEX IF NOT EXISTS idx_users_geo ON users(lat, lng) WHERE show_on_map = TRUE AND is_banned = FALSE`,
    `CREATE INDEX IF NOT EXISTS idx_users_role ON users(role)`,
    `CREATE INDEX IF NOT EXISTS idx_reports_status ON reports(status)`,
    `CREATE INDEX IF NOT EXISTS idx_path_crossings_a ON path_crossings(user_a, last_crossed_at DESC)`,
    `CREATE INDEX IF NOT EXISTS idx_path_crossings_b ON path_crossings(user_b, last_crossed_at DESC)`,
    `CREATE INDEX IF NOT EXISTS idx_daily_scratches_user ON daily_scratches(user_id, scratch_date DESC)`,
    `CREATE INDEX IF NOT EXISTS idx_blind_vibe_prompt ON blind_vibe_answers(prompt_key, updated_at DESC)`,
    // Gerçek Spotify Web API (OAuth + Şu An Dinlenen + Son Dinlenenler + Top Sanatçılar)
    `ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS spotify_id TEXT`,
    `ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS spotify_display_name TEXT`,
    `ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS spotify_access_token TEXT`,
    `ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS spotify_refresh_token TEXT`,
    `ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS spotify_token_expires_at TIMESTAMPTZ`,
    `ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS spotify_now_playing JSONB`,
    `ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS spotify_recent_tracks JSONB DEFAULT '[]'::jsonb`,
    `ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS spotify_top_artists JSONB DEFAULT '[]'::jsonb`,
    `ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS spotify_synced_at TIMESTAMPTZ`,
  ];

  for (const sql of migrations) {
    try {
      await pool.query(sql);
    } catch (e: any) {
      // 42701 = duplicate column, 42703 = column does not exist (e.g. author_id on fresh DB)
      if (e.code !== "42701" && e.code !== "42703") {
        console.warn(`[db] Migration uyarısı (${e.code}): ${sql.slice(0, 70)}...`);
      }
    }
  }

  // Varsayılan uygulama ayarlarını oluştur
  for (const [key, val] of Object.entries(DEFAULT_APP_SETTINGS)) {
    await pool.query(
      `INSERT INTO app_settings (key, value) VALUES ($1, $2::jsonb) ON CONFLICT (key) DO NOTHING`,
      [key, JSON.stringify(val)]
    );
  }

  // Süper Admin hesabını garanti altına al
  await ensureSuperAdmin();
}

export async function ensureSuperAdmin(): Promise<void> {
  // Yalnızca kurucu Google hesabı (muhammeddyayla@gmail.com) admin yetkisine sahip olabilir.
  // Eski şifreli test admin hesabının admin rolünü ve şifresini temizle.
  await pool.query(
    `UPDATE users
     SET role = 'user', password_hash = NULL
     WHERE role = 'admin' AND LOWER(COALESCE(email, '')) != $1`,
    [OWNER_ADMIN_EMAIL]
  );

  // Eğer kurucu kullanıcı zaten Google ile giriş yaptıysa rolünü anında admin + onaylı yap
  await pool.query(
    `UPDATE users
     SET role = 'admin', is_verified = true, is_banned = false, password_hash = NULL
     WHERE LOWER(email) = $1`,
    [OWNER_ADMIN_EMAIL]
  );

  // Mevcut dummy profillere zengin Spotify / Müzik ve Kör Vibe başlangıç verisi ata (eksik olanlar için)
  await backfillUniqueFeatureSeeds();
}

const SAMPLE_MUSIC_PROFILES = [
  { spotify: "selin.vibes", song: "Tame Impala - The Less I Know The Better", artist: "Tame Impala", genres: ["Indie Rock", "Alternatif", "Elektronik"] },
  { spotify: "ece.indie", song: "Arctic Monkeys - Do I Wanna Know?", artist: "Arctic Monkeys", genres: ["Indie Rock", "Türkçe Alternatif", "Rock"] },
  { spotify: "merve.chill", song: "Mabel Matiz - Antidepresan", artist: "Mabel Matiz", genres: ["Türkçe Pop", "Akustik", "Lo-Fi"] },
  { spotify: "kaan.nomad", song: "Duman - Senden Daha Güzel", artist: "Duman", genres: ["Türkçe Alternatif", "Rock", "Indie Rock"] },
  { spotify: "defne.jazz", song: "The Weeknd - Blinding Lights", artist: "The Weeknd", genres: ["R&B", "Caz", "Elektronik"] },
  { spotify: "cem.cinema", song: "Lana Del Rey - Young and Beautiful", artist: "Lana Del Rey", genres: ["Alternatif", "Lo-Fi", "Caz"] },
  { spotify: "burak.beats", song: "Fred again.. - Delilah (pull me out of this)", artist: "Fred again..", genres: ["Elektronik", "House", "Lo-Fi"] },
  { spotify: "melis.sun", song: "Dua Lipa - Levitating", artist: "Dua Lipa", genres: ["Pop", "Türkçe Pop", "R&B"] },
  { spotify: "irem.paris", song: "Stromae - Alors on danse", artist: "Stromae", genres: ["Elektronik", "Pop", "Caz"] },
  { spotify: "alperen.dj", song: "RÜFÜS DU SOL - Innerbloom", artist: "RÜFÜS DU SOL", genres: ["Elektronik", "House", "Alternatif"] },
  { spotify: "buse.art", song: "Yüzyüzeyken Konuşuruz - Dinle Beni Bi'", artist: "Yüzyüzeyken Konuşuruz", genres: ["Türkçe Alternatif", "Indie Rock", "Akustik"] },
  { spotify: "mert.tempo", song: "Drake - Passionfruit", artist: "Drake", genres: ["Rap / Hip-Hop", "R&B", "House"] },
];

const SAMPLE_BLIND_ANSWERS: { prompt_key: string; answers: string[] }[] = [
  {
    prompt_key: "first_date_vibe",
    answers: [
      "Klasik akşam yemeği yerine sahilde 3. nesil filtre kahve + uzun yürüyüş bence çok daha samimi ☕🌊",
      "Küçük bir plak dükkanı gezip sonra rastgele bir sokak lezzetçisinde oturmak 🎶🌮",
      "İkimizin de hiç gitmediği bir sanat sergisi veya seramik atölyesi 🎨✨",
      "Canlı caz çalan loş bir mekan, telefonsuz 2 saatlik gerçek sohbet 🎷",
    ],
  },
  {
    prompt_key: "late_night_2am",
    answers: [
      "Kulaklığı takıp balkonda lo-fi dinlerken yeni seyahat rotaları planlarım 🌙✈️",
      "Gece yarısı mutfağa girip sıfırdan makarna ya da sıcak çikolata yaparım 🍝☕",
      "Boğaz'a karşı sessiz bir araba sürüşü veya sahil yürüyüşü harika olurdu 🚗🌊",
      "Yarım kalan bir filmi bitirir ya da sabaha kadar derin sohbet edecek birini ararım 🎬",
    ],
  },
  {
    prompt_key: "green_flag",
    answers: [
      "Dinlerken göz teması kurması ve küçük detayları günler sonra bile hatırlaması 💚",
      "İletişimde net olması — ghosting yapmadan hislerini dürüstçe söyleyebilmesi ✨",
      "Sokak hayvanlarına karşı nazik olması ve kendine gülebilmesi 🐾😄",
      "Spontane planlara heyecanla 'Hadi gidelim!' diyebilmesi 🚀",
    ],
  },
];

async function backfillUniqueFeatureSeeds(): Promise<void> {
  try {
    const dummies = await pool.query(
      `SELECT u.id, u.name, u.city, u.lat, u.lng
       FROM users u
       WHERE (u.is_dummy = TRUE OR u.google_id LIKE 'seed_user_%') AND u.is_banned = FALSE
       ORDER BY u.created_at ASC`
    );
    if (!dummies.rows.length) return;

    // 1. Spotify & Müzik profilleri (Now Playing + Son Dinlenenler + Top Sanatçılar)
    const missingMusic = await pool.query(
      `SELECT u.id
       FROM users u
       LEFT JOIN user_profiles p ON p.user_id = u.id
       WHERE (u.is_dummy = TRUE OR u.google_id LIKE 'seed_user_%')
         AND (p.favorite_song IS NULL OR p.music_genres IS NULL OR p.spotify_now_playing IS NULL)
       LIMIT 60`
    );
    for (let i = 0; i < missingMusic.rows.length; i++) {
      const uid = missingMusic.rows[i].id;
      const sample = SAMPLE_MUSIC_PROFILES[i % SAMPLE_MUSIC_PROFILES.length];
      const alt1 = SAMPLE_MUSIC_PROFILES[(i + 1) % SAMPLE_MUSIC_PROFILES.length];
      const alt2 = SAMPLE_MUSIC_PROFILES[(i + 3) % SAMPLE_MUSIC_PROFILES.length];
      const trackName = sample.song.includes(" - ") ? sample.song.split(" - ").slice(1).join(" - ") : sample.song;
      const nowPlaying = {
        track: trackName,
        artist: sample.artist,
        isPlaying: i % 2 === 0,
        playedAt: new Date(Date.now() - (i % 5) * 12 * 60 * 1000).toISOString(),
      };
      const recentTracks = [
        {
          track: trackName,
          artist: sample.artist,
          playedAt: new Date(Date.now() - 8 * 60 * 1000).toISOString(),
        },
        {
          track: alt1.song.includes(" - ") ? alt1.song.split(" - ").slice(1).join(" - ") : alt1.song,
          artist: alt1.artist,
          playedAt: new Date(Date.now() - 34 * 60 * 1000).toISOString(),
        },
        {
          track: alt2.song.includes(" - ") ? alt2.song.split(" - ").slice(1).join(" - ") : alt2.song,
          artist: alt2.artist,
          playedAt: new Date(Date.now() - 78 * 60 * 1000).toISOString(),
        },
      ];
      const topArtists = [
        { name: sample.artist, genres: sample.genres },
        { name: alt1.artist, genres: alt1.genres },
        { name: alt2.artist, genres: alt2.genres },
      ];
      await pool.query(
        `INSERT INTO user_profiles (
           user_id, spotify_username, favorite_song, favorite_artist, music_genres,
           spotify_now_playing, spotify_recent_tracks, spotify_top_artists, spotify_synced_at
         )
         VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8::jsonb, NOW())
         ON CONFLICT (user_id) DO UPDATE
         SET spotify_username = COALESCE(user_profiles.spotify_username, EXCLUDED.spotify_username),
             favorite_song = COALESCE(user_profiles.favorite_song, EXCLUDED.favorite_song),
             favorite_artist = COALESCE(user_profiles.favorite_artist, EXCLUDED.favorite_artist),
             music_genres = COALESCE(user_profiles.music_genres, EXCLUDED.music_genres),
             spotify_now_playing = COALESCE(user_profiles.spotify_now_playing, EXCLUDED.spotify_now_playing),
             spotify_recent_tracks = CASE
               WHEN user_profiles.spotify_recent_tracks IS NULL OR jsonb_array_length(user_profiles.spotify_recent_tracks) = 0
               THEN EXCLUDED.spotify_recent_tracks ELSE user_profiles.spotify_recent_tracks END,
             spotify_top_artists = CASE
               WHEN user_profiles.spotify_top_artists IS NULL OR jsonb_array_length(user_profiles.spotify_top_artists) = 0
               THEN EXCLUDED.spotify_top_artists ELSE user_profiles.spotify_top_artists END,
             spotify_synced_at = COALESCE(user_profiles.spotify_synced_at, NOW())`,
        [
          uid,
          sample.spotify,
          sample.song,
          sample.artist,
          sample.genres,
          JSON.stringify(nowPlaying),
          JSON.stringify(recentTracks),
          JSON.stringify(topArtists),
        ]
      );
    }

    // 2. Kör Vibe (Blind Q&A) cevapları
    const blindCount = await pool.query(`SELECT COUNT(*)::int AS c FROM blind_vibe_answers`);
    if ((blindCount.rows[0]?.c || 0) < 12) {
      for (let i = 0; i < Math.min(18, dummies.rows.length); i++) {
        const uid = dummies.rows[i].id;
        for (const group of SAMPLE_BLIND_ANSWERS) {
          const ans = group.answers[i % group.answers.length];
          await pool.query(
            `INSERT INTO blind_vibe_answers (user_id, prompt_key, answer_text)
             VALUES ($1, $2, $3)
             ON CONFLICT (user_id, prompt_key) DO NOTHING`,
            [uid, group.prompt_key, ans]
          );
        }
      }
    }

    // 3. Birkaç dummy kullanıcıyı "Şu An Müsait" yap (canlılık için)
    const freeCount = await pool.query(
      `SELECT COUNT(*)::int AS c FROM users WHERE free_now_until > NOW()`
    );
    if ((freeCount.rows[0]?.c || 0) < 4) {
      const activities = [
        "☕ Kahve & Sohbet",
        "🌊 Sahil Yürüyüşü",
        "🎶 Canlı Müzik",
        "🍽️ Akşam Yemeği",
        "🎨 Sergi / Kitapçı",
      ];
      for (let i = 0; i < Math.min(6, dummies.rows.length); i++) {
        await pool.query(
          `UPDATE users SET free_now_until = NOW() + INTERVAL '2 hours', free_now_activity = $1 WHERE id = $2`,
          [activities[i % activities.length], dummies.rows[i].id]
        );
      }
    }
  } catch (err) {
    console.warn("[db] backfillUniqueFeatureSeeds uyarısı:", err);
  }
}
