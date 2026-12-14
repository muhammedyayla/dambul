import express from "express";
import path from "path";
import fs from "fs/promises";
import { fileURLToPath } from "url";
import { randomUUID } from "crypto";
import cors from "cors";
import session from "express-session";
import passport from "passport";
import { Strategy as GoogleStrategy } from "passport-google-oauth20";
import multer from "multer";
import { Rest as AblyRest } from "ably";
import { put } from "@vercel/blob";
import dotenv from "dotenv";
import jwt from "jsonwebtoken";
import { v2 as cloudinary } from "cloudinary";
import { pool, initSchema, getAppSettings, SUPER_ADMIN_EMAIL, isOwnerAdminEmail } from "./db.js";
import { createAdminRouter } from "./adminRoutes.js";
import type { Request, Response, NextFunction } from "express";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, "../.env") });
dotenv.config();

const JWT_SECRET = process.env.JWT_SECRET || process.env.SESSION_SECRET || "dambul-jwt-secret-change-in-prod";

function signToken(userId: string): string {
  return jwt.sign({ sub: userId }, JWT_SECRET, { expiresIn: "30d" });
}

function verifyToken(token: string): string | null {
  try {
    const payload = jwt.verify(token, JWT_SECRET) as { sub: string };
    return payload.sub;
  } catch {
    return null;
  }
}

const FRONTEND_ORIGIN =
  process.env.FRONTEND_ORIGIN ||
  (process.env.NODE_ENV === "production"
    ? "https://dambul.onrender.com"
    : "http://localhost:5173");
const CLOUDINARY_CLOUD =
  process.env.cloudinary_cloud_name || process.env.CLOUDINARY_CLOUD_NAME;
const CLOUDINARY_KEY = process.env.cloudinary_api_key || process.env.CLOUDINARY_API_KEY;
const CLOUDINARY_SECRET =
  process.env.cloudinary_api_secret || process.env.CLOUDINARY_API_SECRET;

cloudinary.config({
  cloud_name: CLOUDINARY_CLOUD,
  api_key: CLOUDINARY_KEY,
  api_secret: CLOUDINARY_SECRET,
});

const API_PORT = Number(process.env.PORT) || 3001;
const CALLBACK_URL =
  process.env.GOOGLE_CALLBACK_URL ||
  "http://localhost:3001/api/auth/google/callback";

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES },
});

function isCloudinaryReady(): boolean {
  return Boolean(CLOUDINARY_CLOUD && CLOUDINARY_KEY && CLOUDINARY_SECRET);
}

function publicBaseUrl(req: Request): string {
  const forwarded = req.headers["x-forwarded-proto"];
  const host = req.get("host") || `localhost:${API_PORT}`;
  const isRenderOrHttpsHost = host.endsWith(".onrender.com") || host.endsWith(".vercel.app");
  const proto =
    (Array.isArray(forwarded) ? forwarded[0] : forwarded)?.split(",")[0]?.trim() ||
    (isRenderOrHttpsHost ? "https" : req.protocol || "http");
  return `${proto}://${host}`;
}

function isLoopbackUrl(url: string): boolean {
  try {
    const hostname = new URL(url).hostname;
    return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1";
  } catch {
    return false;
  }
}

function isAllowedMobileRedirect(uri: string): boolean {
  return /^(dambul|exp|exps|https?):\/\//i.test(uri.trim());
}

function getGoogleCallbackUrl(req?: Request, mobile = false): string {
  const configuredCallbackUrl = process.env.GOOGLE_CALLBACK_URL?.trim();
  if (mobile) {
    if (configuredCallbackUrl && configuredCallbackUrl.startsWith("https://")) {
      return configuredCallbackUrl;
    }
    if (req) {
      const base = publicBaseUrl(req);
      if (base.startsWith("https://") && !isLoopbackUrl(base)) {
        return `${base}/api/auth/google/callback`;
      }
    }
    return configuredCallbackUrl || "https://dambul.onrender.com/api/auth/google/callback";
  }
  if (req) {
    const base = publicBaseUrl(req);
    if (isLoopbackUrl(base)) {
      return `http://localhost:${API_PORT}/api/auth/google/callback`;
    }
    return configuredCallbackUrl || `${base}/api/auth/google/callback`;
  }
  return configuredCallbackUrl || CALLBACK_URL;
}

function getFrontendOrigin(req?: Request): string {
  const queryOrigin = typeof req?.query?.frontend_origin === "string" ? req.query.frontend_origin.trim() : "";
  if (queryOrigin && /^https?:\/\/[^/\s]+/i.test(queryOrigin)) {
    try {
      return new URL(queryOrigin).origin;
    } catch {
      /* ignore */
    }
  }
  const headerOrigin = typeof req?.headers?.origin === "string" ? req.headers.origin.trim() : "";
  if (headerOrigin && /^https?:\/\/[^/\s]+/i.test(headerOrigin)) {
    try {
      return new URL(headerOrigin).origin;
    } catch {
      /* ignore */
    }
  }
  const referer = req?.headers?.referer;
  if (referer) {
    try {
      const refOrigin = new URL(referer).origin;
      if (refOrigin && (!req || refOrigin !== publicBaseUrl(req))) {
        return refOrigin;
      }
    } catch {
      /* ignore */
    }
  }
  if (req && isLoopbackUrl(publicBaseUrl(req))) {
    return "http://localhost:5173";
  }
  if (process.env.FRONTEND_ORIGIN) {
    return process.env.FRONTEND_ORIGIN.replace(/\/+$/, "");
  }
  if (req) {
    return publicBaseUrl(req);
  }
  return FRONTEND_ORIGIN;
}

type ServerImageVariant = "pin" | "avatar" | "card" | "detail";
const IMAGE_VARIANTS: Record<ServerImageVariant, { w: number; q: number; cloudQ: string }> = {
  pin: { w: 112, q: 60, cloudQ: "auto:low" },
  avatar: { w: 160, q: 62, cloudQ: "auto:low" },
  card: { w: 480, q: 65, cloudQ: "auto:low" },
  detail: { w: 720, q: 68, cloudQ: "auto:low" },
};

function optimizeServerImageUrl(
  url: string | null | undefined,
  variant: ServerImageVariant = "card"
): string | null {
  if (!url) return null;
  const spec = IMAGE_VARIANTS[variant];
  try {
    if (url.includes("images.unsplash.com/")) {
      const parsed = new URL(url);
      parsed.searchParams.set("w", String(spec.w));
      parsed.searchParams.set("q", String(spec.q));
      parsed.searchParams.set("auto", "format");
      parsed.searchParams.set("fm", "webp");
      parsed.searchParams.set("fit", "crop");
      return parsed.toString();
    }
    if (url.includes("res.cloudinary.com/") && url.includes("/upload/")) {
      const stripped = url.replace(/\/upload\/(?:f_auto|q_[^/,]+|w_\d+|c_[^/,]+)(?:,[^/]+)*\//, "/upload/");
      return stripped.replace(
        "/upload/",
        `/upload/f_auto,q_${spec.cloudQ},w_${spec.w},c_limit/`
      );
    }
    if (url.includes("googleusercontent.com/") && /=s\d+-c/.test(url)) {
      return url.replace(/=s\d+-c/, `=s${spec.w}-c`);
    }
  } catch {
    return url;
  }
  return url;
}

const CATEGORY_EMOJI_MAP: Record<string, string> = {
  coffee: "☕",
  music: "🎸",
  sport: "🏃",
  art: "🎨",
  food: "🍽️",
  beach: "🌊",
  nightlife: "🌙",
  party: "🎉",
  chat: "💬",
  drink: "🍻",
  game: "🎮",
  love: "❤️",
  general: "🔥",
};

function resolveVibeEmoji(emoji?: string | null, category?: string | null): string {
  const trimmed = typeof emoji === "string" ? emoji.trim() : "";
  if (trimmed) return Array.from(trimmed).slice(0, 4).join("");
  if (category && CATEGORY_EMOJI_MAP[category]) return CATEGORY_EMOJI_MAP[category];
  return "🔥";
}

async function persistImageBuffer(
  req: Request,
  buffer: Buffer,
  mime = "image/jpeg"
): Promise<{ url: string; public_id: string | null }> {
  if (!buffer?.length) {
    throw new Error("empty");
  }
  if (buffer.length > MAX_UPLOAD_BYTES) {
    throw new Error("too_large");
  }

  if (isCloudinaryReady()) {
    try {
      const result = await new Promise<{ secure_url: string; public_id: string }>(
        (resolve, reject) => {
          const stream = cloudinary.uploader.upload_stream(
            {
              folder: "dambull",
              resource_type: "image",
              format: "webp",
              transformation: [
                { width: 720, height: 900, crop: "limit", quality: "auto:low", fetch_format: "auto" },
              ],
            },
            (err, uploaded) => {
              if (err || !uploaded?.secure_url) {
                reject(err || new Error("Cloudinary yanıtı boş"));
                return;
              }
              resolve({
                secure_url: uploaded.secure_url,
                public_id: uploaded.public_id,
              });
            }
          );
          stream.end(buffer);
        }
      );
      return { url: result.secure_url, public_id: result.public_id };
    } catch (err) {
      console.error("[upload] Cloudinary başarısız, yerel depolama:", err);
    }
  }

  const ext = mime.includes("png") ? "png" : mime.includes("webp") ? "webp" : "jpg";
  const filename = `${randomUUID()}.${ext}`;
  const dir = path.join(process.cwd(), "uploads");
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, filename), buffer);
  return {
    url: `${publicBaseUrl(req)}/uploads/${filename}`,
    public_id: `local/${filename}`,
  };
}

export type DbUser = {
  id: string;
  google_id: string;
  email: string | null;
  name: string;
  avatar_url: string | null;
  city: string | null;
  lat: number | null;
  lng: number | null;
  height: number | null;
  gender: string | null;
  bio: string | null;
  tags: unknown;
  personality_humor: number;
  personality_energy: number;
  personality_lifestyle: number;
  personality_first_step: number;
  personality_love_language: number;
  personality_weekend: number;
  show_on_map: boolean;
  pref_gender: string;
  pref_age_min: number;
  pref_age_max: number;
  pref_distance_km: number;
  pref_height_min: number;
  pref_height_max: number;
  vibration_enabled: boolean;
  notifications_enabled: boolean;
  birth_date: string | null;
  extra_photos: unknown;
  abstract_qa: unknown;
  role?: string;
  is_verified?: boolean;
  is_banned?: boolean;
  ban_reason?: string | null;
  is_dummy?: boolean;
  password_hash?: string | null;
  read_receipts_enabled?: boolean;
  free_now_until?: Date | string | null;
  free_now_activity?: string | null;
  last_active_at?: Date | null;
  created_at: Date;
  updated_at: Date;
};

function isValidAblyKey(key: string | undefined): key is string {
  if (!key) return false;
  const trimmed = key.trim();
  // Ably API key format: appId.keyId:keySecret
  return trimmed.length >= 16 && trimmed.includes(".") && trimmed.includes(":");
}

function rowToUser(row: Record<string, unknown>): DbUser {
  const u = row as unknown as DbUser;
  if (isOwnerAdminEmail(u.email)) {
    u.role = "admin";
    u.is_verified = true;
  }
  return u;
}

function publicUser(u: DbUser) {
  return {
    id: u.id,
    name: u.name,
    avatar_url: u.avatar_url,
    city: u.city,
    lat: u.lat,
    lng: u.lng,
    height: u.height,
    gender: u.gender,
    bio: u.bio,
    tags: u.tags,
    personality_humor: u.personality_humor,
    personality_energy: u.personality_energy,
    personality_lifestyle: u.personality_lifestyle,
    personality_first_step: u.personality_first_step,
    personality_love_language: u.personality_love_language,
    personality_weekend: u.personality_weekend,
    show_on_map: u.show_on_map,
    pref_gender: u.pref_gender,
    pref_age_min: u.pref_age_min,
    pref_age_max: u.pref_age_max,
    pref_distance_km: u.pref_distance_km,
    pref_height_min: u.pref_height_min,
    pref_height_max: u.pref_height_max,
    vibration_enabled: u.vibration_enabled,
    notifications_enabled: u.notifications_enabled,
    birth_date: u.birth_date,
    extra_photos: u.extra_photos,
    abstract_qa: u.abstract_qa,
    email: u.email,
    role: isOwnerAdminEmail(u.email) ? "admin" : (u.role || "user"),
    is_verified: isOwnerAdminEmail(u.email) ? true : Boolean(u.is_verified),
    is_banned: Boolean(u.is_banned),
    read_receipts_enabled: u.read_receipts_enabled !== false,
    free_now_until: u.free_now_until || null,
    free_now_activity: u.free_now_activity || null,
  };
}

function publicOtherUser(u: DbUser) {
  const { google_id: _g, email: _e, password_hash: _ph, ban_reason: _br, ...rest } = u;
  return {
    ...rest,
    is_verified: Boolean(u.is_verified),
  };
}

function sortPair(a: string, b: string): [string, string] {
  return a < b ? [a, b] : [b, a];
}

function ageFromBirth(birth: string | null): number | null {
  if (!birth) return null;
  const d = new Date(birth);
  const diff = Date.now() - d.getTime();
  return Math.floor(diff / (365.25 * 24 * 60 * 60 * 1000));
}

declare global {
  namespace Express {
    interface User extends DbUser {}
  }
}

passport.serializeUser((user: Express.User, done) => {
  done(null, user.id);
});

passport.deserializeUser(async (id: string, done) => {
  try {
    const r = await pool.query<Record<string, unknown>>("SELECT * FROM users WHERE id = $1", [id]);
    if (!r.rows[0]) return done(null, false);
    done(null, rowToUser(r.rows[0]));
  } catch (e) {
    done(e);
  }
});

const clientId = (process.env.GOOGLE_CLIENT_ID || process.env.google_oauth_client_id || "").trim();
const clientSecret = (process.env.GOOGLE_CLIENT_SECRET || process.env.google_oauth_client_secret || "").trim();

async function upsertGoogleUser(params: {
  googleId: string;
  email: string | null;
  name: string;
  avatar: string | null;
}): Promise<DbUser> {
  const { googleId, email, name, avatar } = params;
  const ownerAdmin = isOwnerAdminEmail(email);
  const existing = await pool.query("SELECT * FROM users WHERE google_id = $1 LIMIT 1", [googleId]);
  if (existing.rows[0]) {
    await pool.query(
      `UPDATE users
       SET email = COALESCE($1, email),
           name = COALESCE(NULLIF(name, ''), $2),
           avatar_url = COALESCE(avatar_url, $3),
           role = CASE WHEN $5::boolean THEN 'admin' ELSE role END,
           is_verified = CASE WHEN $5::boolean THEN TRUE ELSE is_verified END,
           last_active_at = NOW(),
           updated_at = NOW()
       WHERE id = $4`,
      [email, name, avatar, existing.rows[0].id, ownerAdmin]
    );
    const u = await pool.query("SELECT * FROM users WHERE id = $1", [existing.rows[0].id]);
    await pool.query(
      `INSERT INTO user_profiles (user_id, preferred_gender) VALUES ($1, 'everyone') ON CONFLICT (user_id) DO NOTHING`,
      [u.rows[0].id]
    );
    return rowToUser(u.rows[0]);
  }

  if (email) {
    const byEmail = await pool.query(
      `SELECT * FROM users WHERE LOWER(email) = LOWER($1) AND is_dummy = FALSE LIMIT 1`,
      [email]
    );
    if (byEmail.rows[0]) {
      const existingRow = byEmail.rows[0];
      await pool.query(
        `UPDATE users
         SET google_id = $1,
             name = COALESCE(NULLIF(name, ''), $2),
             avatar_url = COALESCE(avatar_url, $3),
             role = CASE WHEN $5::boolean THEN 'admin' ELSE role END,
             is_verified = CASE WHEN $5::boolean THEN TRUE ELSE is_verified END,
             last_active_at = NOW(),
             updated_at = NOW()
         WHERE id = $4`,
        [googleId, name, avatar, existingRow.id, ownerAdmin]
      );
      const u = await pool.query("SELECT * FROM users WHERE id = $1", [existingRow.id]);
      await pool.query(
        `INSERT INTO user_profiles (user_id, preferred_gender) VALUES ($1, 'everyone') ON CONFLICT (user_id) DO NOTHING`,
        [u.rows[0].id]
      );
      return rowToUser(u.rows[0]);
    }
  }

  const ins = await pool.query(
    `INSERT INTO users (google_id, email, name, avatar_url, role, is_verified)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
    [googleId, email, name, avatar, ownerAdmin ? "admin" : "user", ownerAdmin]
  );
  await pool.query(
    `INSERT INTO user_profiles (user_id, preferred_gender) VALUES ($1, 'everyone') ON CONFLICT (user_id) DO NOTHING`,
    [ins.rows[0].id]
  );
  return rowToUser(ins.rows[0]);
}

if (clientId && clientSecret) {
  passport.use(
    new GoogleStrategy(
      {
        clientID: clientId,
        clientSecret: clientSecret,
        callbackURL: CALLBACK_URL,
      },
      async (_accessToken, _refreshToken, profile, done) => {
        try {
          const user = await upsertGoogleUser({
            googleId: profile.id,
            email: profile.emails?.[0]?.value ?? null,
            name: profile.displayName || profile.name?.givenName || "Kullanıcı",
            avatar: profile.photos?.[0]?.value ?? null,
          });
          return done(null, user);
        } catch (err) {
          return done(err as Error);
        }
      }
    )
  );
}

const app = express();
app.set("trust proxy", 1);
app.use(
  cors({
    origin: (_origin, callback) => callback(null, true),
    credentials: true,
    methods: ["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "X-Requested-With"],
  })
);
app.use(express.json({ limit: "8mb" }));
app.use(
  "/uploads",
  express.static(path.join(process.cwd(), "uploads"), {
    maxAge: "30d",
    immutable: true,
  })
);
app.use(
  session({
    name: "dambul.sid",
    secret: process.env.SESSION_SECRET || "dev-session-secret-change",
    resave: false,
    saveUninitialized: false,
    cookie: {
      maxAge: 7 * 24 * 60 * 60 * 1000,
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
    },
  })
);
app.use(passport.initialize());
app.use(passport.session());

/** Global middleware: check Bearer token when no session cookie */
async function resolveTokenUser(req: Request, _res: Response, next: NextFunction) {
  if (req.user) return next(); // already resolved via session
  const auth = req.headers.authorization;
  if (auth?.startsWith("Bearer ")) {
    const token = auth.slice(7);
    const userId = verifyToken(token);
    if (userId) {
      try {
        const r = await pool.query<Record<string, unknown>>("SELECT * FROM users WHERE id = $1", [userId]);
        if (r.rows[0]) {
          (req as any).user = rowToUser(r.rows[0]);
        }
      } catch { /* ignore */ }
    }
  }
  next();
}

app.use(resolveTokenUser);

const lastActiveCache = new Map<string, number>();

function requireLogin(req: Request, res: Response, next: NextFunction) {
  if (!req.user) return res.status(401).json({ error: "Giriş gerekli" });
  if (req.user.is_banned) {
    return res.status(403).json({
      error: req.user.ban_reason
        ? `Hesabınız askıya alındı: ${req.user.ban_reason}`
        : "Hesabınız askıya alınmıştır.",
    });
  }
  // En fazla 5 dakikada bir last_active_at yaz (gereksiz DB yükünü önle)
  const now = Date.now();
  const prev = lastActiveCache.get(req.user.id) ?? 0;
  if (now - prev > 5 * 60 * 1000) {
    lastActiveCache.set(req.user.id, now);
    pool.query(`UPDATE users SET last_active_at = NOW() WHERE id = $1`, [req.user.id]).catch(() => undefined);
  }
  next();
}

function requireAdmin(req: Request, res: Response, next: NextFunction) {
  if (!req.user) return res.status(401).json({ error: "Yönetici girişi gerekli" });
  if (req.user.is_banned) return res.status(403).json({ error: "Hesabınız askıya alınmıştır." });
  if (req.user.role !== "admin" || !isOwnerAdminEmail(req.user.email)) {
    return res.status(403).json({ error: "Bu alan yalnızca kurucu yöneticiye açıktır." });
  }
  next();
}

app.get("/api/config/public", async (_req, res) => {
  try {
    const settings = await getAppSettings();
    res.json(settings);
  } catch {
    res.json({
      default_map_zoom: 11,
      max_discovery_distance_km: 50,
      vibe_ttl_hours: 24,
      maintenance_mode: false,
      allow_new_signups: true,
    });
  }
});

app.use("/api/admin", createAdminRouter({ signToken, requireAdmin, publicUser }));

app.post("/api/auth/dev-login", async (req, res) => {
  if (process.env.NODE_ENV === "production") {
    return res.status(403).json({ error: "Test girişi canlı ortamda kapalıdır" });
  }
  try {
    let r = await pool.query(
      `SELECT * FROM users
       WHERE is_dummy = FALSE AND google_id NOT LIKE 'seed_user_%' AND role != 'admin' AND is_banned = FALSE
       ORDER BY created_at ASC LIMIT 1`
    );

    // Kullanıcı yoksa otomatik test kullanıcısı oluştur
    if (!r.rows[0]) {
      console.log("[dev-login] Kullanıcı bulunamadı — otomatik test kullanıcısı oluşturuluyor...");
      const devGoogleId = "dev-test-user-001";
      const ins = await pool.query(
        `INSERT INTO users (google_id, email, name, avatar_url, city, lat, lng, gender, bio, show_on_map, birth_date, height, is_verified)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
         ON CONFLICT (google_id) DO UPDATE SET name = EXCLUDED.name, is_banned = FALSE
         RETURNING *`,
        [
          devGoogleId,
          "dev@dambul.app",
          "Dev Kullanıcı",
          "https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=600&auto=format&fit=crop&q=80",
          "İstanbul, Kadıköy",
          40.9905,
          29.0290,
          "male",
          "Geliştirici test hesabı 🚀",
          true,
          "1998-06-15",
          180,
          true,
        ]
      );
      await pool.query(
        `INSERT INTO user_profiles (user_id, preferred_gender) VALUES ($1, 'everyone') ON CONFLICT (user_id) DO NOTHING`,
        [ins.rows[0].id]
      );
      r = await pool.query("SELECT * FROM users WHERE google_id = $1", [devGoogleId]);
      console.log(`[dev-login] Test kullanıcısı oluşturuldu: ${r.rows[0].id}`);
    }

    const user = rowToUser(r.rows[0]);
    await pool.query(
      `INSERT INTO user_profiles (user_id, preferred_gender) VALUES ($1, 'everyone') ON CONFLICT (user_id) DO NOTHING`,
      [user.id]
    );
    const token = signToken(user.id);
    req.login(user, (err) => {
      if (err) {
        console.warn("[dev-login] session uyarısı (JWT ile devam):", err?.message);
      }
      res.json({ ok: true, user: publicUser(user), token });
    });
  } catch (e) {
    console.error("[dev-login] Hata:", e);
    res.status(500).json({ error: "Sunucu hatası" });
  }
});

app.get("/api/auth/google", (req, res) => {
  try {
    const mobileRedirectUriRaw =
      typeof req.query.mobile_redirect_uri === "string"
        ? req.query.mobile_redirect_uri.trim()
        : undefined;
    const mobileRedirectUri =
      mobileRedirectUriRaw && isAllowedMobileRedirect(mobileRedirectUriRaw)
        ? mobileRedirectUriRaw
        : undefined;
    const frontendOrigin = getFrontendOrigin(req);

    const failRedirect = (msg: string) => {
      const encoded = encodeURIComponent(msg);
      if (mobileRedirectUri) {
        const sep = mobileRedirectUri.includes("?") ? "&" : "?";
        return res.redirect(302, `${mobileRedirectUri}${sep}error=${encoded}`);
      }
      return res.redirect(302, `${frontendOrigin}/login?error=${encoded}`);
    };

    if (!clientId || !clientSecret) {
      return failRedirect("Google OAuth sunucuda yapılandırılmamış.");
    }

    const callbackURL = getGoogleCallbackUrl(req, Boolean(mobileRedirectUri));

    if (mobileRedirectUri) {
      let callback: URL;
      try {
        callback = new URL(callbackURL);
      } catch {
        console.error(`[google-auth] Geçersiz mobil callback URI: ${callbackURL}`);
        return failRedirect("Mobil Google OAuth callback adresi geçersiz.");
      }
      if (callback.protocol !== "https:" || isLoopbackUrl(callbackURL)) {
        return failRedirect(
          "Mobil Google OAuth için HTTPS ve localhost olmayan bir public callback adresi gerekli."
        );
      }
    }

    const statePayload = JSON.stringify({
      mobileUri: mobileRedirectUri || null,
      callbackURL,
      frontendOrigin,
    });
    const state = Buffer.from(statePayload).toString("base64url");

    const googleAuthUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    googleAuthUrl.searchParams.set("client_id", clientId);
    googleAuthUrl.searchParams.set("redirect_uri", callbackURL);
    googleAuthUrl.searchParams.set("response_type", "code");
    googleAuthUrl.searchParams.set("scope", "openid email profile");
    googleAuthUrl.searchParams.set("state", state);
    googleAuthUrl.searchParams.set("prompt", "select_account");
    googleAuthUrl.searchParams.set("access_type", "online");

    return res.redirect(302, googleAuthUrl.toString());
  } catch (err: any) {
    console.error("[google-auth] Başlatma hatası:", err);
    const fallbackOrigin = getFrontendOrigin(req);
    return res.redirect(
      302,
      `${fallbackOrigin}/login?error=${encodeURIComponent("Google girişi başlatılamadı.")}`
    );
  }
});

app.get("/api/auth/google/callback", async (req, res) => {
  let callbackURL = getGoogleCallbackUrl(req);
  let frontendOrigin = getFrontendOrigin(req);
  let mobileUri: string | null = null;
  const stateRaw = typeof req.query.state === "string" ? req.query.state : undefined;

  if (stateRaw) {
    try {
      const parsed = JSON.parse(Buffer.from(stateRaw, "base64url").toString("utf8")) as {
        callbackURL?: string;
        mobileUri?: string;
        frontendOrigin?: string;
      };
      if (parsed.callbackURL) callbackURL = parsed.callbackURL;
      if (parsed.mobileUri && isAllowedMobileRedirect(parsed.mobileUri)) {
        mobileUri = parsed.mobileUri;
      }
      if (parsed.frontendOrigin && /^https?:\/\//i.test(parsed.frontendOrigin)) {
        frontendOrigin = parsed.frontendOrigin.replace(/\/+$/, "");
      }
    } catch {
      try {
        const decoded = decodeURIComponent(stateRaw);
        if (isAllowedMobileRedirect(decoded)) mobileUri = decoded;
      } catch {
        /* ignore */
      }
    }
  }

  const redirectWithParams = (params: Record<string, string>) => {
    const qs = new URLSearchParams(params).toString();
    if (mobileUri) {
      const sep = mobileUri.includes("?") ? "&" : "?";
      return res.redirect(302, `${mobileUri}${sep}${qs}`);
    }
    return res.redirect(302, `${frontendOrigin}/login?${qs}`);
  };

  try {
    if (!clientId || !clientSecret) {
      return redirectWithParams({ error: "Google OAuth sunucuda yapılandırılmamış." });
    }

    if (req.query.error) {
      return redirectWithParams({
        error: `Google girişi iptal edildi (${String(req.query.error)})`,
      });
    }

    const code = typeof req.query.code === "string" ? req.query.code.trim() : "";
    if (!code) {
      return redirectWithParams({ error: "Google yetkilendirme kodu eksik." });
    }

    // Doğrudan Google Token endpoint'ine güvenli OAuth2 takası (session/passport hatasına sıfır bağımlılık)
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: callbackURL,
        grant_type: "authorization_code",
      }).toString(),
    });

    const tokenJson = (await tokenRes.json().catch(() => ({}))) as {
      access_token?: string;
      id_token?: string;
      error?: string;
      error_description?: string;
    };

    if (!tokenRes.ok || (!tokenJson.access_token && !tokenJson.id_token)) {
      console.error("[google-callback] Token takası başarısız:", {
        status: tokenRes.status,
        error: tokenJson.error,
        desc: tokenJson.error_description,
        callbackURL,
      });
      const friendly =
        tokenJson.error === "redirect_uri_mismatch"
          ? `Google Callback URI uyuşmuyor (${callbackURL}).`
          : `Google doğrulama başarısız: ${tokenJson.error_description || tokenJson.error || tokenRes.status}`;
      return redirectWithParams({ error: friendly });
    }

    let googleId = "";
    let email: string | null = null;
    let name = "Kullanıcı";
    let avatar: string | null = null;

    if (tokenJson.access_token) {
      const profileRes = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
        headers: { Authorization: `Bearer ${tokenJson.access_token}` },
      });
      if (profileRes.ok) {
        const gUser = (await profileRes.json()) as {
          sub?: string;
          email?: string;
          name?: string;
          given_name?: string;
          picture?: string;
        };
        googleId = gUser.sub || "";
        email = gUser.email ?? null;
        name = gUser.name || gUser.given_name || "Kullanıcı";
        avatar = gUser.picture ?? null;
      }
    }

    if (!googleId && tokenJson.id_token) {
      const infoRes = await fetch(
        `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(tokenJson.id_token)}`
      );
      if (infoRes.ok) {
        const payload = (await infoRes.json()) as {
          sub?: string;
          email?: string;
          name?: string;
          given_name?: string;
          picture?: string;
        };
        googleId = payload.sub || "";
        email = payload.email ?? null;
        name = payload.name || payload.given_name || "Kullanıcı";
        avatar = payload.picture ?? null;
      }
    }

    if (!googleId) {
      return redirectWithParams({ error: "Google hesap bilgisi alınamadı." });
    }

    const user = await upsertGoogleUser({ googleId, email, name, avatar });
    if (user.is_banned) {
      return redirectWithParams({
        error: user.ban_reason
          ? `Hesabınız askıya alındı: ${user.ban_reason}`
          : "Hesabınız askıya alınmıştır.",
      });
    }

    const token = signToken(user.id);

    // Web same-origin çerezi opsiyonel olarak set et, hata olursa JWT redirect'ini ASLA engelleme
    if (!mobileUri && typeof req.login === "function") {
      try {
        await new Promise<void>((resolve) => {
          req.login(user, (loginErr) => {
            if (loginErr) {
              console.warn("[google-callback] Session uyarısı (JWT ile devam):", loginErr?.message);
            }
            resolve();
          });
        });
      } catch {
        /* ignore session failure */
      }
    }

    return redirectWithParams({ token });
  } catch (err: any) {
    console.error("[google-callback] Beklenmeyen hata:", err?.message || err);
    return redirectWithParams({
      error: "Google girişi sırasında sunucu hatası oluştu. Lütfen tekrar deneyin.",
    });
  }
});

/**
 * Mobil Google OAuth (expo-auth-session):
 * Frontend, Google'dan aldığı access_token veya id_token'ı buraya gönderir.
 * Backend token'ı doğrular, kullanıcıyı bulur/oluşturur ve JWT döner.
 */
app.post("/api/auth/google/mobile", async (req, res) => {
  const { access_token, id_token } = req.body as { access_token?: string; id_token?: string };
  if (!access_token && !id_token) {
    return res.status(400).json({ error: "access_token veya id_token gerekli" });
  }
  try {
    let googleId = "";
    let email: string | null = null;
    let name = "Kullanıcı";
    let avatar: string | null = null;

    if (id_token) {
      const gRes = await fetch(
        `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(id_token)}`
      );
      if (!gRes.ok) {
        return res.status(401).json({ error: "Geçersiz Google id_token" });
      }
      const payload = (await gRes.json()) as any;
      googleId = payload.sub;
      email = payload.email ?? null;
      name = payload.name || payload.given_name || "Kullanıcı";
      avatar = payload.picture ?? null;
    } else if (access_token) {
      const gRes = await fetch(
        `https://www.googleapis.com/oauth2/v2/userinfo?access_token=${encodeURIComponent(access_token)}`
      );
      if (!gRes.ok) {
        return res.status(401).json({ error: "Geçersiz Google access_token" });
      }
      const gUser = (await gRes.json()) as any;
      googleId = gUser.id;
      email = gUser.email ?? null;
      name = gUser.name || "Kullanıcı";
      avatar = gUser.picture ?? null;
    }

    if (!googleId) {
      return res.status(401).json({ error: "Google profil bilgisi alınamadı" });
    }

    const user = await upsertGoogleUser({ googleId, email, name, avatar });
    if (user.is_banned) {
      return res.status(403).json({
        error: user.ban_reason
          ? `Hesabınız askıya alındı: ${user.ban_reason}`
          : "Hesabınız askıya alınmıştır.",
      });
    }

    const token = signToken(user.id);
    if (typeof req.login === "function") {
      req.login(user, (err) => {
        if (err) {
          console.warn("[mobile-auth] req.login hatası (JWT ile devam):", err?.message);
        }
        res.json({ ok: true, user: publicUser(user), token });
      });
    } else {
      res.json({ ok: true, user: publicUser(user), token });
    }
  } catch (err) {
    console.error("[mobile-auth] Hata:", err);
    res.status(500).json({ error: "Kimlik doğrulama başarısız" });
  }
});


app.get("/api/auth/me", async (req, res) => {
  try {
    if (!req.user) return res.status(401).json({ error: "Giriş gerekli" });
    const u = req.user;
    if (u.is_banned) {
      return res.status(403).json({
        error: u.ban_reason ? `Hesabınız askıya alındı: ${u.ban_reason}` : "Hesabınız askıya alınmıştır.",
      });
    }

    if (isOwnerAdminEmail(u.email)) {
      u.role = "admin";
      u.is_verified = true;
      pool
        .query(`UPDATE users SET role = 'admin', is_verified = true WHERE id = $1 AND role != 'admin'`, [u.id])
        .catch(() => undefined);
    }

    const [photoCountRes, profRes] = await Promise.all([
      pool.query("SELECT COUNT(*) FROM user_photos WHERE user_id = $1", [u.id]),
      pool.query("SELECT * FROM user_profiles WHERE user_id = $1", [u.id]),
    ]);
    const photoCount = parseInt(photoCountRes.rows[0].count, 10) || 0;
    const profile = profRes.rows[0] || {};

    const tags = Array.isArray(u.tags) ? (u.tags as string[]) : [];
    const personalityFields = [
      u.personality_humor, u.personality_energy, u.personality_lifestyle,
      u.personality_first_step, u.personality_love_language, u.personality_weekend
    ];
    const hasPersonality = personalityFields.some((v) => v !== 50);

    let score = 0;
    if (u.avatar_url) score += 20;
    if (photoCount >= 2) score += 20;
    if (u.bio && u.bio.trim().length > 0) score += 15;
    if (tags.length >= 1) score += 15;
    if (u.city) score += 10;
    if (hasPersonality) score += 10;
    if (u.birth_date) score += 10;

    const missingPhotosCount = Math.max(0, 2 - photoCount);

    res.json({
      ...publicUser(u),
      preferred_gender: profile.preferred_gender || u.pref_gender || "everyone",
      languages: profile.languages || [],
      looking_for: profile.looking_for || null,
      live_vibe: profile.live_vibe || null,
      personality_type: profile.personality_type || null,
      alcohol_habit: profile.alcohol_habit || null,
      smoking_habit: profile.smoking_habit || null,
      education_level: profile.education_level || null,
      family_plans: profile.family_plans || null,
      communication_style: profile.communication_style || null,
      pets: profile.pets || null,
      zodiac_sign: profile.zodiac_sign || null,
      lifestyle_tags: profile.lifestyle_tags || [],
      favorite_activities: profile.favorite_activities || [],
      sports: profile.sports || [],
      spotify_username: profile.spotify_username || null,
      favorite_song: profile.favorite_song || null,
      favorite_artist: profile.favorite_artist || null,
      music_genres: profile.music_genres || [],
      completionPercent: score,
      missingPhotosCount,
    });
  } catch (e) {
    console.error("[auth/me] hata:", e);
    res.status(500).json({ error: "Profil bilgisi alınamadı" });
  }
});

app.post("/api/auth/logout", (req, res) => {
  req.logout((err) => {
    if (err) return res.status(500).json({ error: "Çıkış başarısız" });
    req.session.destroy((destroyErr) => {
      if (destroyErr) return res.status(500).json({ error: "Çıkış başarısız" });
      res.clearCookie("dambul.sid", { path: "/" });
      res.json({ ok: true });
    });
  });
});

app.post("/api/upload", requireLogin, (req, res, next) => {
  const ct = String(req.headers["content-type"] || "");
  if (ct.includes("multipart/form-data")) {
    return upload.single("photo")(req, res, next);
  }
  next();
}, async (req, res) => {
  try {
    let buffer: Buffer | null = null;
    let mime = "image/jpeg";

    if (req.file?.buffer) {
      buffer = req.file.buffer;
      mime = req.file.mimetype || mime;
    } else {
      const body = req.body as { image_base64?: string; mime?: string };
      const raw = body?.image_base64;
      if (!raw || typeof raw !== "string") {
        return res.status(400).json({ error: "Dosya yok" });
      }
      mime = body.mime || mime;
      const cleaned = raw.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, "");
      buffer = Buffer.from(cleaned, "base64");
    }

    const saved = await persistImageBuffer(req, buffer, mime);
    res.json(saved);
  } catch (e) {
    console.error(e);
    const msg = e instanceof Error && e.message === "too_large" ? "Dosya çok büyük (max 5MB)" : "Yükleme başarısız";
    res.status(500).json({ error: msg });
  }
});

app.patch("/api/users/me", requireLogin, async (req, res) => {
  try {
    const b = req.body as Record<string, unknown>;
    if (
      "languages" in b &&
      (!Array.isArray(b.languages) ||
        b.languages.length > 3 ||
        b.languages.some((language) => typeof language !== "string"))
    ) {
      return res.status(400).json({ error: "En fazla 3 dil seçebilirsiniz" });
    }

    const allowed = [
      "name",
      "avatar_url",
      "city",
      "lat",
      "lng",
      "height",
      "gender",
      "bio",
      "tags",
      "personality_humor",
      "personality_energy",
      "personality_lifestyle",
      "personality_first_step",
      "personality_love_language",
      "personality_weekend",
      "show_on_map",
      "pref_gender",
      "pref_age_min",
      "pref_age_max",
      "pref_distance_km",
      "pref_height_min",
      "pref_height_max",
      "vibration_enabled",
      "notifications_enabled",
      "read_receipts_enabled",
      "free_now_until",
      "free_now_activity",
      "birth_date",
      "extra_photos",
      "abstract_qa",
    ] as const;

    const profileAllowed = [
      "preferred_gender",
      "live_vibe",
      "languages",
      "looking_for",
      "personality_type",
      "alcohol_habit",
      "smoking_habit",
      "education_level",
      "family_plans",
      "communication_style",
      "pets",
      "zodiac_sign",
      "lifestyle_tags",
      "favorite_activities",
      "sports",
      "spotify_username",
      "favorite_song",
      "favorite_artist",
      "music_genres",
    ] as const;

    const me = req.user!;

    if (b.preferred_gender && !b.pref_gender) {
      b.pref_gender = b.preferred_gender;
    } else if (b.pref_gender && !b.preferred_gender) {
      b.preferred_gender = b.pref_gender;
    }

    // Sayısal tercih ve boy alanlarını güvenli tamsayı sınırlarına çek
    if ("pref_age_min" in b && b.pref_age_min != null) {
      b.pref_age_min = Math.max(18, Math.min(99, Math.round(Number(b.pref_age_min) || 18)));
    }
    if ("pref_age_max" in b && b.pref_age_max != null) {
      b.pref_age_max = Math.max(18, Math.min(100, Math.round(Number(b.pref_age_max) || 100)));
    }
    if (typeof b.pref_age_min === "number" && typeof b.pref_age_max === "number" && b.pref_age_min > b.pref_age_max) {
      const tmp = b.pref_age_min;
      b.pref_age_min = b.pref_age_max;
      b.pref_age_max = tmp;
    }
    if ("pref_distance_km" in b && b.pref_distance_km != null) {
      b.pref_distance_km = Math.max(1, Math.min(500, Math.round(Number(b.pref_distance_km) || 50)));
    }
    if ("pref_height_min" in b && b.pref_height_min != null) {
      b.pref_height_min = Math.max(120, Math.min(230, Math.round(Number(b.pref_height_min) || 130)));
    }
    if ("pref_height_max" in b && b.pref_height_max != null) {
      b.pref_height_max = Math.max(120, Math.min(230, Math.round(Number(b.pref_height_max) || 230)));
    }
    if (
      typeof b.pref_height_min === "number" &&
      typeof b.pref_height_max === "number" &&
      b.pref_height_min > b.pref_height_max
    ) {
      const tmp = b.pref_height_min;
      b.pref_height_min = b.pref_height_max;
      b.pref_height_max = tmp;
    }

    const sets: string[] = [];
    const vals: unknown[] = [];
    let i = 1;
    for (const key of allowed) {
      if (key in b) {
        sets.push(`${key} = $${i++}`);
        vals.push(b[key]);
      }
    }

    let updatedUser = me;
    if (sets.length > 0) {
      sets.push(`updated_at = NOW()`);
      vals.push(me.id);
      const q = `UPDATE users SET ${sets.join(", ")} WHERE id = $${i} RETURNING *`;
      const r = await pool.query(q, vals);
      updatedUser = rowToUser(r.rows[0]);
    }

    const pSets: string[] = [];
    const pVals: unknown[] = [];
    let pi = 1;
    const arrayCols = new Set([
      "languages",
      "lifestyle_tags",
      "favorite_activities",
      "sports",
      "music_genres",
    ]);
    for (const key of profileAllowed) {
      if (key in b) {
        let val = b[key];
        if (!arrayCols.has(key) && Array.isArray(val)) {
          val = val.join(", ");
        }
        pSets.push(key + " = $" + (pi++));
        pVals.push(val);
      }
    }

    if (pSets.length > 0) {
      pSets.push(`updated_at = NOW()`);
      pVals.push(me.id);
      await pool.query(
        `INSERT INTO user_profiles (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING`,
        [me.id]
      );
      await pool.query(
        `UPDATE user_profiles SET ${pSets.join(", ")} WHERE user_id = $${pi}`,
        pVals
      );
    }

    const profRes = await pool.query("SELECT * FROM user_profiles WHERE user_id = $1", [me.id]);
    const profile = profRes.rows[0] || {};

    // Konum güncellendiyse arka planda kesişen yolları tespit et
    if (
      updatedUser.lat != null &&
      updatedUser.lng != null &&
      ("lat" in b || "lng" in b)
    ) {
      void detectAndRecordCrossings(
        updatedUser.id,
        Number(updatedUser.lat),
        Number(updatedUser.lng),
        updatedUser.city || "İstanbul"
      ).catch(() => undefined);
    }

    const payload = {
      ...publicUser(updatedUser),
      preferred_gender: updatedUser.pref_gender || profile.preferred_gender || "everyone",
      languages: profile.languages || [],
      looking_for: profile.looking_for || null,
      live_vibe: profile.live_vibe || null,
      personality_type: profile.personality_type || null,
      alcohol_habit: profile.alcohol_habit || null,
      smoking_habit: profile.smoking_habit || null,
      education_level: profile.education_level || null,
      family_plans: profile.family_plans || null,
      communication_style: profile.communication_style || null,
      pets: profile.pets || null,
      zodiac_sign: profile.zodiac_sign || null,
      lifestyle_tags: profile.lifestyle_tags || [],
      favorite_activities: profile.favorite_activities || [],
      sports: profile.sports || [],
      spotify_username: profile.spotify_username || null,
      favorite_song: profile.favorite_song || null,
      favorite_artist: profile.favorite_artist || null,
      music_genres: profile.music_genres || [],
    };

    if (typeof req.login === "function") {
      req.login(updatedUser, (err) => {
        if (err) {
          console.warn("[users/me PATCH] Session uyarısı (JWT ile devam):", err?.message);
        }
        res.json(payload);
      });
    } else {
      res.json(payload);
    }
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Güncelleme başarısız" });
  }
});

/** Kullanıcı tercihlerini (cinsiyet, yaş, boy, mesafe) DB'den tek noktadan okuyup SQL filtreleri üretir. */
async function buildPreferenceFilters(
  userId: string,
  overrideGender?: string,
  fallbackCoords?: { lat?: number | null; lng?: number | null }
) {
  const prefRes = await pool.query(
    `SELECT COALESCE(NULLIF(u.pref_gender, ''), NULLIF(p.preferred_gender, ''), 'everyone') AS pref_gender,
            COALESCE(u.pref_age_min, 18) AS pref_age_min,
            COALESCE(u.pref_age_max, 100) AS pref_age_max,
            COALESCE(u.pref_distance_km, 50) AS pref_distance_km,
            COALESCE(u.pref_height_min, 130) AS pref_height_min,
            COALESCE(u.pref_height_max, 230) AS pref_height_max,
            u.lat AS my_lat,
            u.lng AS my_lng
     FROM users u
     LEFT JOIN user_profiles p ON p.user_id = u.id
     WHERE u.id = $1`,
    [userId]
  );

  const row = prefRes.rows[0] || {};
  const rawGender = (
    overrideGender && overrideGender !== "all" ? overrideGender : row.pref_gender || "everyone"
  )
    .toLowerCase()
    .trim();

  const rawAgeMin = Math.max(18, Math.min(100, Number(row.pref_age_min) || 18));
  const rawAgeMax = Math.max(18, Math.min(100, Number(row.pref_age_max) || 100));
  const ageMin = Math.min(rawAgeMin, rawAgeMax);
  const ageMax = Math.max(rawAgeMin, rawAgeMax);

  const rawHeightMin = Math.max(120, Math.min(240, Number(row.pref_height_min) || 130));
  const rawHeightMax = Math.max(120, Math.min(240, Number(row.pref_height_max) || 230));
  const heightMin = Math.min(rawHeightMin, rawHeightMax);
  const heightMax = Math.max(rawHeightMin, rawHeightMax);

  const rawDist = Number(row.pref_distance_km);
  // 500 = sınırsız ("max") seçimi
  const maxDistanceKm = !Number.isFinite(rawDist) || rawDist >= 500 ? null : Math.max(1, rawDist);

  const dbLat = row.my_lat != null && Number.isFinite(Number(row.my_lat)) ? Number(row.my_lat) : null;
  const dbLng = row.my_lng != null && Number.isFinite(Number(row.my_lng)) ? Number(row.my_lng) : null;
  const fbLat =
    fallbackCoords?.lat != null && Number.isFinite(Number(fallbackCoords.lat))
      ? Number(fallbackCoords.lat)
      : null;
  const fbLng =
    fallbackCoords?.lng != null && Number.isFinite(Number(fallbackCoords.lng))
      ? Number(fallbackCoords.lng)
      : null;

  // Kullanıcının konumu henüz kaydedilmemişse bile İstanbul merkezi (veya client konumu) ile gerçek mesafe filtresi uygula
  const myLat = dbLat ?? fbLat ?? 41.018;
  const myLng = dbLng ?? fbLng ?? 29.005;

  return {
    gender: rawGender,
    ageMin,
    ageMax,
    heightMin,
    heightMax,
    maxDistanceKm,
    myLat,
    myLng,
  };
}

function appendPreferenceClauses(
  prefs: Awaited<ReturnType<typeof buildPreferenceFilters>>,
  params: unknown[],
  opts?: { applyDistance?: boolean; includeDistanceSelect?: boolean }
): { whereSql: string; distanceSelectSql: string } {
  const clauses: string[] = [];

  if (prefs.gender === "female" || prefs.gender === "kadın" || prefs.gender === "kadin") {
    clauses.push(`LOWER(COALESCE(u.gender, '')) IN ('female', 'kadın', 'kadin')`);
  } else if (prefs.gender === "male" || prefs.gender === "erkek") {
    clauses.push(`LOWER(COALESCE(u.gender, '')) IN ('male', 'erkek')`);
  } else if (prefs.gender === "other" || prefs.gender === "diğer" || prefs.gender === "diger") {
    clauses.push(`LOWER(COALESCE(u.gender, '')) IN ('other', 'diğer', 'diger')`);
  }

  // Yaş aralığı filtresi: Daraltılmışsa birth_date NULL olanlar da elenir; dummy kullanıcılar dahil gerçek yaş hesabı yapılır
  const isAgeNarrowed = prefs.ageMin > 18 || prefs.ageMax < 100;
  params.push(prefs.ageMin, prefs.ageMax);
  const pAgeMin = params.length - 1;
  const pAgeMax = params.length;
  if (isAgeNarrowed) {
    clauses.push(
      `(u.birth_date IS NOT NULL AND EXTRACT(YEAR FROM AGE(CURRENT_DATE, u.birth_date))::int BETWEEN $${pAgeMin} AND $${pAgeMax})`
    );
  } else {
    clauses.push(
      `(u.birth_date IS NULL OR EXTRACT(YEAR FROM AGE(CURRENT_DATE, u.birth_date))::int BETWEEN $${pAgeMin} AND $${pAgeMax})`
    );
  }

  // Boy aralığı filtresi: Daraltılmışsa gerçekten filtrele (dummy kullanıcılar dahil)
  if (prefs.heightMin > 130 || prefs.heightMax < 210) {
    params.push(prefs.heightMin, prefs.heightMax);
    const pHMin = params.length - 1;
    const pHMax = params.length;
    clauses.push(`(u.height IS NOT NULL AND u.height BETWEEN $${pHMin} AND $${pHMax})`);
  }

  // Mesafe hesaplama & Haversine filtresi
  // ÖNEMLİ: Sorguda distanceSelectSql kullanılmıyorsa ve mesafe filtresi uygulanmıyorsa
  // parametre eklemeyiz (aksi halde Postgres "bind message supplies X parameters, requires Y" hatası verir).
  const needsDistanceFilter = opts?.applyDistance !== false && prefs.maxDistanceKm != null;
  const needsDistanceSelect = opts?.includeDistanceSelect !== false;
  let distanceSelectSql = `NULL::double precision AS distance_km`;
  if (prefs.myLat != null && prefs.myLng != null && (needsDistanceSelect || needsDistanceFilter)) {
    params.push(prefs.myLat, prefs.myLng);
    const pLat = params.length - 1;
    const pLng = params.length;
    const haversine = `(CASE WHEN u.lat IS NOT NULL AND u.lng IS NOT NULL THEN (6371.0 * ACOS(LEAST(1.0, GREATEST(-1.0, COS(RADIANS($${pLat})) * COS(RADIANS(u.lat)) * COS(RADIANS(u.lng) - RADIANS($${pLng})) + SIN(RADIANS($${pLat})) * SIN(RADIANS(u.lat)))))) ELSE NULL END)`;
    distanceSelectSql = `${haversine} AS distance_km`;

    if (needsDistanceFilter && prefs.maxDistanceKm != null) {
      params.push(prefs.maxDistanceKm);
      const pDist = params.length;
      clauses.push(`(u.lat IS NOT NULL AND u.lng IS NOT NULL AND ${haversine} <= $${pDist})`);
    }
  }

  return {
    whereSql: clauses.length > 0 ? ` AND ${clauses.join(" AND ")}` : "",
    distanceSelectSql,
  };
}

const handleNearbyUsers = async (req: express.Request, res: express.Response) => {
  try {
    if (!req.user) return res.status(401).json({ error: "Giriş gerekli" });

    const qLat = Number(req.query.lat);
    const qLng = Number(req.query.lng);
    const prefs = await buildPreferenceFilters(req.user.id, undefined, {
      lat: Number.isFinite(qLat) ? qLat : null,
      lng: Number.isFinite(qLng) ? qLng : null,
    });
    const params: unknown[] = [req.user.id];

    let boundsClause = "";
    const minLat = Number(req.query.minLat);
    const maxLat = Number(req.query.maxLat);
    const minLng = Number(req.query.minLng);
    const maxLng = Number(req.query.maxLng);
    const hasBounds =
      Number.isFinite(minLat) &&
      Number.isFinite(maxLat) &&
      Number.isFinite(minLng) &&
      Number.isFinite(maxLng);

    if (hasBounds) {
      params.push(minLat, maxLat, minLng, maxLng);
      boundsClause = ` AND u.lat BETWEEN $${params.length - 3} AND $${params.length - 2} AND u.lng BETWEEN $${params.length - 1} AND $${params.length}`;
    }

    // Kullanıcı başka bir şehri aramadıysa (ignoreDistance=1 değilse) mesafe tercihini de gerçekten uygula
    const ignoreDistance = req.query.ignoreDistance === "1";
    const { whereSql, distanceSelectSql } = appendPreferenceClauses(prefs, params, {
      applyDistance: !ignoreDistance,
    });

    const r = await pool.query(
      `SELECT u.id, u.name, u.avatar_url, u.lat, u.lng, u.gender, u.city, u.birth_date, u.height,
              u.is_verified, p.live_vibe, ${distanceSelectSql},
              ph.url AS first_photo
       FROM users u
       LEFT JOIN user_profiles p ON p.user_id = u.id
       LEFT JOIN LATERAL (
         SELECT url FROM user_photos WHERE user_id = u.id ORDER BY order_index ASC LIMIT 1
       ) ph ON TRUE
       WHERE u.show_on_map = true
         AND u.is_banned = false
         AND u.role != 'admin'
         AND u.lat IS NOT NULL
         AND u.lng IS NOT NULL
         AND u.id != $1
         AND u.id NOT IN (SELECT blocked_id FROM blocks WHERE blocker_id = $1)
         AND u.id NOT IN (SELECT blocker_id FROM blocks WHERE blocked_id = $1)
         ${boundsClause}
         ${whereSql}
       ORDER BY u.last_active_at DESC NULLS LAST
       LIMIT 200`,
      params
    );
    const out = r.rows.map((row) => {
      const rawAvatar = row.first_photo || row.avatar_url;
      return {
        id: row.id,
        name: row.name,
        avatar_url: optimizeServerImageUrl(rawAvatar, "card"),
        lat: row.lat,
        lng: row.lng,
        gender: row.gender,
        city: row.city,
        age: ageFromBirth(row.birth_date),
        height: row.height ?? null,
        distance_km: row.distance_km != null ? Number(Number(row.distance_km).toFixed(1)) : null,
        is_verified: Boolean(row.is_verified),
        live_vibe: row.live_vibe || null,
      };
    });
    res.json(out);
  } catch (e) {
    console.error("[users/nearby] hata:", e);
    res.status(500).json({ error: "Yakındaki kullanıcılar yüklenemedi" });
  }
};

app.get("/api/users/nearby", requireLogin, handleNearbyUsers);
app.get("/api/users/map", requireLogin, handleNearbyUsers);

app.get("/api/users/swipe", requireLogin, async (req, res) => {
  try {
    if (!req.user) return res.status(401).end();
    const genderQuery = req.query.gender as string | undefined;
    const prefs = await buildPreferenceFilters(req.user.id, genderQuery);
    const params: unknown[] = [req.user.id];
    const { whereSql, distanceSelectSql } = appendPreferenceClauses(prefs, params, {
      applyDistance: true,
    });

    const r = await pool.query(
      `SELECT u.id, u.name, u.avatar_url, u.city, u.lat, u.lng, u.height, u.gender, u.bio, u.tags,
              u.personality_humor, u.personality_energy, u.personality_lifestyle,
              u.personality_first_step, u.personality_love_language, u.personality_weekend,
              u.birth_date, u.is_verified, u.last_active_at, u.free_now_until, u.free_now_activity, ${distanceSelectSql},
              p.preferred_gender, p.languages, p.looking_for, p.live_vibe, p.personality_type,
              p.alcohol_habit, p.smoking_habit, p.education_level, p.family_plans,
              p.communication_style, p.pets, p.zodiac_sign, p.lifestyle_tags,
              p.favorite_activities, p.sports, p.spotify_username, p.favorite_song, p.favorite_artist, p.music_genres,
              COALESCE(ph.photos, '[]'::json) AS photos,
              (SELECT COUNT(*)::int FROM messages m WHERE m.sender_id = u.id) AS sent_msg_count,
              pc.crossing_count, pc.last_location_name AS crossing_location, pc.last_crossed_at AS crossing_at
       FROM users u
       LEFT JOIN user_profiles p ON p.user_id = u.id
       LEFT JOIN path_crossings pc ON (pc.user_a = LEAST($1::uuid, u.id) AND pc.user_b = GREATEST($1::uuid, u.id))
       LEFT JOIN LATERAL (
         SELECT json_agg(url ORDER BY order_index ASC) AS photos
         FROM user_photos
         WHERE user_id = u.id
       ) ph ON TRUE
       WHERE u.id != $1
       AND u.is_banned = false
       AND u.role != 'admin'
       AND u.id NOT IN (SELECT to_user FROM likes WHERE from_user = $1)
       AND u.id NOT IN (SELECT blocked_id FROM blocks WHERE blocker_id = $1)
       AND u.id NOT IN (SELECT blocker_id FROM blocks WHERE blocked_id = $1)
       ${whereSql}
       ORDER BY RANDOM()
       LIMIT 30`,
      params
    );
    const out = r.rows.map((row) => {
      const rawPhotos: string[] =
        Array.isArray(row.photos) && row.photos.length > 0
          ? row.photos
          : row.avatar_url
            ? [row.avatar_url]
            : [];
      const optimizedPhotos = rawPhotos
        .map((url) => optimizeServerImageUrl(url, "detail") || url)
        .filter(Boolean);
      const firstPhoto = optimizeServerImageUrl(rawPhotos[0] || row.avatar_url, "card");

      return {
        id: row.id,
        name: row.name,
        avatar_url: firstPhoto,
        city: row.city,
        lat: row.lat,
        lng: row.lng,
        height: row.height ?? null,
        gender: row.gender,
        bio: row.bio,
        tags: row.tags || [],
        personality_humor: row.personality_humor ?? 50,
        personality_energy: row.personality_energy ?? 50,
        personality_lifestyle: row.personality_lifestyle ?? 50,
        personality_first_step: row.personality_first_step ?? 50,
        personality_love_language: row.personality_love_language ?? 50,
        personality_weekend: row.personality_weekend ?? 50,
        birth_date: row.birth_date,
        is_verified: Boolean(row.is_verified),
        last_active_at: row.last_active_at || null,
        active_responder: (row.sent_msg_count || 0) >= 2,
        free_now_until: row.free_now_until || null,
        free_now_activity: row.free_now_activity || null,
        crossing: row.crossing_count
          ? {
              count: row.crossing_count,
              last_location_name: row.crossing_location || null,
              last_crossed_at: row.crossing_at || null,
            }
          : null,
        age: ageFromBirth(row.birth_date),
        distance_km: row.distance_km != null ? Number(Number(row.distance_km).toFixed(1)) : null,
        first_photo: firstPhoto,
        photos: optimizedPhotos,
        preferred_gender: row.preferred_gender,
        languages: row.languages || [],
        looking_for: row.looking_for,
        live_vibe: row.live_vibe,
        personality_type: row.personality_type,
        alcohol_habit: row.alcohol_habit,
        smoking_habit: row.smoking_habit,
        education_level: row.education_level,
        family_plans: row.family_plans,
        communication_style: row.communication_style,
        pets: row.pets,
        zodiac_sign: row.zodiac_sign,
        lifestyle_tags: row.lifestyle_tags || [],
        favorite_activities: row.favorite_activities || [],
        sports: row.sports || [],
        spotify_username: row.spotify_username || null,
        favorite_song: row.favorite_song || null,
        favorite_artist: row.favorite_artist || null,
        music_genres: row.music_genres || [],
      };
    });
    res.json(out);
  } catch (e) {
    console.error("[users/swipe] hata:", e);
    res.status(500).json({ error: "Profiller yüklenemedi" });
  }
});

app.post("/api/likes", requireLogin, async (req, res) => {
  try {
    if (!req.user) return res.status(401).end();
    const { to_user, type } = req.body as { to_user?: string; type?: string };
    if (!to_user || !type) return res.status(400).json({ error: "Eksik parametre" });
    if (to_user === req.user.id) return res.status(400).json({ error: "Geçersiz" });

    await pool.query(
      `INSERT INTO likes (from_user, to_user, type, created_at) VALUES ($1, $2, $3, NOW())
       ON CONFLICT (from_user, to_user) DO UPDATE SET type = EXCLUDED.type, created_at = NOW()`,
      [req.user.id, to_user, type]
    );

    let matched = false;
    let threadId: string | null = null;

    if (type === "like") {
      await pool.query(
        `INSERT INTO notifications (user_id, actor_id, action) VALUES ($1, $2, $3)`,
        [to_user, req.user.id, "seni beğendi"]
      );

      const mutual = await pool.query(
        `SELECT 1 FROM likes WHERE from_user = $1 AND to_user = $2 AND type = 'like'`,
        [to_user, req.user.id]
      );

      if (mutual.rows.length > 0) {
        matched = true;
        const [a, b] = sortPair(req.user.id, to_user);
        const th = await pool.query(
          `INSERT INTO chat_threads (user_a, user_b) VALUES ($1, $2)
           ON CONFLICT (user_a, user_b) DO NOTHING
           RETURNING id`,
          [a, b]
        );
        if (th.rows[0]) threadId = String(th.rows[0].id);
        else {
          const ex = await pool.query(
            `SELECT id FROM chat_threads WHERE user_a = $1 AND user_b = $2`,
            [a, b]
          );
          threadId = ex.rows[0] ? String(ex.rows[0].id) : null;
        }
      }
    }

    res.json({ ok: true, matched, thread_id: threadId });
  } catch (e) {
    console.error("[likes POST] hata:", e);
    res.status(500).json({ error: "Oylama kaydedilemedi" });
  }
});

// --- GEÇMİŞ KARARLARIM (DECISION HISTORY) ---
app.get("/api/decisions", requireLogin, async (req, res) => {
  try {
    const uid = req.user!.id;
    const filter = String(req.query.filter || "all").toLowerCase();

    let extraClause = "";
    if (filter === "like") extraClause = ` AND l.type = 'like'`;
    else if (filter === "pass") extraClause = ` AND l.type = 'pass'`;
    else if (filter === "matched") {
      extraClause = ` AND l.type = 'like' AND EXISTS (SELECT 1 FROM likes l2 WHERE l2.from_user = l.to_user AND l2.to_user = $1 AND l2.type = 'like')`;
    }

    const r = await pool.query(
      `SELECT l.to_user AS target_user_id, l.type, l.created_at,
              u.name, u.city, u.birth_date, u.is_verified,
              COALESCE((SELECT url FROM user_photos WHERE user_id = u.id ORDER BY order_index ASC LIMIT 1), u.avatar_url) AS avatar_url,
              p.live_vibe,
              EXISTS (SELECT 1 FROM likes l2 WHERE l2.from_user = l.to_user AND l2.to_user = $1 AND l2.type = 'like') AND l.type = 'like' AS matched,
              (SELECT id FROM chat_threads ct WHERE (ct.user_a = $1 AND ct.user_b = l.to_user) OR (ct.user_b = $1 AND ct.user_a = l.to_user) LIMIT 1) AS thread_id
       FROM likes l
       JOIN users u ON u.id = l.to_user
       LEFT JOIN user_profiles p ON p.user_id = u.id
       WHERE l.from_user = $1
         AND u.is_banned = FALSE
         AND u.id NOT IN (SELECT blocked_id FROM blocks WHERE blocker_id = $1)
         AND u.id NOT IN (SELECT blocker_id FROM blocks WHERE blocked_id = $1)
         ${extraClause}
       ORDER BY l.created_at DESC
       LIMIT 100`,
      [uid]
    );

    res.json(
      r.rows.map((row) => ({
        target_user_id: row.target_user_id,
        type: row.type as "like" | "pass",
        created_at: row.created_at,
        name: row.name,
        city: row.city,
        age: ageFromBirth(row.birth_date),
        avatar_url: row.avatar_url,
        is_verified: Boolean(row.is_verified),
        live_vibe: row.live_vibe || null,
        matched: Boolean(row.matched),
        thread_id: row.thread_id || null,
      }))
    );
  } catch (e) {
    console.error("[decisions GET] hata:", e);
    res.status(500).json({ error: "Geçmiş kararlar alınamadı" });
  }
});

app.patch("/api/decisions/:targetUserId", requireLogin, async (req, res) => {
  try {
    const uid = req.user!.id;
    const targetUserId = String(req.params.targetUserId);
    const { type } = req.body as { type?: "like" | "pass" | "reset" };

    if (!type || !["like", "pass", "reset"].includes(type)) {
      return res.status(400).json({ error: "Geçersiz karar türü" });
    }

    if (type === "reset") {
      await pool.query(`DELETE FROM likes WHERE from_user = $1 AND to_user = $2`, [uid, targetUserId]);
      return res.json({ ok: true, type: "reset", matched: false, thread_id: null });
    }

    await pool.query(
      `INSERT INTO likes (from_user, to_user, type, created_at) VALUES ($1, $2, $3, NOW())
       ON CONFLICT (from_user, to_user) DO UPDATE SET type = EXCLUDED.type, created_at = NOW()`,
      [uid, targetUserId, type]
    );

    let matched = false;
    let threadId: string | null = null;
    if (type === "like") {
      const mutual = await pool.query(
        `SELECT 1 FROM likes WHERE from_user = $1 AND to_user = $2 AND type = 'like'`,
        [targetUserId, uid]
      );
      if (mutual.rows.length > 0) {
        matched = true;
        const [a, b] = sortPair(uid, targetUserId);
        const th = await pool.query(
          `INSERT INTO chat_threads (user_a, user_b) VALUES ($1, $2)
           ON CONFLICT (user_a, user_b) DO NOTHING RETURNING id`,
          [a, b]
        );
        if (th.rows[0]) threadId = String(th.rows[0].id);
        else {
          const ex = await pool.query(
            `SELECT id FROM chat_threads WHERE user_a = $1 AND user_b = $2`,
            [a, b]
          );
          threadId = ex.rows[0] ? String(ex.rows[0].id) : null;
        }
      }
    }

    res.json({ ok: true, type, matched, thread_id: threadId });
  } catch (e) {
    console.error("[decisions PATCH] hata:", e);
    res.status(500).json({ error: "Karar güncellenemedi" });
  }
});

// --- CHAT + OKUNDU / İLETİLDİ + KARŞILIKLI GİZLİLİK + OKUNMAMIŞ SAYACI ---

app.get("/api/chat/unread-count", requireLogin, async (req, res) => {
  try {
    const uid = req.user!.id;
    const r = await pool.query(
      `SELECT COUNT(*)::int AS count
       FROM messages m
       JOIN chat_threads t ON t.id = m.thread_id
       WHERE (t.user_a = $1 OR t.user_b = $1)
         AND m.sender_id != $1
         AND m.read_at IS NULL`,
      [uid]
    );
    res.json({ count: r.rows[0]?.count || 0 });
  } catch (e) {
    console.error("[chat/unread-count] hata:", e);
    res.json({ count: 0 });
  }
});

app.get("/api/chat/threads", requireLogin, async (req, res) => {
  try {
    const uid = req.user!.id;
    const myReceiptsEnabled = req.user!.read_receipts_enabled !== false;

    const r = await pool.query(
      `SELECT t.id AS thread_id,
              t.created_at,
              u.id AS other_id,
              u.name AS other_name,
              u.avatar_url AS other_avatar,
              u.city AS other_city,
              u.is_verified AS other_verified,
              COALESCE(u.read_receipts_enabled, TRUE) AS other_read_receipts,
              ph.url AS other_first_photo,
              lm.sender_id AS last_sender_id,
              lm.body AS last_message,
              lm.delivered_at AS last_delivered_at,
              lm.read_at AS last_read_at,
              lm.created_at AS last_at,
              (SELECT COUNT(*)::int FROM messages m WHERE m.thread_id = t.id AND m.sender_id != $1 AND m.read_at IS NULL) AS unread_count
       FROM chat_threads t
       JOIN users u ON u.id = CASE WHEN t.user_a = $1 THEN t.user_b ELSE t.user_a END
       LEFT JOIN LATERAL (
         SELECT url FROM user_photos WHERE user_id = u.id ORDER BY order_index ASC LIMIT 1
       ) ph ON TRUE
       LEFT JOIN LATERAL (
         SELECT sender_id, body, delivered_at, read_at, created_at
         FROM messages
         WHERE thread_id = t.id
         ORDER BY created_at DESC
         LIMIT 1
       ) lm ON TRUE
       WHERE t.user_a = $1 OR t.user_b = $1
       ORDER BY COALESCE(lm.created_at, t.created_at) DESC`,
      [uid]
    );

    const out = r.rows.map((row) => {
      const canSeeReceipts = myReceiptsEnabled && row.other_read_receipts !== false;
      let lastStatus: "sent" | "delivered" | "read" | "unread" | null = null;
      if (row.last_message != null) {
        if (row.last_sender_id === uid) {
          if (canSeeReceipts && row.last_read_at) lastStatus = "read";
          else if (row.last_delivered_at) lastStatus = "delivered";
          else lastStatus = "sent";
        } else {
          lastStatus = row.unread_count > 0 ? "unread" : "read";
        }
      }

      return {
        thread_id: row.thread_id,
        other: {
          id: row.other_id,
          name: row.other_name,
          avatar_url: optimizeServerImageUrl(row.other_first_photo || row.other_avatar, "avatar"),
          city: row.other_city,
          is_verified: Boolean(row.other_verified),
        },
        last_message: row.last_message ?? null,
        last_sender_id: row.last_sender_id ?? null,
        last_status: lastStatus,
        last_at: row.last_at ?? null,
        unread_count: row.unread_count || 0,
        can_see_read_receipts: canSeeReceipts,
      };
    });

    res.json(out);
  } catch (e) {
    console.error("[chat/threads] hata:", e);
    res.status(500).json({ error: "Sohbetler alınamadı" });
  }
});

app.get("/api/chat/:threadId/messages", requireLogin, async (req, res) => {
  try {
    const uid = req.user!.id;
    const { threadId } = req.params;
    const p = await pool.query(
      `SELECT id, user_a, user_b FROM chat_threads WHERE id = $1 AND (user_a = $2 OR user_b = $2)`,
      [threadId, uid]
    );
    if (!p.rows.length) return res.status(403).json({ error: "Erişim yok" });

    const thread = p.rows[0];
    const otherId = thread.user_a === uid ? thread.user_b : thread.user_a;

    // Gelen okunmamış mesajları okundu işaretle (okunmamış sayacı temizlenir)
    await pool.query(
      `UPDATE messages SET read_at = NOW(), delivered_at = COALESCE(delivered_at, NOW())
       WHERE thread_id = $1 AND sender_id != $2 AND read_at IS NULL`,
      [threadId, uid]
    );

    const [otherRes, msgRes] = await Promise.all([
      pool.query(
        `SELECT u.id, u.name, u.avatar_url, u.city, u.is_verified, u.last_active_at,
                u.personality_humor, u.personality_energy, u.personality_lifestyle,
                u.personality_first_step, u.personality_love_language, u.personality_weekend,
                COALESCE(u.read_receipts_enabled, TRUE) AS read_receipts_enabled,
                p.live_vibe, p.looking_for, p.lifestyle_tags, p.favorite_activities, p.sports,
                (SELECT url FROM user_photos WHERE user_id = u.id ORDER BY order_index ASC LIMIT 1) AS first_photo
         FROM users u
         LEFT JOIN user_profiles p ON p.user_id = u.id
         WHERE u.id = $1`,
        [otherId]
      ),
      pool.query(
        `SELECT id, sender_id, body, delivered_at, read_at, created_at
         FROM messages WHERE thread_id = $1 ORDER BY created_at ASC`,
        [threadId]
      ),
    ]);

    const otherRow = otherRes.rows[0] || null;
    // KARŞILIKLI GİZLİLİK KURALI: Her iki taraf da açmadıysa okundu bilgisi gizlenir
    const canSeeReadReceipts =
      req.user!.read_receipts_enabled !== false &&
      (otherRow ? otherRow.read_receipts_enabled !== false : true);

    const messages = msgRes.rows.map((m) => {
      const effectiveReadAt = canSeeReadReceipts ? m.read_at : null;
      const status: "sent" | "delivered" | "read" = effectiveReadAt
        ? "read"
        : m.delivered_at
          ? "delivered"
          : "sent";
      return {
        id: m.id,
        sender_id: m.sender_id,
        body: m.body,
        created_at: m.created_at,
        delivered_at: m.delivered_at,
        read_at: effectiveReadAt,
        status,
      };
    });

    res.json({
      messages,
      can_see_read_receipts: canSeeReadReceipts,
      other: otherRow
        ? {
            id: otherRow.id,
            name: otherRow.name,
            avatar_url: optimizeServerImageUrl(otherRow.first_photo || otherRow.avatar_url, "avatar"),
            city: otherRow.city,
            is_verified: Boolean(otherRow.is_verified),
            last_active_at: otherRow.last_active_at || null,
            live_vibe: otherRow.live_vibe || null,
            looking_for: otherRow.looking_for || null,
            lifestyle_tags: otherRow.lifestyle_tags || [],
            favorite_activities: otherRow.favorite_activities || [],
            sports: otherRow.sports || [],
            personality_humor: otherRow.personality_humor ?? 50,
            personality_energy: otherRow.personality_energy ?? 50,
            personality_lifestyle: otherRow.personality_lifestyle ?? 50,
            personality_first_step: otherRow.personality_first_step ?? 50,
            personality_love_language: otherRow.personality_love_language ?? 50,
            personality_weekend: otherRow.personality_weekend ?? 50,
          }
        : null,
    });
  } catch (e) {
    console.error("[chat/messages GET] hata:", e);
    res.status(500).json({ error: "Mesajlar alınamadı" });
  }
});

app.post("/api/chat/:threadId/read", requireLogin, async (req, res) => {
  try {
    const uid = req.user!.id;
    const { threadId } = req.params;
    const p = await pool.query(
      `SELECT id FROM chat_threads WHERE id = $1 AND (user_a = $2 OR user_b = $2)`,
      [threadId, uid]
    );
    if (!p.rows.length) return res.status(403).json({ error: "Erişim yok" });

    await pool.query(
      `UPDATE messages SET read_at = NOW(), delivered_at = COALESCE(delivered_at, NOW())
       WHERE thread_id = $1 AND sender_id != $2 AND read_at IS NULL`,
      [threadId, uid]
    );
    const ablyKey = process.env.ably_token;
    if (isValidAblyKey(ablyKey) && req.user!.read_receipts_enabled !== false) {
      try {
        const rest = new AblyRest({ key: ablyKey });
        await rest.channels.get(`chat:${threadId}`).publish("read", { reader_id: uid, read_at: new Date().toISOString() });
      } catch {
        /* ignore */
      }
    }
    res.json({ ok: true });
  } catch (e) {
    console.error("[chat/read POST] hata:", e);
    res.status(500).json({ error: "Okundu işareti kaydedilemedi" });
  }
});

/** Anti-Ghosting: Nazik Kapanış — karşı tarafı havada bırakmadan saygılı bir veda mesajı gönderir */
app.post("/api/chat/:threadId/close", requireLogin, async (req, res) => {
  try {
    const uid = req.user!.id;
    const { threadId } = req.params;
    const { note } = req.body as { note?: string };
    const p = await pool.query(
      `SELECT id, user_a, user_b FROM chat_threads WHERE id = $1 AND (user_a = $2 OR user_b = $2)`,
      [threadId, uid]
    );
    if (!p.rows.length) return res.status(403).json({ error: "Erişim yok" });
    const otherId = p.rows[0].user_a === uid ? p.rows[0].user_b : p.rows[0].user_a;

    const cleanNote =
      typeof note === "string" && note.trim()
        ? note.trim().slice(0, 280)
        : "Tanıştığıma memnun oldum ama aradığım enerjiyi hissedemedim. Sana harika bir yolculuk dilerim! ✨";

    await pool.query(
      `INSERT INTO messages (thread_id, sender_id, body, delivered_at) VALUES ($1, $2, $3, NOW())`,
      [threadId, uid, `🕊️ ${cleanNote}`]
    );
    await pool.query(
      `INSERT INTO likes (from_user, to_user, type, created_at) VALUES ($1, $2, 'pass', NOW())
       ON CONFLICT (from_user, to_user) DO UPDATE SET type = 'pass', created_at = NOW()`,
      [uid, otherId]
    );
    res.json({ ok: true });
  } catch (e) {
    console.error("[chat/close POST] hata:", e);
    res.status(500).json({ error: "Sohbet kapatılamadı" });
  }
});

app.post("/api/chat/:threadId/messages", requireLogin, async (req, res) => {
  try {
    if (!req.user) return res.status(401).end();
    const { threadId } = req.params;
    const { body } = req.body as { body?: string };
    if (!body?.trim()) return res.status(400).json({ error: "Mesaj boş" });
    const p = await pool.query(
      `SELECT id FROM chat_threads WHERE id = $1 AND (user_a = $2 OR user_b = $2)`,
      [threadId, req.user.id]
    );
    if (!p.rows.length) return res.status(403).json({ error: "Erişim yok" });
    const ins = await pool.query(
      `INSERT INTO messages (thread_id, sender_id, body, delivered_at) VALUES ($1, $2, $3, NOW()) RETURNING *`,
      [threadId, req.user.id, body.trim()]
    );
    const msg = {
      ...ins.rows[0],
      read_at: null,
      status: "delivered" as const,
    };
    const ablyKey = process.env.ably_token;
    if (isValidAblyKey(ablyKey)) {
      try {
        const rest = new AblyRest({ key: ablyKey });
        const channel = rest.channels.get(`chat:${threadId}`);
        await channel.publish("message", msg);
      } catch (e) {
        console.error("Ably publish", e);
      }
    }
    res.json(msg);
  } catch (e) {
    console.error("[chat/messages POST] hata:", e);
    res.status(500).json({ error: "Mesaj gönderilemedi" });
  }
});

app.post("/api/chat/threads", requireLogin, async (req, res) => {
  if (!req.user) return res.status(401).end();
  const { other_user_id } = req.body as { other_user_id?: string };
  if (!other_user_id) return res.status(400).json({ error: "Eksik" });
  const [a, b] = sortPair(req.user.id, other_user_id);
  const th = await pool.query(
    `INSERT INTO chat_threads (user_a, user_b) VALUES ($1, $2)
     ON CONFLICT (user_a, user_b) DO NOTHING
     RETURNING id`,
    [a, b]
  );
  if (th.rows[0]) return res.json({ thread_id: th.rows[0].id });
  const ex = await pool.query(`SELECT id FROM chat_threads WHERE user_a = $1 AND user_b = $2`, [a, b]);
  res.json({ thread_id: ex.rows[0].id });
});

app.get("/api/ably/token", requireLogin, async (req, res) => {
  try {
    const key = process.env.ably_token;
    if (!isValidAblyKey(key)) return res.status(503).json({ error: "Ably yapılandırması eksik veya geçersiz" });
    const rest = new AblyRest({ key });
    const auth = rest.auth as unknown as {
      createTokenRequest: (
        params: { clientId: string },
        cb: (err: Error | null, result?: Record<string, unknown>) => void
      ) => void;
    };
    const tokenRequest = await new Promise<Record<string, unknown>>((resolve, reject) => {
      auth.createTokenRequest({ clientId: req.user!.id }, (err, result) => {
        if (err || !result) reject(err || new Error("token"));
        else resolve(result);
      });
    });
    res.json(tokenRequest);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Token alınamadı" });
  }
});

app.get("/api/vibe/posts", requireLogin, async (req, res) => {
  try {
    const params: unknown[] = [req.user!.id];
    let boundsClause = "";
    const minLat = Number(req.query.minLat);
    const maxLat = Number(req.query.maxLat);
    const minLng = Number(req.query.minLng);
    const maxLng = Number(req.query.maxLng);
    if (
      Number.isFinite(minLat) &&
      Number.isFinite(maxLat) &&
      Number.isFinite(minLng) &&
      Number.isFinite(maxLng)
    ) {
      params.push(minLat, maxLat, minLng, maxLng);
      boundsClause = ` AND p.lat IS NOT NULL AND p.lng IS NOT NULL AND p.lat BETWEEN $2 AND $3 AND p.lng BETWEEN $4 AND $5`;
    }

    const r = await pool.query(
      `SELECT p.id, p.user_id, p.title, p.emoji, p.location_tag,
              COALESCE(p.lat, u.lat) AS lat,
              COALESCE(p.lng, u.lng) AS lng,
              COALESCE(p.category, 'general') AS category,
              p.expires_at, p.created_at,
              u.name AS author_name,
              COALESCE((SELECT url FROM user_photos WHERE user_id = u.id ORDER BY order_index ASC LIMIT 1), u.avatar_url) AS author_avatar,
              u.city AS author_city,
              u.is_verified AS author_verified,
              (SELECT COUNT(*)::int FROM vibe_messages vm WHERE vm.vibe_id = p.id) AS message_count,
              (SELECT vm.body FROM vibe_messages vm WHERE vm.vibe_id = p.id ORDER BY vm.created_at DESC LIMIT 1) AS last_message
       FROM vibe_posts p
       JOIN users u ON u.id = p.user_id
       WHERE p.is_active = TRUE
         AND (p.expires_at IS NULL OR p.expires_at > NOW())
         AND u.is_banned = FALSE
         AND u.id NOT IN (SELECT blocked_id FROM blocks WHERE blocker_id = $1)
         AND u.id NOT IN (SELECT blocker_id FROM blocks WHERE blocked_id = $1)
         ${boundsClause}
       ORDER BY p.created_at DESC
       LIMIT 100`,
      params
    );
    res.json(
      r.rows.map((row) => ({
        ...row,
        emoji: resolveVibeEmoji(row.emoji, row.category),
        author_avatar: optimizeServerImageUrl(row.author_avatar, "avatar"),
      }))
    );
  } catch (e) {
    console.error("[vibe/posts GET] hata:", e);
    res.status(500).json({ error: "Vibe akışı yüklenemedi" });
  }
});

app.post("/api/vibe/posts", requireLogin, async (req, res) => {
  try {
    if (!req.user) return res.status(401).json({ error: "Giriş gerekli" });
    const { title, emoji, location_tag, lat, lng, category } = req.body as {
      title?: string;
      emoji?: string | null;
      location_tag?: string | null;
      lat?: number | null;
      lng?: number | null;
      category?: string | null;
    };

    const resolvedEmoji = resolveVibeEmoji(emoji, category);
    const rawTitle = typeof title === "string" ? title.trim() : "";
    const cleanTitle = rawTitle || `${resolvedEmoji} Buradayım!`;
    if (cleanTitle.length > 240) {
      return res.status(400).json({ error: "Vibe başlığı en fazla 240 karakter olabilir." });
    }

    const cleanLoc =
      typeof location_tag === "string" && location_tag.trim()
        ? location_tag.trim()
        : req.user.city || "İstanbul";

    const parsedLat = lat != null && Number.isFinite(Number(lat)) ? Number(lat) : req.user.lat ?? 41.0082;
    const parsedLng = lng != null && Number.isFinite(Number(lng)) ? Number(lng) : req.user.lng ?? 28.9784;
    const cleanCategory = typeof category === "string" && category.trim() ? category.trim() : "general";

    const settings = await getAppSettings();
    const ttlHours = Math.max(1, Number(settings.vibe_ttl_hours) || 24);
    const expiresAt = new Date(Date.now() + ttlHours * 60 * 60 * 1000);

    const ins = await pool.query(
      `INSERT INTO vibe_posts (user_id, title, emoji, location_tag, lat, lng, category, expires_at, is_active)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, TRUE)
       RETURNING *`,
      [req.user.id, cleanTitle, resolvedEmoji, cleanLoc, parsedLat, parsedLng, cleanCategory, expiresAt]
    );

    const row = ins.rows[0];
    const photoRes = await pool.query(
      `SELECT url FROM user_photos WHERE user_id = $1 ORDER BY order_index ASC LIMIT 1`,
      [req.user.id]
    );

    res.status(201).json({
      ...row,
      emoji: resolvedEmoji,
      message_count: 0,
      last_message: null,
      author_name: req.user.name || "Kullanıcı",
      author_avatar: optimizeServerImageUrl(photoRes.rows[0]?.url || req.user.avatar_url, "avatar"),
      author_city: req.user.city || null,
      author_verified: Boolean(req.user.is_verified),
    });
  } catch (e: any) {
    console.error("[vibe/posts POST] hata:", e);
    res.status(500).json({
      error: "Vibe kaydedilirken bir sunucu hatası oluştu. Lütfen tekrar deneyin.",
      detail: process.env.NODE_ENV !== "production" ? e?.message : undefined,
    });
  }
});

app.delete("/api/vibe/posts/:postId", requireLogin, async (req, res) => {
  try {
    const { postId } = req.params;
    const existing = await pool.query(`SELECT user_id FROM vibe_posts WHERE id = $1`, [postId]);
    if (!existing.rows[0]) return res.status(404).json({ error: "Vibe bulunamadı" });
    if (existing.rows[0].user_id !== req.user!.id && req.user!.role !== "admin") {
      return res.status(403).json({ error: "Bu vibe gönderisini silme yetkiniz yok" });
    }
    await pool.query(`DELETE FROM vibe_posts WHERE id = $1`, [postId]);
    res.json({ ok: true, id: postId });
  } catch (e) {
    console.error("[vibe/posts DELETE] hata:", e);
    res.status(500).json({ error: "Vibe silinemedi" });
  }
});

app.get("/api/vibe/posts/:postId", requireLogin, async (req, res) => {
  try {
    const r = await pool.query(
      `SELECT p.*,
              COALESCE(p.lat, u.lat) AS lat,
              COALESCE(p.lng, u.lng) AS lng,
              u.name AS author_name,
              COALESCE((SELECT url FROM user_photos WHERE user_id = u.id ORDER BY order_index ASC LIMIT 1), u.avatar_url) AS author_avatar,
              u.city AS author_city,
              u.tags AS author_tags,
              u.is_verified AS author_verified,
              (SELECT COUNT(*)::int FROM vibe_messages vm WHERE vm.vibe_id = p.id) AS message_count
       FROM vibe_posts p
       JOIN users u ON u.id = p.user_id
       WHERE p.id = $1`,
      [req.params.postId]
    );
    if (!r.rows.length) return res.status(404).json({ error: "Bulunamadı" });
    const postRow = r.rows[0];
    res.json({
      ...postRow,
      emoji: resolveVibeEmoji(postRow.emoji, postRow.category),
      author_avatar: optimizeServerImageUrl(postRow.author_avatar, "avatar"),
    });
  } catch (e) {
    console.error("[vibe/posts/:postId] hata:", e);
    res.status(500).json({ error: "Vibe detayı alınamadı" });
  }
});

// --- VIBE ORTAK SOHBETİ (GRUP / ETKİNLİK SOHBETİ) ---
app.get("/api/vibe/posts/:postId/messages", requireLogin, async (req, res) => {
  try {
    const { postId } = req.params;
    const exists = await pool.query(`SELECT id FROM vibe_posts WHERE id = $1`, [postId]);
    if (!exists.rows.length) return res.status(404).json({ error: "Vibe bulunamadı" });

    const r = await pool.query(
      `SELECT vm.id, vm.vibe_id, vm.sender_id, vm.body, vm.created_at,
              u.name AS sender_name,
              u.is_verified AS sender_verified,
              COALESCE((SELECT url FROM user_photos WHERE user_id = u.id ORDER BY order_index ASC LIMIT 1), u.avatar_url) AS sender_avatar
       FROM vibe_messages vm
       JOIN users u ON u.id = vm.sender_id
       WHERE vm.vibe_id = $1
         AND u.is_banned = FALSE
       ORDER BY vm.created_at ASC
       LIMIT 200`,
      [postId]
    );
    res.json(r.rows);
  } catch (e) {
    console.error("[vibe/messages GET] hata:", e);
    res.status(500).json({ error: "Vibe sohbet mesajları alınamadı" });
  }
});

app.post("/api/vibe/posts/:postId/messages", requireLogin, async (req, res) => {
  try {
    const { postId } = req.params;
    const { body } = req.body as { body?: string };
    const cleanBody = typeof body === "string" ? body.trim() : "";
    if (!cleanBody) return res.status(400).json({ error: "Mesaj boş olamaz" });
    if (cleanBody.length > 500) return res.status(400).json({ error: "Mesaj en fazla 500 karakter olabilir" });

    const postRes = await pool.query(`SELECT id, user_id, title FROM vibe_posts WHERE id = $1`, [postId]);
    if (!postRes.rows.length) return res.status(404).json({ error: "Vibe bulunamadı" });
    const post = postRes.rows[0];

    const ins = await pool.query(
      `INSERT INTO vibe_messages (vibe_id, sender_id, body) VALUES ($1, $2, $3) RETURNING *`,
      [postId, req.user!.id, cleanBody]
    );

    const photoRes = await pool.query(
      `SELECT url FROM user_photos WHERE user_id = $1 ORDER BY order_index ASC LIMIT 1`,
      [req.user!.id]
    );

    const enriched = {
      ...ins.rows[0],
      sender_name: req.user!.name || "Kullanıcı",
      sender_avatar: photoRes.rows[0]?.url || req.user!.avatar_url || null,
      sender_verified: Boolean(req.user!.is_verified),
    };

    // Vibe sahibine bildirim gönder (kendi mesajı değilse)
    if (post.user_id && post.user_id !== req.user!.id) {
      pool
        .query(
          `INSERT INTO notifications (user_id, actor_id, action) VALUES ($1, $2, $3)`,
          [post.user_id, req.user!.id, `vibe sohbetine yazdı: "${cleanBody.slice(0, 40)}"`]
        )
        .catch(() => undefined);
    }

    const ablyKey = process.env.ably_token;
    if (isValidAblyKey(ablyKey)) {
      try {
        const rest = new AblyRest({ key: ablyKey });
        await rest.channels.get(`vibe:${postId}`).publish("message", enriched);
      } catch (e) {
        console.error("Ably vibe publish:", e);
      }
    }

    res.status(201).json(enriched);
  } catch (e) {
    console.error("[vibe/messages POST] hata:", e);
    res.status(500).json({ error: "Vibe mesajı gönderilemedi" });
  }
});

app.get("/api/notifications", requireLogin, async (req, res) => {
  if (!req.user) return res.status(401).end();
  const r = await pool.query(
    `SELECT n.*, u.name AS actor_name, u.avatar_url AS actor_avatar
     FROM notifications n
     LEFT JOIN users u ON u.id = n.actor_id
     WHERE n.user_id = $1
     ORDER BY n.created_at DESC`,
    [req.user.id]
  );
  res.json(r.rows);
});

app.patch("/api/notifications/read", requireLogin, async (req, res) => {
  if (!req.user) return res.status(401).end();
  await pool.query(`UPDATE notifications SET read = true WHERE user_id = $1`, [req.user.id]);
  res.json({ ok: true });
});

app.get("/api/notifications/unread-count", requireLogin, async (req, res) => {
  if (!req.user) return res.status(401).end();
  const c = await pool.query(
    `SELECT COUNT(*)::int AS n FROM notifications WHERE user_id = $1 AND read = false`,
    [req.user.id]
  );
  res.json({ count: c.rows[0].n });
});

app.post("/api/wave", requireLogin, async (req, res) => {
  if (!req.user) return res.status(401).end();
  const { target_user_id } = req.body as { target_user_id?: string };
  if (!target_user_id) return res.status(400).json({ error: "target_user_id gerekli" });
  if (target_user_id === req.user.id) return res.status(400).json({ error: "Kendine el sallayamazsın" });

  const target = await pool.query(`SELECT id, name FROM users WHERE id = $1`, [target_user_id]);
  if (!target.rows.length) return res.status(404).json({ error: "Kullanıcı bulunamadı" });

  await pool.query(
    `INSERT INTO notifications (user_id, actor_id, action) VALUES ($1, $2, $3)`,
    [target_user_id, req.user.id, "sana el salladı! 👋"]
  );

  res.json({ ok: true, message: "El sallandı! 👋" });
});

app.get("/api/users/:userId", requireLogin, async (req, res) => {
  const currentUserId = req.user!.id;
  const targetUserId = req.params.userId;
  const r = await pool.query(
    `SELECT u.*, 
            p.preferred_gender, p.languages, p.looking_for, p.live_vibe, p.personality_type,
            p.alcohol_habit, p.smoking_habit, p.education_level, p.family_plans,
            p.communication_style, p.pets, p.zodiac_sign, p.lifestyle_tags,
            p.favorite_activities, p.sports, p.spotify_username, p.favorite_song, p.favorite_artist, p.music_genres,
            pc.crossing_count, pc.last_location_name AS crossing_location, pc.last_crossed_at AS crossing_at, pc.spots AS crossing_spots,
            (SELECT type FROM likes WHERE from_user = $1 AND to_user = $2) as existing_vote,
            (SELECT COUNT(*)::int FROM messages m WHERE m.sender_id = u.id) as sent_msg_count,
            (SELECT COALESCE(json_agg(url ORDER BY order_index ASC), '[]'::json) FROM user_photos WHERE user_id = u.id) as photos
     FROM users u
     LEFT JOIN user_profiles p ON p.user_id = u.id
     LEFT JOIN path_crossings pc ON (pc.user_a = LEAST($1::uuid, u.id) AND pc.user_b = GREATEST($1::uuid, u.id))
     WHERE u.id = $2`,
    [currentUserId, targetUserId]
  );
  if (!r.rows.length) return res.status(404).json({ error: "Bulunamadı" });
  const row = r.rows[0];
  const u = rowToUser(row);
  const rawPhotos: string[] = Array.isArray(row.photos) && row.photos.length > 0
    ? row.photos
    : (u.avatar_url ? [u.avatar_url] : []);
  const photosArr = rawPhotos.map((url) => optimizeServerImageUrl(url, "detail") || url);
  res.json({
    ...publicOtherUser(u),
    avatar_url: optimizeServerImageUrl(rawPhotos[0] || u.avatar_url, "card"),
    age: ageFromBirth(u.birth_date),
    photos: photosArr,
    existing_vote: row.existing_vote || null,
    preferred_gender: row.preferred_gender,
    languages: row.languages || [],
    looking_for: row.looking_for,
    live_vibe: row.live_vibe,
    personality_type: row.personality_type,
    alcohol_habit: row.alcohol_habit,
    smoking_habit: row.smoking_habit,
    education_level: row.education_level,
    family_plans: row.family_plans,
    communication_style: row.communication_style,
    pets: row.pets,
    zodiac_sign: row.zodiac_sign,
    lifestyle_tags: row.lifestyle_tags || [],
    favorite_activities: row.favorite_activities || [],
    sports: row.sports || [],
    spotify_username: row.spotify_username || null,
    favorite_song: row.favorite_song || null,
    favorite_artist: row.favorite_artist || null,
    music_genres: row.music_genres || [],
    free_now_until: row.free_now_until || null,
    free_now_activity: row.free_now_activity || null,
    last_active_at: row.last_active_at || null,
    active_responder: (row.sent_msg_count || 0) >= 2,
    crossing: row.crossing_count
      ? {
          count: row.crossing_count,
          last_location_name: row.crossing_location || null,
          last_crossed_at: row.crossing_at || null,
          spots: Array.isArray(row.crossing_spots) ? row.crossing_spots : [],
        }
      : null,
  });
});

// ============================================================================
// DAMBULL ÖZEL ÖZELLİKLER:
// 1) KESİŞEN YOLLAR (Path Crossings)
// 2) SPOTIFY & MÜZİK RUH İKİZİ (Music Match)
// 3) GÜNLÜK KAZI KAZAN (Daily Scratch & Direct Chat)
// 4) KÖR VİBE (Blind Q&A — Önce Kişilik, Fotoğraf Sonra)
// 5) ŞU AN MÜSAİTİM (2 Saatlik Spontane Buluşma)
// ============================================================================

async function detectAndRecordCrossings(
  userId: string,
  lat: number,
  lng: number,
  locationName: string
): Promise<number> {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return 0;

  // 2.5 km yarıçapındaki aktif kullanıcıları bul
  const nearby = await pool.query(
    `SELECT u.id, u.city, u.lat, u.lng,
            (6371.0 * ACOS(LEAST(1.0, GREATEST(-1.0,
              COS(RADIANS($2)) * COS(RADIANS(u.lat)) * COS(RADIANS(u.lng) - RADIANS($3))
              + SIN(RADIANS($2)) * SIN(RADIANS(u.lat))
            )))) AS dist_km
     FROM users u
     WHERE u.id != $1
       AND u.show_on_map = TRUE
       AND u.is_banned = FALSE
       AND u.role != 'admin'
       AND u.lat IS NOT NULL AND u.lng IS NOT NULL
       AND u.id NOT IN (SELECT blocked_id FROM blocks WHERE blocker_id = $1)
       AND u.id NOT IN (SELECT blocker_id FROM blocks WHERE blocked_id = $1)
     ORDER BY dist_km ASC
     LIMIT 12`,
    [userId, lat, lng]
  );

  // Eğer 2.5 km içinde kimse yoksa en yakın 4 kullanıcıyı kontrol et (sadece ilk kesişim yoksa)
  const existingCountRes = await pool.query(
    `SELECT COUNT(*)::int AS c FROM path_crossings WHERE user_a = $1 OR user_b = $1`,
    [userId]
  );
  const hasAny = (existingCountRes.rows[0]?.c || 0) > 0;
  const candidates = nearby.rows.filter((r) => Number(r.dist_km) <= 2.5);
  const chosen = candidates.length > 0 ? candidates : !hasAny ? nearby.rows.slice(0, 5) : [];

  let recorded = 0;
  for (const target of chosen) {
    const [uA, uB] = sortPair(userId, target.id);
    const targetCity = typeof target.city === "string" ? target.city.trim() : "";
    const locClean = typeof locationName === "string" ? locationName.trim() : "";
    // Mahalle/semt ayrıntısını koru: örn "İstanbul, Kadıköy" daha detaylıysa onu tercih et
    const placeLabel =
      (targetCity.includes(",") && (!locClean || !locClean.includes(",")) ? targetCity : locClean) ||
      targetCity ||
      "İstanbul";
    const spotLat = Number(target.lat || lat);
    const spotLng = Number(target.lng || lng);
    const distKm = Number(target.dist_km);
    const distanceM = Number.isFinite(distKm) ? Math.max(25, Math.round(distKm * 1000)) : null;
    const spotObj = {
      place: placeLabel,
      lat: spotLat,
      lng: spotLng,
      distance_m: distanceM,
      at: new Date().toISOString(),
    };

    const existing = await pool.query(
      `SELECT id, last_crossed_at, spots FROM path_crossings WHERE user_a = $1 AND user_b = $2`,
      [uA, uB]
    );

    if (existing.rows[0]) {
      const lastTs = new Date(existing.rows[0].last_crossed_at).getTime();
      // Aynı kişiyle son 2 saat içinde zaten kesişim yazıldıysa şişirme
      if (Date.now() - lastTs < 2 * 60 * 60 * 1000) continue;
      const prevSpots = Array.isArray(existing.rows[0].spots) ? existing.rows[0].spots : [];
      const nextSpots = [spotObj, ...prevSpots].slice(0, 12);
      await pool.query(
        `UPDATE path_crossings
         SET crossing_count = crossing_count + 1,
             last_location_name = $1,
             last_lat = $2,
             last_lng = $3,
             spots = $4::jsonb,
             last_crossed_at = NOW()
         WHERE id = $5`,
        [placeLabel, spotLat, spotLng, JSON.stringify(nextSpots), existing.rows[0].id]
      );
      recorded++;
    } else {
      await pool.query(
        `INSERT INTO path_crossings (user_a, user_b, crossing_count, last_location_name, last_lat, last_lng, spots, last_crossed_at)
         VALUES ($1, $2, 1, $3, $4, $5, $6::jsonb, NOW())
         ON CONFLICT (user_a, user_b) DO NOTHING`,
        [uA, uB, placeLabel, spotLat, spotLng, JSON.stringify([spotObj])]
      );
      recorded++;
    }
  }
  return recorded;
}

app.post("/api/location/ping", requireLogin, async (req, res) => {
  try {
    const uid = req.user!.id;
    const { lat, lng, location_name } = req.body as {
      lat?: number;
      lng?: number;
      location_name?: string;
    };
    if (lat == null || lng == null || !Number.isFinite(Number(lat)) || !Number.isFinite(Number(lng))) {
      return res.status(400).json({ error: "Geçerli konum koordinatları gerekli." });
    }
    const cleanCity = typeof location_name === "string" && location_name.trim() ? location_name.trim() : null;
    await pool.query(
      `UPDATE users SET lat = $1, lng = $2, city = COALESCE($3, city), last_active_at = NOW(), updated_at = NOW() WHERE id = $4`,
      [Number(lat), Number(lng), cleanCity, uid]
    );
    const newCrossings = await detectAndRecordCrossings(
      uid,
      Number(lat),
      Number(lng),
      cleanCity || req.user!.city || "İstanbul"
    );
    res.json({ ok: true, newCrossings });
  } catch (e) {
    console.error("[location/ping] hata:", e);
    res.status(500).json({ error: "Konum güncellenemedi" });
  }
});

app.get("/api/crossings", requireLogin, async (req, res) => {
  try {
    const uid = req.user!.id;
    // Kullanıcının hiç kesişimi yoksa mevcut konumuna göre yakın kesişimleri otomatik tarayıp oluştur
    const countCheck = await pool.query(
      `SELECT COUNT(*)::int AS c FROM path_crossings WHERE user_a = $1 OR user_b = $1`,
      [uid]
    );
    if ((countCheck.rows[0]?.c || 0) === 0) {
      const myLat = req.user!.lat ?? 41.018;
      const myLng = req.user!.lng ?? 29.005;
      await detectAndRecordCrossings(uid, myLat, myLng, req.user!.city || "İstanbul");
    }

    const r = await pool.query(
      `SELECT pc.id, pc.crossing_count, pc.last_location_name, pc.last_lat, pc.last_lng,
              pc.spots, pc.last_crossed_at,
              u.id AS other_id, u.name, u.city, u.birth_date, u.is_verified, u.avatar_url,
              p.live_vibe, p.favorite_song, p.spotify_username,
              ph.url AS first_photo,
              ct.id AS thread_id
       FROM path_crossings pc
       JOIN users u ON u.id = CASE WHEN pc.user_a = $1 THEN pc.user_b ELSE pc.user_a END
       LEFT JOIN user_profiles p ON p.user_id = u.id
       LEFT JOIN chat_threads ct ON (ct.user_a = LEAST($1::uuid, u.id) AND ct.user_b = GREATEST($1::uuid, u.id))
       LEFT JOIN LATERAL (
         SELECT url FROM user_photos WHERE user_id = u.id ORDER BY order_index ASC LIMIT 1
       ) ph ON TRUE
       WHERE (pc.user_a = $1 OR pc.user_b = $1)
         AND u.is_banned = FALSE
         AND u.role != 'admin'
         AND u.id NOT IN (SELECT blocked_id FROM blocks WHERE blocker_id = $1)
         AND u.id NOT IN (SELECT blocker_id FROM blocks WHERE blocked_id = $1)
       ORDER BY pc.crossing_count DESC, pc.last_crossed_at DESC
       LIMIT 60`,
      [uid]
    );

    res.json(
      r.rows.map((row) => ({
        id: row.id,
        crossing_count: row.crossing_count,
        last_location_name: row.last_location_name,
        last_lat: row.last_lat != null ? Number(row.last_lat) : null,
        last_lng: row.last_lng != null ? Number(row.last_lng) : null,
        spots: Array.isArray(row.spots) ? row.spots : [],
        last_crossed_at: row.last_crossed_at,
        thread_id: row.thread_id ? String(row.thread_id) : null,
        user: {
          id: row.other_id,
          name: row.name,
          age: ageFromBirth(row.birth_date),
          city: row.city,
          is_verified: Boolean(row.is_verified),
          avatar_url: optimizeServerImageUrl(row.first_photo || row.avatar_url, "card"),
          live_vibe: row.live_vibe || null,
          favorite_song: row.favorite_song || null,
          spotify_username: row.spotify_username || null,
        },
      }))
    );
  } catch (e) {
    console.error("[crossings GET] hata:", e);
    res.status(500).json({ error: "Kesişen yollar yüklenemedi" });
  }
});

// 2) GERÇEK SPOTIFY OAUTH 2.0 + CANLI DİNLENENLER + MÜZİK RUH İKİZİ EŞLEŞMESİ
const SPOTIFY_CLIENT_ID = (process.env.SPOTIFY_CLIENT_ID || "").trim();
const SPOTIFY_CLIENT_SECRET = (process.env.SPOTIFY_CLIENT_SECRET || "").trim();
const SPOTIFY_SCOPES =
  "user-read-currently-playing user-read-recently-played user-top-read user-read-private";

function getSpotifyRedirectUri(req?: express.Request): string {
  const configured = (process.env.SPOTIFY_REDIRECT_URI || "").trim();
  if (configured) return configured;
  const publicApiUrl = (process.env.PUBLIC_API_URL || "").trim();
  if (publicApiUrl) return `${publicApiUrl.replace(/\/$/, "")}/api/spotify/callback`;
  if (req) {
    const proto = (req.headers["x-forwarded-proto"] as string) || req.protocol || "http";
    const host = (req.headers["x-forwarded-host"] as string) || req.get("host") || `localhost:${API_PORT}`;
    return `${proto}://${host}/api/spotify/callback`;
  }
  return `http://localhost:${API_PORT}/api/spotify/callback`;
}

type SpotifyTrackItem = {
  track: string;
  artist: string;
  albumArt?: string | null;
  trackUrl?: string | null;
  isPlaying?: boolean;
  playedAt?: string | null;
};

type SpotifyArtistItem = {
  name: string;
  genres?: string[];
  image?: string | null;
};

async function refreshSpotifyAccessToken(userId: string, refreshToken: string): Promise<string | null> {
  if (!SPOTIFY_CLIENT_ID || !SPOTIFY_CLIENT_SECRET || !refreshToken) return null;
  try {
    const basic = Buffer.from(`${SPOTIFY_CLIENT_ID}:${SPOTIFY_CLIENT_SECRET}`).toString("base64");
    const r = await fetch("https://accounts.spotify.com/api/token", {
      method: "POST",
      headers: {
        Authorization: `Basic ${basic}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        grant_type: "refresh_token",
        refresh_token: refreshToken,
      }).toString(),
    });
    if (!r.ok) return null;
    const data = (await r.json()) as {
      access_token?: string;
      expires_in?: number;
      refresh_token?: string;
    };
    if (!data.access_token) return null;
    const expiresAt = new Date(Date.now() + (data.expires_in || 3600) * 1000).toISOString();
    await pool.query(
      `UPDATE user_profiles
       SET spotify_access_token = $1,
           spotify_refresh_token = COALESCE($2, spotify_refresh_token),
           spotify_token_expires_at = $3
       WHERE user_id = $4`,
      [data.access_token, data.refresh_token || null, expiresAt, userId]
    );
    return data.access_token;
  } catch (e) {
    console.warn("[spotify] token refresh hatası:", e);
    return null;
  }
}

async function syncUserSpotifyActivity(userId: string): Promise<{
  connected: boolean;
  nowPlaying: SpotifyTrackItem | null;
  recentTracks: SpotifyTrackItem[];
  topArtists: SpotifyArtistItem[];
  genres: string[];
} | null> {
  const profRes = await pool.query(
    `SELECT spotify_access_token, spotify_refresh_token, spotify_token_expires_at,
            spotify_username, spotify_display_name, music_genres
     FROM user_profiles WHERE user_id = $1`,
    [userId]
  );
  const prof = profRes.rows[0];
  if (!prof?.spotify_access_token && !prof?.spotify_refresh_token) return null;

  let token: string | null = prof.spotify_access_token || null;
  const expiresMs = prof.spotify_token_expires_at ? new Date(prof.spotify_token_expires_at).getTime() : 0;
  if ((!token || expiresMs - Date.now() < 60_000) && prof.spotify_refresh_token) {
    token = await refreshSpotifyAccessToken(userId, prof.spotify_refresh_token);
  }
  if (!token) return null;

  const headers = { Authorization: `Bearer ${token}` };

  const [nowRes, recentRes, topRes] = await Promise.all([
    fetch("https://api.spotify.com/v1/me/player/currently-playing", { headers }).catch(() => null),
    fetch("https://api.spotify.com/v1/me/player/recently-played?limit=10", { headers }).catch(() => null),
    fetch("https://api.spotify.com/v1/me/top/artists?limit=10&time_range=short_term", { headers }).catch(() => null),
  ]);

  let nowPlaying: SpotifyTrackItem | null = null;
  if (nowRes && nowRes.status === 200) {
    const nj = (await nowRes.json().catch(() => null)) as any;
    if (nj?.item?.name) {
      nowPlaying = {
        track: String(nj.item.name),
        artist: Array.isArray(nj.item.artists) ? nj.item.artists.map((a: any) => a.name).join(", ") : "",
        albumArt: nj.item.album?.images?.[0]?.url || null,
        trackUrl: nj.item.external_urls?.spotify || null,
        isPlaying: Boolean(nj.is_playing),
        playedAt: new Date().toISOString(),
      };
    }
  }

  const recentTracks: SpotifyTrackItem[] = [];
  if (recentRes && recentRes.ok) {
    const rj = (await recentRes.json().catch(() => null)) as any;
    if (Array.isArray(rj?.items)) {
      const seen = new Set<string>();
      for (const entry of rj.items) {
        const t = entry?.track;
        if (!t?.name) continue;
        const artistStr = Array.isArray(t.artists) ? t.artists.map((a: any) => a.name).join(", ") : "";
        const dedupKey = `${t.name.toLowerCase()}::${artistStr.toLowerCase()}`;
        if (seen.has(dedupKey)) continue;
        seen.add(dedupKey);
        recentTracks.push({
          track: String(t.name),
          artist: artistStr,
          albumArt: t.album?.images?.[0]?.url || null,
          trackUrl: t.external_urls?.spotify || null,
          isPlaying: false,
          playedAt: entry.played_at || null,
        });
      }
    }
  }

  if (!nowPlaying && recentTracks.length > 0) {
    nowPlaying = { ...recentTracks[0], isPlaying: false };
  }

  const topArtists: SpotifyArtistItem[] = [];
  const derivedGenres = new Set<string>(Array.isArray(prof.music_genres) ? prof.music_genres : []);
  if (topRes && topRes.ok) {
    const tj = (await topRes.json().catch(() => null)) as any;
    if (Array.isArray(tj?.items)) {
      for (const ar of tj.items) {
        if (!ar?.name) continue;
        const arGenres: string[] = Array.isArray(ar.genres) ? ar.genres.slice(0, 3) : [];
        topArtists.push({
          name: String(ar.name),
          genres: arGenres,
          image: ar.images?.[0]?.url || null,
        });
        for (const g of arGenres) {
          if (derivedGenres.size < 8) {
            derivedGenres.add(g.replace(/\b\w/g, (c) => c.toUpperCase()));
          }
        }
      }
    }
  }

  const genreList = Array.from(derivedGenres).slice(0, 8);
  const favSong = nowPlaying ? `${nowPlaying.artist} - ${nowPlaying.track}` : null;
  const favArtist = topArtists[0]?.name || nowPlaying?.artist || null;

  await pool.query(
    `UPDATE user_profiles
     SET spotify_now_playing = $1::jsonb,
         spotify_recent_tracks = $2::jsonb,
         spotify_top_artists = $3::jsonb,
         music_genres = CASE WHEN array_length($4::text[], 1) > 0 THEN $4::text[] ELSE music_genres END,
         favorite_song = COALESCE($5, favorite_song),
         favorite_artist = COALESCE($6, favorite_artist),
         spotify_synced_at = NOW()
     WHERE user_id = $7`,
    [
      nowPlaying ? JSON.stringify(nowPlaying) : null,
      JSON.stringify(recentTracks),
      JSON.stringify(topArtists),
      genreList,
      favSong,
      favArtist,
      userId,
    ]
  );

  return {
    connected: true,
    nowPlaying,
    recentTracks,
    topArtists,
    genres: genreList,
  };
}

app.get("/api/spotify/connect", async (req, res) => {
  if (!SPOTIFY_CLIENT_ID || !SPOTIFY_CLIENT_SECRET) {
    return res.status(503).json({
      error:
        "Spotify OAuth sunucuda henüz yapılandırılmamış (.env dosyasına SPOTIFY_CLIENT_ID ve SPOTIFY_CLIENT_SECRET ekleyin).",
    });
  }

  let uid = req.user?.id || null;
  const tokenParam = typeof req.query.token === "string" ? req.query.token.trim() : "";
  if (!uid && tokenParam) {
    uid = verifyToken(tokenParam);
  }
  if (!uid) {
    return res.status(401).json({ error: "Spotify bağlamak için önce giriş yapmalısınız." });
  }

  const returnTo =
    typeof req.query.return_to === "string" && req.query.return_to.trim()
      ? req.query.return_to.trim()
      : `${FRONTEND_ORIGIN}/music-match`;

  const statePayload = jwt.sign({ uid, returnTo }, JWT_SECRET, { expiresIn: "15m" });
  const redirectUri = getSpotifyRedirectUri(req);

  const authUrl = new URL("https://accounts.spotify.com/authorize");
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("client_id", SPOTIFY_CLIENT_ID);
  authUrl.searchParams.set("scope", SPOTIFY_SCOPES);
  authUrl.searchParams.set("redirect_uri", redirectUri);
  authUrl.searchParams.set("state", statePayload);
  authUrl.searchParams.set("show_dialog", "true");

  res.redirect(authUrl.toString());
});

app.get("/api/spotify/callback", async (req, res) => {
  const code = typeof req.query.code === "string" ? req.query.code : "";
  const state = typeof req.query.state === "string" ? req.query.state : "";
  const errParam = typeof req.query.error === "string" ? req.query.error : "";

  let uid: string | null = null;
  let returnTo = `${FRONTEND_ORIGIN}/music-match`;
  try {
    const decoded = jwt.verify(state, JWT_SECRET) as { uid?: string; returnTo?: string };
    uid = decoded.uid || null;
    if (decoded.returnTo) returnTo = decoded.returnTo;
  } catch {
    return res.redirect(`${FRONTEND_ORIGIN}/music-match?spotify=error`);
  }

  const appendStatus = (urlStr: string, status: string) => {
    const sep = urlStr.includes("?") ? "&" : "?";
    return `${urlStr}${sep}spotify=${encodeURIComponent(status)}`;
  };

  if (errParam || !code || !uid) {
    return res.redirect(appendStatus(returnTo, "cancelled"));
  }

  try {
    const redirectUri = getSpotifyRedirectUri(req);
    const basic = Buffer.from(`${SPOTIFY_CLIENT_ID}:${SPOTIFY_CLIENT_SECRET}`).toString("base64");
    const tokenRes = await fetch("https://accounts.spotify.com/api/token", {
      method: "POST",
      headers: {
        Authorization: `Basic ${basic}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code,
        redirect_uri: redirectUri,
      }).toString(),
    });

    if (!tokenRes.ok) {
      return res.redirect(appendStatus(returnTo, "token_error"));
    }

    const tokenData = (await tokenRes.json()) as {
      access_token: string;
      refresh_token?: string;
      expires_in?: number;
    };

    const meRes = await fetch("https://api.spotify.com/v1/me", {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    const meJson = meRes.ok ? ((await meRes.json()) as any) : {};
    const spotifyId = meJson.id ? String(meJson.id) : null;
    const displayName = meJson.display_name ? String(meJson.display_name) : spotifyId;
    const expiresAt = new Date(Date.now() + (tokenData.expires_in || 3600) * 1000).toISOString();

    await pool.query(
      `INSERT INTO user_profiles (
         user_id, spotify_id, spotify_display_name, spotify_username,
         spotify_access_token, spotify_refresh_token, spotify_token_expires_at
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (user_id) DO UPDATE
       SET spotify_id = EXCLUDED.spotify_id,
           spotify_display_name = EXCLUDED.spotify_display_name,
           spotify_username = COALESCE(EXCLUDED.spotify_id, user_profiles.spotify_username),
           spotify_access_token = EXCLUDED.spotify_access_token,
           spotify_refresh_token = COALESCE(EXCLUDED.spotify_refresh_token, user_profiles.spotify_refresh_token),
           spotify_token_expires_at = EXCLUDED.spotify_token_expires_at`,
      [uid, spotifyId, displayName, spotifyId, tokenData.access_token, tokenData.refresh_token || null, expiresAt]
    );

    await syncUserSpotifyActivity(uid);
    return res.redirect(appendStatus(returnTo, "connected"));
  } catch (e) {
    console.error("[spotify/callback] hata:", e);
    return res.redirect(appendStatus(returnTo, "error"));
  }
});

app.post("/api/spotify/sync", requireLogin, async (req, res) => {
  try {
    const synced = await syncUserSpotifyActivity(req.user!.id);
    if (!synced) {
      return res.status(400).json({
        error: "Canlı senkronizasyon için önce Spotify hesabını OAuth ile bağlamalısın.",
      });
    }
    res.json({ ok: true, ...synced });
  } catch (e) {
    console.error("[spotify/sync] hata:", e);
    res.status(500).json({ error: "Spotify verileri güncellenemedi" });
  }
});

app.post("/api/spotify/disconnect", requireLogin, async (req, res) => {
  try {
    await pool.query(
      `UPDATE user_profiles
       SET spotify_id = NULL,
           spotify_display_name = NULL,
           spotify_access_token = NULL,
           spotify_refresh_token = NULL,
           spotify_token_expires_at = NULL,
           spotify_now_playing = NULL,
           spotify_recent_tracks = '[]'::jsonb,
           spotify_top_artists = '[]'::jsonb,
           spotify_synced_at = NULL
       WHERE user_id = $1`,
      [req.user!.id]
    );
    res.json({ ok: true });
  } catch (e) {
    console.error("[spotify/disconnect] hata:", e);
    res.status(500).json({ error: "Spotify bağlantısı kaldırılamadı" });
  }
});

app.get("/api/music/matches", requireLogin, async (req, res) => {
  try {
    const uid = req.user!.id;
    const genreFilter = typeof req.query.genre === "string" ? req.query.genre.trim() : "";

    let myProfRes = await pool.query(
      `SELECT spotify_id, spotify_display_name, spotify_username, favorite_song, favorite_artist,
              music_genres, spotify_access_token, spotify_refresh_token,
              spotify_now_playing, spotify_recent_tracks, spotify_top_artists, spotify_synced_at
       FROM user_profiles WHERE user_id = $1`,
      [uid]
    );
    let myProf = myProfRes.rows[0] || {};

    // Gerçek Spotify OAuth bağlıysa ve son 45 sn içinde güncellenmediyse canlı senkronize et
    const lastSyncMs = myProf.spotify_synced_at ? new Date(myProf.spotify_synced_at).getTime() : 0;
    if ((myProf.spotify_access_token || myProf.spotify_refresh_token) && Date.now() - lastSyncMs > 45_000) {
      await syncUserSpotifyActivity(uid).catch(() => null);
      myProfRes = await pool.query(
        `SELECT spotify_id, spotify_display_name, spotify_username, favorite_song, favorite_artist,
                music_genres, spotify_access_token, spotify_refresh_token,
                spotify_now_playing, spotify_recent_tracks, spotify_top_artists, spotify_synced_at
         FROM user_profiles WHERE user_id = $1`,
        [uid]
      );
      myProf = myProfRes.rows[0] || {};
    }

    const myGenres: string[] = Array.isArray(myProf.music_genres) ? myProf.music_genres : [];
    const myGenreSet = new Set(myGenres.map((g) => g.toLowerCase()));
    const myNowPlaying: SpotifyTrackItem | null = myProf.spotify_now_playing || null;
    const myRecent: SpotifyTrackItem[] = Array.isArray(myProf.spotify_recent_tracks)
      ? myProf.spotify_recent_tracks
      : [];
    const myTopArtists: SpotifyArtistItem[] = Array.isArray(myProf.spotify_top_artists)
      ? myProf.spotify_top_artists
      : [];

    // Kullanıcının tüm sanatçı ve şarkı havuzu (Now Playing + Son Dinlenenler + Top Sanatçılar)
    const myArtistSet = new Set<string>();
    const myTrackSet = new Set<string>();
    if (myProf.favorite_artist) myArtistSet.add(String(myProf.favorite_artist).toLowerCase().trim());
    if (myNowPlaying?.artist) {
      myNowPlaying.artist.split(",").forEach((a) => myArtistSet.add(a.toLowerCase().trim()));
    }
    if (myNowPlaying?.track) myTrackSet.add(myNowPlaying.track.toLowerCase().trim());
    for (const tr of myRecent) {
      if (tr.track) myTrackSet.add(tr.track.toLowerCase().trim());
      if (tr.artist) tr.artist.split(",").forEach((a) => myArtistSet.add(a.toLowerCase().trim()));
    }
    for (const ar of myTopArtists) {
      if (ar.name) myArtistSet.add(ar.name.toLowerCase().trim());
    }

    const prefs = await buildPreferenceFilters(uid);
    const params: unknown[] = [uid];
    const { whereSql, distanceSelectSql } = appendPreferenceClauses(prefs, params, {
      applyDistance: false,
    });

    let genreSql = "";
    if (genreFilter && genreFilter.toLowerCase() !== "all") {
      params.push(genreFilter);
      genreSql = ` AND $${params.length} = ANY(p.music_genres)`;
    }

    const r = await pool.query(
      `SELECT u.id, u.name, u.city, u.birth_date, u.is_verified, u.avatar_url, ${distanceSelectSql},
              p.spotify_id, p.spotify_display_name, p.spotify_username, p.favorite_song, p.favorite_artist,
              p.music_genres, p.live_vibe, p.spotify_now_playing, p.spotify_recent_tracks,
              p.spotify_top_artists, p.spotify_synced_at,
              (p.spotify_refresh_token IS NOT NULL) AS spotify_live_connected,
              ph.url AS first_photo
       FROM users u
       JOIN user_profiles p ON p.user_id = u.id
       LEFT JOIN LATERAL (
         SELECT url FROM user_photos WHERE user_id = u.id ORDER BY order_index ASC LIMIT 1
       ) ph ON TRUE
       WHERE u.id != $1
         AND u.is_banned = FALSE
         AND u.role != 'admin'
         AND (
           p.spotify_now_playing IS NOT NULL
           OR p.spotify_username IS NOT NULL
           OR p.favorite_song IS NOT NULL
           OR (p.music_genres IS NOT NULL AND array_length(p.music_genres, 1) > 0)
         )
         AND u.id NOT IN (SELECT blocked_id FROM blocks WHERE blocker_id = $1)
         AND u.id NOT IN (SELECT blocker_id FROM blocks WHERE blocked_id = $1)
         ${whereSql}
         ${genreSql}
       LIMIT 60`,
      params
    );

    const scored = r.rows
      .map((row) => {
        const theirGenres: string[] = Array.isArray(row.music_genres) ? row.music_genres : [];
        const theirNow: SpotifyTrackItem | null = row.spotify_now_playing || null;
        const theirRecent: SpotifyTrackItem[] = Array.isArray(row.spotify_recent_tracks)
          ? row.spotify_recent_tracks
          : [];
        const theirTop: SpotifyArtistItem[] = Array.isArray(row.spotify_top_artists)
          ? row.spotify_top_artists
          : [];

        const sharedGenres = theirGenres.filter((g) => myGenreSet.has(g.toLowerCase()));

        // Gerçek ortak sanatçı & şarkı kesişimlerini hesapla
        const sharedArtistsSet = new Set<string>();
        const sharedTracksSet = new Set<string>();

        const checkArtist = (raw?: string | null) => {
          if (!raw) return;
          raw.split(",").forEach((part) => {
            const clean = part.trim();
            if (clean && myArtistSet.has(clean.toLowerCase())) sharedArtistsSet.add(clean);
          });
        };
        const checkTrack = (raw?: string | null) => {
          if (!raw) return;
          const clean = raw.trim();
          if (clean && myTrackSet.has(clean.toLowerCase())) sharedTracksSet.add(clean);
        };

        checkArtist(row.favorite_artist);
        checkArtist(theirNow?.artist);
        checkTrack(theirNow?.track);
        for (const tr of theirRecent) {
          checkTrack(tr.track);
          checkArtist(tr.artist);
        }
        for (const ar of theirTop) {
          checkArtist(ar.name);
        }

        const sharedArtists = Array.from(sharedArtistsSet).slice(0, 4);
        const sharedTracks = Array.from(sharedTracksSet).slice(0, 3);
        const sameNowPlaying = Boolean(
          myNowPlaying?.track &&
            theirNow?.track &&
            myNowPlaying.track.toLowerCase().trim() === theirNow.track.toLowerCase().trim()
        );

        let score =
          58 +
          sharedGenres.length * 9 +
          sharedArtists.length * 14 +
          sharedTracks.length * 18 +
          (sameNowPlaying ? 22 : 0);

        if (myGenres.length === 0 && myArtistSet.size === 0) {
          score = 68 + theirGenres.length * 4 + (theirNow ? 7 : 0) + (row.spotify_username ? 5 : 0);
        }
        score = Math.min(99, Math.max(55, score));

        return {
          id: row.id,
          name: row.name,
          age: ageFromBirth(row.birth_date),
          city: row.city,
          distance_km: row.distance_km != null ? Number(Number(row.distance_km).toFixed(1)) : null,
          is_verified: Boolean(row.is_verified),
          avatar_url: optimizeServerImageUrl(row.first_photo || row.avatar_url, "card"),
          live_vibe: row.live_vibe || null,
          spotify_username: row.spotify_username || null,
          spotify_display_name: row.spotify_display_name || null,
          spotify_live_connected: Boolean(row.spotify_live_connected),
          now_playing: theirNow,
          recent_tracks: theirRecent.slice(0, 3),
          top_artists: theirTop.slice(0, 4),
          favorite_song: row.favorite_song || (theirNow ? `${theirNow.artist} - ${theirNow.track}` : null),
          favorite_artist: row.favorite_artist || theirTop[0]?.name || theirNow?.artist || null,
          music_genres: theirGenres,
          shared_genres: sharedGenres,
          shared_artists: sharedArtists,
          shared_tracks: sharedTracks,
          same_now_playing: sameNowPlaying,
          music_match_score: score,
        };
      })
      .sort((a, b) => b.music_match_score - a.music_match_score);

    res.json({
      spotifyOAuthConfigured: Boolean(SPOTIFY_CLIENT_ID && SPOTIFY_CLIENT_SECRET),
      myMusic: {
        spotify_connected: Boolean(myProf.spotify_refresh_token || myProf.spotify_access_token),
        spotify_id: myProf.spotify_id || null,
        spotify_display_name: myProf.spotify_display_name || null,
        spotify_username: myProf.spotify_username || null,
        now_playing: myNowPlaying,
        recent_tracks: myRecent.slice(0, 5),
        top_artists: myTopArtists.slice(0, 5),
        music_genres: myGenres,
        synced_at: myProf.spotify_synced_at || null,
      },
      matches: scored,
    });
  } catch (e) {
    console.error("[music/matches GET] hata:", e);
    res.status(500).json({ error: "Müzik eşleşmeleri yüklenemedi" });
  }
});

// 3) GÜNLÜK KAZI KAZAN (Daily Scratch-Off Match & Instant Direct Message)
app.get("/api/scratch/today", requireLogin, async (req, res) => {
  try {
    const uid = req.user!.id;

    let scratchRes = await pool.query(
      `SELECT * FROM daily_scratches WHERE user_id = $1 AND scratch_date = CURRENT_DATE LIMIT 1`,
      [uid]
    );

    if (!scratchRes.rows[0]) {
      const prefs = await buildPreferenceFilters(uid);
      const params: unknown[] = [uid];
      const { whereSql } = appendPreferenceClauses(prefs, params, {
        applyDistance: false,
        includeDistanceSelect: false,
      });

      // Tercihlere uyan, daha önce kazı kazan yapılmamış rastgele bir profil seç
      let pickRes = await pool.query(
        `SELECT u.id FROM users u
         WHERE u.id != $1
           AND u.is_banned = FALSE
           AND u.role != 'admin'
           AND u.id NOT IN (SELECT blocked_id FROM blocks WHERE blocker_id = $1)
           AND u.id NOT IN (SELECT blocker_id FROM blocks WHERE blocked_id = $1)
           AND u.id NOT IN (SELECT target_user_id FROM daily_scratches WHERE user_id = $1)
           ${whereSql}
         ORDER BY RANDOM()
         LIMIT 1`,
        params
      );

      // Eğer herkesi tüketmişse genel havuzdan tekrar seç
      if (!pickRes.rows[0]) {
        pickRes = await pool.query(
          `SELECT u.id FROM users u
           WHERE u.id != $1 AND u.is_banned = FALSE AND u.role != 'admin'
             AND u.id NOT IN (SELECT blocked_id FROM blocks WHERE blocker_id = $1)
             AND u.id NOT IN (SELECT blocker_id FROM blocks WHERE blocked_id = $1)
           ORDER BY RANDOM() LIMIT 1`,
          [uid]
        );
      }

      if (!pickRes.rows[0]) {
        return res.json({ available: false, scratch: null, streak: 0 });
      }

      scratchRes = await pool.query(
        `INSERT INTO daily_scratches (user_id, target_user_id, scratch_date, revealed)
         VALUES ($1, $2, CURRENT_DATE, FALSE)
         ON CONFLICT (user_id, scratch_date) DO UPDATE SET user_id = EXCLUDED.user_id
         RETURNING *`,
        [uid, pickRes.rows[0].id]
      );
    }

    const sc = scratchRes.rows[0];
    const [targetRes, streakRes] = await Promise.all([
      pool.query(
        `SELECT u.id, u.name, u.city, u.birth_date, u.bio, u.is_verified, u.avatar_url,
                u.personality_humor, u.personality_energy, u.personality_lifestyle,
                u.personality_first_step, u.personality_love_language, u.personality_weekend,
                p.live_vibe, p.looking_for, p.favorite_song, p.spotify_username, p.lifestyle_tags,
                ph.url AS first_photo
         FROM users u
         LEFT JOIN user_profiles p ON p.user_id = u.id
         LEFT JOIN LATERAL (
           SELECT url FROM user_photos WHERE user_id = u.id ORDER BY order_index ASC LIMIT 1
         ) ph ON TRUE
         WHERE u.id = $1`,
        [sc.target_user_id]
      ),
      pool.query(
        `SELECT COUNT(*)::int AS c FROM daily_scratches WHERE user_id = $1 AND revealed = TRUE`,
        [uid]
      ),
    ]);

    const t = targetRes.rows[0];
    if (!t) return res.json({ available: false, scratch: null, streak: 0 });

    res.json({
      available: true,
      streak: streakRes.rows[0]?.c || 0,
      scratch: {
        id: sc.id,
        scratch_date: sc.scratch_date,
        revealed: Boolean(sc.revealed),
        matched_action: sc.matched_action || null,
        thread_id: sc.thread_id || null,
        hint: {
          city: t.city || "İstanbul",
          live_vibe: t.live_vibe || "🔥 Gizemli Enerji",
          favorite_song: t.favorite_song || null,
        },
        target: sc.revealed
          ? {
              id: t.id,
              name: t.name,
              age: ageFromBirth(t.birth_date),
              city: t.city,
              bio: t.bio,
              is_verified: Boolean(t.is_verified),
              avatar_url: optimizeServerImageUrl(t.first_photo || t.avatar_url, "detail"),
              live_vibe: t.live_vibe || null,
              looking_for: t.looking_for || null,
              favorite_song: t.favorite_song || null,
              spotify_username: t.spotify_username || null,
              lifestyle_tags: t.lifestyle_tags || [],
              personality_humor: t.personality_humor ?? 50,
              personality_energy: t.personality_energy ?? 50,
              personality_lifestyle: t.personality_lifestyle ?? 50,
              personality_first_step: t.personality_first_step ?? 50,
              personality_love_language: t.personality_love_language ?? 50,
              personality_weekend: t.personality_weekend ?? 50,
            }
          : null,
      },
    });
  } catch (e) {
    console.error("[scratch/today GET] hata:", e);
    res.status(500).json({ error: "Günlük kazı kazan yüklenemedi" });
  }
});

app.post("/api/scratch/reveal", requireLogin, async (req, res) => {
  try {
    const uid = req.user!.id;
    const upd = await pool.query(
      `UPDATE daily_scratches SET revealed = TRUE WHERE user_id = $1 AND scratch_date = CURRENT_DATE RETURNING *`,
      [uid]
    );
    if (!upd.rows[0]) return res.status(404).json({ error: "Bugünün kartı bulunamadı." });
    const sc = upd.rows[0];
    const targetRes = await pool.query(
      `SELECT u.id, u.name, u.city, u.birth_date, u.bio, u.is_verified, u.avatar_url,
              u.personality_humor, u.personality_energy, u.personality_lifestyle,
              u.personality_first_step, u.personality_love_language, u.personality_weekend,
              p.live_vibe, p.looking_for, p.favorite_song, p.spotify_username, p.lifestyle_tags,
              ph.url AS first_photo
       FROM users u
       LEFT JOIN user_profiles p ON p.user_id = u.id
       LEFT JOIN LATERAL (
         SELECT url FROM user_photos WHERE user_id = u.id ORDER BY order_index ASC LIMIT 1
       ) ph ON TRUE
       WHERE u.id = $1`,
      [sc.target_user_id]
    );
    const t = targetRes.rows[0];
    res.json({
      ok: true,
      target: t
        ? {
            id: t.id,
            name: t.name,
            age: ageFromBirth(t.birth_date),
            city: t.city,
            bio: t.bio,
            is_verified: Boolean(t.is_verified),
            avatar_url: optimizeServerImageUrl(t.first_photo || t.avatar_url, "detail"),
            live_vibe: t.live_vibe || null,
            looking_for: t.looking_for || null,
            favorite_song: t.favorite_song || null,
            spotify_username: t.spotify_username || null,
            lifestyle_tags: t.lifestyle_tags || [],
            personality_humor: t.personality_humor ?? 50,
            personality_energy: t.personality_energy ?? 50,
            personality_lifestyle: t.personality_lifestyle ?? 50,
            personality_first_step: t.personality_first_step ?? 50,
            personality_love_language: t.personality_love_language ?? 50,
            personality_weekend: t.personality_weekend ?? 50,
          }
        : null,
    });
  } catch (e) {
    console.error("[scratch/reveal POST] hata:", e);
    res.status(500).json({ error: "Kart açılamadı" });
  }
});

app.post("/api/scratch/connect", requireLogin, async (req, res) => {
  try {
    const uid = req.user!.id;
    const scRes = await pool.query(
      `SELECT * FROM daily_scratches WHERE user_id = $1 AND scratch_date = CURRENT_DATE LIMIT 1`,
      [uid]
    );
    const sc = scRes.rows[0];
    if (!sc) return res.status(404).json({ error: "Bugünün kartı bulunamadı." });

    const targetId = sc.target_user_id as string;
    await pool.query(
      `INSERT INTO likes (from_user, to_user, type, created_at) VALUES ($1, $2, 'like', NOW())
       ON CONFLICT (from_user, to_user) DO UPDATE SET type = 'like', created_at = NOW()`,
      [uid, targetId]
    );
    await pool.query(
      `INSERT INTO likes (from_user, to_user, type, created_at) VALUES ($1, $2, 'like', NOW())
       ON CONFLICT (from_user, to_user) DO NOTHING`,
      [targetId, uid]
    );

    const [a, b] = sortPair(uid, targetId);
    let threadId: string | null = null;
    const th = await pool.query(
      `INSERT INTO chat_threads (user_a, user_b) VALUES ($1, $2) ON CONFLICT (user_a, user_b) DO NOTHING RETURNING id`,
      [a, b]
    );
    if (th.rows[0]) threadId = String(th.rows[0].id);
    else {
      const ex = await pool.query(`SELECT id FROM chat_threads WHERE user_a = $1 AND user_b = $2`, [a, b]);
      threadId = ex.rows[0] ? String(ex.rows[0].id) : null;
    }

    await pool.query(
      `UPDATE daily_scratches SET revealed = TRUE, matched_action = 'chat', thread_id = $1 WHERE id = $2`,
      [threadId, sc.id]
    );

    await pool.query(
      `INSERT INTO notifications (user_id, actor_id, action) VALUES ($1, $2, $3)`,
      [targetId, uid, "günlük Kazı Kazan'da seni açtı ve eşleşti! 🎟️✨"]
    );

    res.json({ ok: true, thread_id: threadId });
  } catch (e) {
    console.error("[scratch/connect POST] hata:", e);
    res.status(500).json({ error: "Eşleşme başlatılamadı" });
  }
});

app.post("/api/scratch/skip", requireLogin, async (req, res) => {
  try {
    const uid = req.user!.id;
    await pool.query(
      `UPDATE daily_scratches SET revealed = TRUE, matched_action = 'skip' WHERE user_id = $1 AND scratch_date = CURRENT_DATE`,
      [uid]
    );
    res.json({ ok: true });
  } catch (e) {
    console.error("[scratch/skip POST] hata:", e);
    res.status(500).json({ error: "İşlem kaydedilemedi" });
  }
});

// 4) KÖR VİBE (Blind Q&A — Önce Kişilik, Fotoğraf Sonra!)
const BLIND_PROMPTS = [
  {
    key: "first_date_vibe",
    title_tr: "Mükemmel ilk buluşma nasıl olmalı?",
    title_en: "What's your ideal first date?",
    emoji: "☕",
  },
  {
    key: "late_night_2am",
    title_tr: "Gece 02:00'de uykun kaçsa ne yaparsın?",
    title_en: "It's 2 AM and you can't sleep — what do you do?",
    emoji: "🌙",
  },
  {
    key: "green_flag",
    title_tr: "Birinde seni anında etkileyen yeşil bayrak (green flag) nedir?",
    title_en: "What's an instant green flag for you?",
    emoji: "💚",
  },
];

app.get("/api/blind-vibe", requireLogin, async (req, res) => {
  try {
    const uid = req.user!.id;
    const promptKey = typeof req.query.prompt === "string" ? req.query.prompt.trim() : "first_date_vibe";
    const prefs = await buildPreferenceFilters(uid);
    const params: unknown[] = [uid, promptKey];
    const { whereSql } = appendPreferenceClauses(prefs, params, {
      applyDistance: false,
      includeDistanceSelect: false,
    });

    const [myRes, othersRes] = await Promise.all([
      pool.query(`SELECT prompt_key, answer_text FROM blind_vibe_answers WHERE user_id = $1`, [uid]),
      pool.query(
        `SELECT b.id, b.user_id, b.prompt_key, b.answer_text, b.updated_at,
                u.name, u.city, u.birth_date, u.avatar_url, u.is_verified,
                p.live_vibe, p.zodiac_sign,
                ph.url AS first_photo,
                EXISTS (SELECT 1 FROM chat_threads ct WHERE (ct.user_a = LEAST($1::uuid, u.id) AND ct.user_b = GREATEST($1::uuid, u.id))) AS is_unlocked
         FROM blind_vibe_answers b
         JOIN users u ON u.id = b.user_id
         LEFT JOIN user_profiles p ON p.user_id = u.id
         LEFT JOIN LATERAL (
           SELECT url FROM user_photos WHERE user_id = u.id ORDER BY order_index ASC LIMIT 1
         ) ph ON TRUE
         WHERE b.user_id != $1
           AND b.prompt_key = $2
           AND u.is_banned = FALSE
           AND u.role != 'admin'
           AND u.id NOT IN (SELECT blocked_id FROM blocks WHERE blocker_id = $1)
           AND u.id NOT IN (SELECT blocker_id FROM blocks WHERE blocked_id = $1)
           ${whereSql}
         ORDER BY b.updated_at DESC
         LIMIT 30`,
        params
      ),
    ]);

    const myAnswers: Record<string, string> = {};
    for (const r of myRes.rows) myAnswers[r.prompt_key] = r.answer_text;

    res.json({
      prompts: BLIND_PROMPTS,
      myAnswers,
      cards: othersRes.rows.map((row) => ({
        id: row.id,
        user_id: row.user_id,
        prompt_key: row.prompt_key,
        answer_text: row.answer_text,
        updated_at: row.updated_at,
        age: ageFromBirth(row.birth_date),
        city: row.city || "İstanbul",
        zodiac_sign: row.zodiac_sign || null,
        live_vibe: row.live_vibe || null,
        is_verified: Boolean(row.is_verified),
        is_unlocked: Boolean(row.is_unlocked),
        // Kilidi açılmamışsa yalnızca ilk harf + blurlu küçük önizleme
        display_name: row.is_unlocked ? row.name : `${String(row.name || "?").slice(0, 1)}***`,
        avatar_url: optimizeServerImageUrl(row.first_photo || row.avatar_url, "card"),
      })),
    });
  } catch (e) {
    console.error("[blind-vibe GET] hata:", e);
    res.status(500).json({ error: "Kör Vibe yüklenemedi" });
  }
});

app.post("/api/blind-vibe/answer", requireLogin, async (req, res) => {
  try {
    const uid = req.user!.id;
    const { prompt_key, answer_text } = req.body as { prompt_key?: string; answer_text?: string };
    const cleanKey = typeof prompt_key === "string" ? prompt_key.trim() : "";
    const cleanAnswer = typeof answer_text === "string" ? answer_text.trim() : "";
    if (!cleanKey || !BLIND_PROMPTS.some((p) => p.key === cleanKey)) {
      return res.status(400).json({ error: "Geçersiz soru." });
    }
    if (cleanAnswer.length < 5 || cleanAnswer.length > 260) {
      return res.status(400).json({ error: "Cevabın 5 ile 260 karakter arasında olmalıdır." });
    }
    await pool.query(
      `INSERT INTO blind_vibe_answers (user_id, prompt_key, answer_text, updated_at)
       VALUES ($1, $2, $3, NOW())
       ON CONFLICT (user_id, prompt_key) DO UPDATE SET answer_text = EXCLUDED.answer_text, updated_at = NOW()`,
      [uid, cleanKey, cleanAnswer]
    );
    res.json({ ok: true });
  } catch (e) {
    console.error("[blind-vibe/answer POST] hata:", e);
    res.status(500).json({ error: "Cevap kaydedilemedi" });
  }
});

app.post("/api/blind-vibe/unlock", requireLogin, async (req, res) => {
  try {
    const uid = req.user!.id;
    const { target_user_id, quoted_answer } = req.body as {
      target_user_id?: string;
      quoted_answer?: string;
    };
    if (!target_user_id || target_user_id === uid) {
      return res.status(400).json({ error: "Geçersiz kullanıcı." });
    }
    const [a, b] = sortPair(uid, target_user_id);
    let threadId: string | null = null;
    const th = await pool.query(
      `INSERT INTO chat_threads (user_a, user_b) VALUES ($1, $2) ON CONFLICT (user_a, user_b) DO NOTHING RETURNING id`,
      [a, b]
    );
    if (th.rows[0]) threadId = String(th.rows[0].id);
    else {
      const ex = await pool.query(`SELECT id FROM chat_threads WHERE user_a = $1 AND user_b = $2`, [a, b]);
      threadId = ex.rows[0] ? String(ex.rows[0].id) : null;
    }

    if (threadId && quoted_answer?.trim()) {
      await pool.query(
        `INSERT INTO messages (thread_id, sender_id, body, delivered_at) VALUES ($1, $2, $3, NOW())`,
        [threadId, uid, `🎭 Kör Vibe cevabını çok beğendim: "${quoted_answer.trim().slice(0, 120)}" ✨`]
      );
    }

    await pool.query(
      `INSERT INTO notifications (user_id, actor_id, action) VALUES ($1, $2, $3)`,
      [target_user_id, uid, "Kör Vibe cevabını beğendi ve sohbet açtı! 🎭"]
    );

    res.json({ ok: true, thread_id: threadId });
  } catch (e) {
    console.error("[blind-vibe/unlock POST] hata:", e);
    res.status(500).json({ error: "Sohbet açılamadı" });
  }
});

// 5) ŞU AN MÜSAİTİM (2 Saatlik Spontane Buluşma Modu)
app.post("/api/free-now", requireLogin, async (req, res) => {
  try {
    const uid = req.user!.id;
    const { active, activity } = req.body as { active?: boolean; activity?: string };
    if (active === false) {
      await pool.query(
        `UPDATE users SET free_now_until = NULL, free_now_activity = NULL, updated_at = NOW() WHERE id = $1`,
        [uid]
      );
      return res.json({ ok: true, free_now_until: null, free_now_activity: null });
    }
    const cleanAct =
      typeof activity === "string" && activity.trim()
        ? activity.trim().slice(0, 60)
        : "☕ Kahve & Sohbet";
    const until = new Date(Date.now() + 2 * 60 * 60 * 1000);
    await pool.query(
      `UPDATE users SET free_now_until = $1, free_now_activity = $2, last_active_at = NOW(), updated_at = NOW() WHERE id = $3`,
      [until, cleanAct, uid]
    );
    res.json({ ok: true, free_now_until: until.toISOString(), free_now_activity: cleanAct });
  } catch (e) {
    console.error("[free-now POST] hata:", e);
    res.status(500).json({ error: "Durum güncellenemedi" });
  }
});

app.get("/api/free-now", requireLogin, async (req, res) => {
  try {
    const uid = req.user!.id;
    const prefs = await buildPreferenceFilters(uid);
    const params: unknown[] = [uid];
    const { whereSql, distanceSelectSql } = appendPreferenceClauses(prefs, params, {
      applyDistance: false,
    });
    const r = await pool.query(
      `SELECT u.id, u.name, u.city, u.birth_date, u.is_verified, u.avatar_url,
              u.free_now_until, u.free_now_activity, ${distanceSelectSql},
              ph.url AS first_photo
       FROM users u
       LEFT JOIN LATERAL (
         SELECT url FROM user_photos WHERE user_id = u.id ORDER BY order_index ASC LIMIT 1
       ) ph ON TRUE
       WHERE u.id != $1
         AND u.is_banned = FALSE
         AND u.role != 'admin'
         AND u.free_now_until > NOW()
         AND u.id NOT IN (SELECT blocked_id FROM blocks WHERE blocker_id = $1)
         AND u.id NOT IN (SELECT blocker_id FROM blocks WHERE blocked_id = $1)
         ${whereSql}
       ORDER BY u.free_now_until DESC
       LIMIT 30`,
      params
    );
    res.json(
      r.rows.map((row) => ({
        id: row.id,
        name: row.name,
        age: ageFromBirth(row.birth_date),
        city: row.city,
        distance_km: row.distance_km != null ? Number(Number(row.distance_km).toFixed(1)) : null,
        is_verified: Boolean(row.is_verified),
        avatar_url: optimizeServerImageUrl(row.first_photo || row.avatar_url, "card"),
        free_now_until: row.free_now_until,
        free_now_activity: row.free_now_activity || "☕ Kahve & Sohbet",
      }))
    );
  } catch (e) {
    console.error("[free-now GET] hata:", e);
    res.status(500).json({ error: "Müsait kullanıcılar yüklenemedi" });
  }
});

// PULSE HUB ÖZETİ (Tek sorguda tüm özel özellik sayaçları)
app.get("/api/pulse/summary", requireLogin, async (req, res) => {
  try {
    const uid = req.user!.id;
    const [crossRes, musicRes, scratchRes, freeRes, blindRes] = await Promise.all([
      pool.query(
        `SELECT COUNT(*)::int AS people, COALESCE(SUM(crossing_count), 0)::int AS moments
         FROM path_crossings WHERE user_a = $1 OR user_b = $1`,
        [uid]
      ),
      pool.query(
        `SELECT COUNT(*)::int AS c FROM user_profiles p JOIN users u ON u.id = p.user_id
         WHERE u.id != $1 AND u.is_banned = FALSE AND u.role != 'admin'
           AND (p.favorite_song IS NOT NULL OR p.spotify_username IS NOT NULL)`,
        [uid]
      ),
      pool.query(
        `SELECT revealed, matched_action FROM daily_scratches WHERE user_id = $1 AND scratch_date = CURRENT_DATE LIMIT 1`,
        [uid]
      ),
      pool.query(
        `SELECT COUNT(*)::int AS c FROM users WHERE id != $1 AND is_banned = FALSE AND role != 'admin' AND free_now_until > NOW()`,
        [uid]
      ),
      pool.query(
        `SELECT COUNT(DISTINCT user_id)::int AS c FROM blind_vibe_answers WHERE user_id != $1`,
        [uid]
      ),
    ]);

    const sc = scratchRes.rows[0];
    res.json({
      crossingsPeople: crossRes.rows[0]?.people || 0,
      crossingsMoments: crossRes.rows[0]?.moments || 0,
      musicMatchesCount: musicRes.rows[0]?.c || 0,
      scratchReady: !sc || !sc.revealed,
      scratchAction: sc?.matched_action || null,
      freeNowCount: freeRes.rows[0]?.c || 0,
      blindUsersCount: blindRes.rows[0]?.c || 0,
    });
  } catch (e) {
    console.error("[pulse/summary] hata:", e);
    res.status(500).json({ error: "Özet alınamadı" });
  }
});

app.post("/api/reports", requireLogin, async (req, res) => {
  try {
    const { target_user_id, reason, vibe_post_id } = req.body as {
      target_user_id?: string;
      reason?: string;
      vibe_post_id?: string | null;
    };
    if (!target_user_id || !reason) return res.status(400).json({ error: "Eksik parametre" });
    await pool.query(
      `INSERT INTO reports (reporter_id, target_user_id, vibe_post_id, reason, status) VALUES ($1, $2, $3, $4, 'pending')`,
      [req.user!.id, target_user_id, vibe_post_id ?? null, reason]
    );
    res.json({ ok: true });
  } catch (e) {
    console.error("Report error:", e);
    res.status(500).json({ error: "Rapor kaydedilemedi" });
  }
});

app.post("/api/blocks", requireLogin, async (req, res) => {
  try {
    const { blocked_user_id } = req.body as { blocked_user_id?: string };
    if (!blocked_user_id) return res.status(400).json({ error: "Eksik parametre" });
    await pool.query(
      `INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2) ON CONFLICT (blocker_id, blocked_id) DO NOTHING`,
      [req.user!.id, blocked_user_id]
    );
    await pool.query(
      `INSERT INTO likes (from_user, to_user, type) VALUES ($1, $2, 'pass') ON CONFLICT (from_user, to_user) DO UPDATE SET type = 'pass'`,
      [req.user!.id, blocked_user_id]
    );
    res.json({ ok: true });
  } catch (e) {
    console.error("Block error:", e);
    res.status(500).json({ error: "Engelleme kaydedilemedi" });
  }
});

/** Kullanıcı hesabını ve tüm fotoğraflarını kalıcı silme (App Store / KVKK uyumu) */
app.delete("/api/users/me", requireLogin, async (req, res) => {
  try {
    const uid = req.user!.id;
    if (req.user!.role === "admin") {
      return res.status(400).json({ error: "Yönetici hesabı bu ekrandan silinemez." });
    }
    const photos = await pool.query(`SELECT url, public_id FROM user_photos WHERE user_id = $1`, [uid]);
    for (const p of photos.rows) {
      try {
        if (p.public_id?.startsWith("local/")) {
          const filename = p.public_id.slice("local/".length);
          await fs.unlink(path.join(process.cwd(), "uploads", filename)).catch(() => undefined);
        } else if (p.public_id && isCloudinaryReady()) {
          await cloudinary.uploader.destroy(p.public_id).catch(() => undefined);
        }
      } catch {
        /* ignore cleanup errors */
      }
    }
    await pool.query(`DELETE FROM users WHERE id = $1`, [uid]);
    if (typeof req.logout === "function") {
      req.logout(() => undefined);
    }
    res.clearCookie("dambul.sid", { path: "/" });
    res.json({ ok: true });
  } catch (e) {
    console.error("[users/me DELETE] hata:", e);
    res.status(500).json({ error: "Hesap silinemedi. Lütfen tekrar deneyin." });
  }
});

app.post("/api/profile-views", requireLogin, async (req, res) => {
  if (!req.user) return res.status(401).end();
  const { viewed_id } = req.body as { viewed_id?: string };
  if (!viewed_id || viewed_id === req.user.id) return res.json({ ok: true });
  await pool.query(
    `INSERT INTO notifications (user_id, actor_id, action) VALUES ($1, $2, $3)`,
    [viewed_id, req.user.id, "profilini görüntüledi"]
  );
  res.json({ ok: true });
});

// --- USER PHOTOS ---

app.post("/api/users/me/photos", requireLogin, async (req, res) => {
  try {
    const { url, order_index, public_id } = req.body as {
      url: string;
      order_index: number;
      public_id?: string | null;
    };
    const uid = req.user!.id;

    const countRes = await pool.query("SELECT COUNT(*) FROM user_photos WHERE user_id = $1", [uid]);
    if (parseInt(countRes.rows[0].count) >= 10) {
      return res.status(400).json({ error: "Maksimum 10 fotoğraf yükleyebilirsiniz" });
    }

    const ins = await pool.query(
      "INSERT INTO user_photos (user_id, url, public_id, order_index) VALUES ($1, $2, $3, $4) RETURNING *",
      [uid, url, public_id ?? null, order_index]
    );
    if (order_index === 0) {
      await pool.query("UPDATE users SET avatar_url = $1, updated_at = NOW() WHERE id = $2", [url, uid]);
    }
    res.json(ins.rows[0]);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Fotoğraf eklenemedi" });
  }
});

app.get("/api/users/:userId/photos", requireLogin, async (req, res) => {
  try {
    const { userId } = req.params;
    const r = await pool.query(
      "SELECT * FROM user_photos WHERE user_id = $1 ORDER BY order_index ASC",
      [userId]
    );
    res.json(r.rows);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Fotoğraflar alınamadı" });
  }
});

app.delete("/api/users/me/photos/:photoId", requireLogin, async (req, res) => {
  try {
    const { photoId } = req.params;
    const uid = req.user!.id;

    const exist = await pool.query("SELECT * FROM user_photos WHERE id = $1 AND user_id = $2", [
      photoId,
      uid,
    ]);
    if (!exist.rows.length) return res.status(404).json({ error: "Fotoğraf bulunamadı" });

    const photo = exist.rows[0] as { url: string; public_id: string | null };
    await pool.query("DELETE FROM user_photos WHERE id = $1", [photoId]);

    try {
      const pid = photo.public_id;
      if (pid?.startsWith("local/")) {
        const filename = pid.slice("local/".length);
        await fs.unlink(path.join(process.cwd(), "uploads", filename)).catch(() => undefined);
      } else if (pid && isCloudinaryReady()) {
        await cloudinary.uploader.destroy(pid);
      } else if (photo.url?.includes("res.cloudinary.com") && isCloudinaryReady()) {
        const parts = photo.url.split("/");
        const last = parts[parts.length - 1];
        const publicId = last.split(".")[0];
        await cloudinary.uploader.destroy(`dambull/${publicId}`);
      }
    } catch (err) {
      console.warn("Fotoğraf depolama silme başarısız", err);
    }

    // Kalan fotoğrafları 0..N-1 şeklinde hizala ve ilk sıradakini ana fotoğraf yap
    const remaining = await pool.query(
      "SELECT id, url FROM user_photos WHERE user_id = $1 ORDER BY order_index ASC, created_at ASC",
      [uid]
    );
    for (let idx = 0; idx < remaining.rows.length; idx++) {
      await pool.query("UPDATE user_photos SET order_index = $1 WHERE id = $2", [
        idx,
        remaining.rows[idx].id,
      ]);
    }
    const nextAvatar = remaining.rows[0]?.url ?? null;
    await pool.query("UPDATE users SET avatar_url = $1, updated_at = NOW() WHERE id = $2", [
      nextAvatar,
      uid,
    ]);

    res.json({ ok: true, avatar_url: nextAvatar });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Fotoğraf silinemedi" });
  }
});

app.patch("/api/users/me/photos/reorder", requireLogin, async (req, res) => {
  try {
    const { photos } = req.body as { photos: { id: string; order_index: number }[] };
    if (!Array.isArray(photos) || photos.length === 0) {
      return res.status(400).json({ error: "Geçersiz fotoğraf sıralaması" });
    }
    const uid = req.user!.id;

    for (const p of photos) {
      await pool.query(
        "UPDATE user_photos SET order_index = $1 WHERE id = $2 AND user_id = $3",
        [p.order_index, p.id, uid]
      );
    }

    const ordered = await pool.query(
      "SELECT * FROM user_photos WHERE user_id = $1 ORDER BY order_index ASC, created_at ASC",
      [uid]
    );
    const mainPhotoUrl = ordered.rows[0]?.url ?? null;
    if (mainPhotoUrl) {
      await pool.query("UPDATE users SET avatar_url = $1, updated_at = NOW() WHERE id = $2", [
        mainPhotoUrl,
        uid,
      ]);
    }

    res.json({ ok: true, avatar_url: mainPhotoUrl, photos: ordered.rows });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Sıralama güncellenemedi" });
  }
});

// Beklenmeyen Rejection ve İstisnaların sunucuyu düşürmesini önleme
process.on("unhandledRejection", (reason, promise) => {
  console.error("[server] Yakalanmamış Rejection (Unhandled Rejection):", reason);
});

process.on("uncaughtException", (err) => {
  console.error("[server] Yakalanmamış İstisna (Uncaught Exception):", err);
});

const distPath = path.join(process.cwd(), "dist");
app.use(express.static(distPath));

app.get("/{*path}", (req, res, next) => {
  if (
    req.path === "/api" ||
    req.path.startsWith("/api/") ||
    req.path === "/uploads" ||
    req.path.startsWith("/uploads/")
  ) {
    return next();
  }
  res.sendFile(path.join(distPath, "index.html"), (err) => {
    if (err && "code" in err && err.code === "ENOENT" && !res.headersSent) {
      res.status(200).json({ status: "ok", message: "Dambul API aktif (Web build bulunamadı)" });
    } else if (err) {
      next(err);
    }
  });
});

// Global Express 5 hata yakalayıcısı — hiçbir rota ham "Internal Server Error" metnine düşmez
app.use((err: any, req: Request, res: Response, _next: NextFunction) => {
  console.error("[server] Yakalanan Express hatası:", req.method, req.originalUrl, err?.message || err);
  if (res.headersSent) return;
  if (req.path.startsWith("/api/auth/google")) {
    const fallbackOrigin = getFrontendOrigin(req);
    return res.redirect(
      302,
      `${fallbackOrigin}/login?error=${encodeURIComponent("Google girişi sırasında sunucu hatası oluştu.")}`
    );
  }
  const status = typeof err?.status === "number" ? err.status : 500;
  res.status(status).json({
    error: status >= 500 ? "Sunucu hatası oluştu. Lütfen tekrar deneyin." : err?.message || "İstek başarısız",
  });
});

async function start() {
  try {
    await initSchema();
  } catch (err) {
    console.error("[server] initSchema hatası (sunucu yine de başlatılıyor):", err);
  }

  const server = app.listen(API_PORT, "0.0.0.0", () => {
    console.log(`API http://localhost:${API_PORT} (0.0.0.0:${API_PORT})`);
    console.log(`Admin Paneli: ${FRONTEND_ORIGIN}/admin (Süper Admin: ${SUPER_ADMIN_EMAIL})`);
    if (!isCloudinaryReady()) {
      console.warn(
        "[upload] Cloudinary env yok; fotoğraflar yerel /uploads klasörüne yazılacak."
      );
    }
    if (clientId && clientSecret) {
      console.log(
        `Google OAuth — Cloud Console'daki Yetkilendirilmiş Yönlendirme URI'leri:\n` +
        `  Web / Localhost: http://localhost:${API_PORT}/api/auth/google/callback\n` +
        `  Mobil: GOOGLE_CALLBACK_URL içinde public HTTPS tünel adresini ayarlayın; URI mobil girişte doğrulanır.`
      );
    }
  });

  server.on("error", (err: any) => {
    if (err?.code === "EADDRINUSE") {
      console.error(`[server] Port ${API_PORT} zaten kullanımda! Başka bir sunucu işlemi açık kalmış olabilir.`);
    } else {
      console.error("[server] HTTP Sunucu Hatası:", err);
    }
  });
}

start().catch((e) => {
  console.error("[server] Başlatma hatası:", e);
});
