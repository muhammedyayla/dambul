import express from "express";
import path from "path";
import fs from "fs/promises";
import { fileURLToPath } from "url";
import { createHash, createHmac, randomBytes, randomUUID } from "crypto";
import cors from "cors";
import session from "express-session";
import passport from "passport";
import multer from "multer";
import { Rest as AblyRest } from "ably";
import dotenv from "dotenv";
import jwt from "jsonwebtoken";
import { v2 as cloudinary } from "cloudinary";
import { pool, initSchema, getAppSettings, isOwnerAdminEmail } from "./db.js";
import { createAdminRouter } from "./adminRoutes.js";
import {
  ALLOWED_UPLOAD_MIMES,
  blurLockedAvatarUrl,
  coarsenCoordinate,
  consumeOAuthExchangeCode,
  createOAuthExchangeCode,
  createRateLimiter,
  detectImageMagicBytes,
  fuzzCoordinates,
  getClientIp,
  getTargetAccessStatus,
  isAdultBirthDate,
  isBlockedOrBanned,
  isLoopbackIp,
  isOwnedCloudinaryPublicId,
  isOwnedUploadPublicId,
  isPrivateOrLoopbackHost,
  isValidUuid,
  resolveSafeLocalUploadPath,
  sanitizeImageUrl,
  sanitizeStringArray,
  securityHeadersMiddleware,
  signOAuthState,
  verifyOAuthState,
  type DetectedImageType,
} from "./security.js";
import type { Request, Response, NextFunction } from "express";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, "../.env") });
dotenv.config();

const IS_PROD = process.env.NODE_ENV === "production";
const UPLOADS_ROOT = path.resolve(process.cwd(), "uploads");

function resolveSecret(envName: "JWT_SECRET" | "SESSION_SECRET"): string {
  const raw = (process.env[envName] || "").trim();
  if (raw.length >= 32) return raw;
  const entropySeed = [
    process.env.GOOGLE_CLIENT_SECRET?.trim(),
    process.env.neon_connection_string?.trim(),
    process.env.DATABASE_URL?.trim(),
  ]
    .filter(Boolean)
    .join("|");
  if (entropySeed.length >= 16) {
    console.warn(
      `[security] UYARI: ${envName} tanımlı değil veya 32 karakterden kısa; ortam gizli anahtarlarından türetildi. Üretimde mutlaka kendi ${envName} değerinizi (>=32 karakter) tanımlayın.`
    );
    return createHmac("sha256", entropySeed).update(`dambull:derived:${envName}:v1`).digest("hex");
  }
  console.warn(
    `[security] ${envName} tanımlı değil veya 32 karakterden kısa; rastgele geçici anahtar üretildi.`
  );
  return randomBytes(32).toString("hex");
}

const JWT_SECRET = resolveSecret("JWT_SECRET");
const SESSION_SECRET = resolveSecret("SESSION_SECRET");
const OAUTH_STATE_SECRET = createHmac("sha256", JWT_SECRET).update("dambull:oauth-state:v1").digest("hex");
const COORD_FUZZ_SALT = createHmac("sha256", JWT_SECRET).update("dambull:coord-fuzz:v1").digest("hex");

const JWT_ISSUER = "dambull";
const JWT_AUDIENCE = "dambull-app";

function signToken(userId: string, tokenVersion = 1): string {
  return jwt.sign({ sub: userId, tv: tokenVersion }, JWT_SECRET, {
    algorithm: "HS256",
    issuer: JWT_ISSUER,
    audience: JWT_AUDIENCE,
    expiresIn: "14d",
  });
}

function verifyToken(token: string): { userId: string; tv: number } | null {
  try {
    const payload = jwt.verify(token, JWT_SECRET, {
      algorithms: ["HS256"],
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
    }) as { sub?: unknown; tv?: unknown };
    if (typeof payload.sub !== "string" || !isValidUuid(payload.sub)) return null;
    if (typeof payload.tv !== "number" || !Number.isFinite(payload.tv)) return null;
    return { userId: payload.sub, tv: payload.tv };
  } catch {
    return null;
  }
}

const FRONTEND_ORIGIN = (
  process.env.FRONTEND_ORIGIN ||
  (IS_PROD ? "https://dambul.onrender.com" : "http://localhost:5173")
)
  .trim()
  .replace(/\/+$/, "");

const ALLOWED_FRONTEND_ORIGINS = new Set<string>(
  [
    FRONTEND_ORIGIN,
    ...(process.env.ALLOWED_FRONTEND_ORIGINS || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
    process.env.PUBLIC_API_URL?.trim() || "",
  ]
    .map((raw) => {
      try {
        return raw ? new URL(raw).origin : "";
      } catch {
        return "";
      }
    })
    .filter(Boolean)
);

function isAllowedOrigin(origin: string | null | undefined): boolean {
  if (!origin) return false;
  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    return false;
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return false;
  if (ALLOWED_FRONTEND_ORIGINS.has(parsed.origin)) return true;
  if (
    parsed.protocol === "http:" &&
    (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1") &&
    process.env.ALLOW_LOCALHOST_ORIGINS !== "false"
  ) {
    return true;
  }
  if (!IS_PROD && parsed.protocol === "http:" && isPrivateOrLoopbackHost(parsed.hostname)) {
    return true;
  }
  return false;
}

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
  process.env.GOOGLE_CALLBACK_URL?.trim() ||
  `http://localhost:${API_PORT}/api/auth/google/callback`;

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES },
  fileFilter: (_req, file, cb) => {
    const mime = (file.mimetype || "").toLowerCase().trim();
    if (!ALLOWED_UPLOAD_MIMES.has(mime)) {
      const err = Object.assign(new Error("INVALID_FILE_TYPE"), { status: 400 });
      return cb(err);
    }
    cb(null, true);
  },
});

function isCloudinaryReady(): boolean {
  return Boolean(CLOUDINARY_CLOUD && CLOUDINARY_KEY && CLOUDINARY_SECRET);
}

function publicBaseUrl(req: Request): string {
  const configured = process.env.PUBLIC_API_URL?.trim().replace(/\/+$/, "");
  if (configured) {
    try {
      const parsed = new URL(configured);
      if (parsed.protocol === "https:" || (!IS_PROD && parsed.protocol === "http:")) {
        return parsed.origin;
      }
    } catch {
      /* ignore invalid env */
    }
  }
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
  const trimmed = uri.trim();
  if (!trimmed || trimmed.length > 512 || /[\u0000-\u001f\u007f\s<>'"]/.test(trimmed)) {
    return false;
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }
  if (parsed.username || parsed.password) return false;

  // Strictly allow dambul://auth and Expo Go auth deep-links (exp://.../auth or exp://.../--/auth)
  if (parsed.protocol === "dambul:") {
    return parsed.hostname === "auth" && (parsed.pathname === "" || parsed.pathname === "/");
  }
  if (
    (parsed.protocol === "exp:" || parsed.protocol === "exps:") &&
    process.env.ALLOW_EXPO_GO_REDIRECT !== "false"
  ) {
    const p = parsed.pathname.replace(/\/+$/, "");
    return p === "" || p === "/auth" || p === "/--/auth" || p.endsWith("/--/auth");
  }
  return false;
}

function getGoogleCallbackUrl(req?: Request, mobile = false): string {
  const configuredCallbackUrl = process.env.GOOGLE_CALLBACK_URL?.trim();
  const configuredIsPublicHttps = Boolean(
    configuredCallbackUrl &&
      configuredCallbackUrl.startsWith("https://") &&
      !isLoopbackUrl(configuredCallbackUrl)
  );
  const reqBase = req ? publicBaseUrl(req) : "";
  const reqIsPublicHttps = Boolean(
    reqBase && reqBase.startsWith("https://") && !isLoopbackUrl(reqBase)
  );

  if (mobile) {
    if (configuredIsPublicHttps && configuredCallbackUrl) {
      return configuredCallbackUrl;
    }
    if (reqIsPublicHttps) {
      return `${reqBase}/api/auth/google/callback`;
    }
    return "https://dambul.onrender.com/api/auth/google/callback";
  }

  if (configuredIsPublicHttps && configuredCallbackUrl) {
    if (!IS_PROD && reqBase && isLoopbackUrl(reqBase)) {
      return `http://localhost:${API_PORT}/api/auth/google/callback`;
    }
    return configuredCallbackUrl;
  }
  if (reqIsPublicHttps) {
    return `${reqBase}/api/auth/google/callback`;
  }
  if (configuredCallbackUrl) {
    if (!IS_PROD && reqBase && isLoopbackUrl(reqBase)) {
      return `http://localhost:${API_PORT}/api/auth/google/callback`;
    }
    return configuredCallbackUrl;
  }
  if (reqBase) {
    if (isLoopbackUrl(reqBase)) {
      return `http://localhost:${API_PORT}/api/auth/google/callback`;
    }
    return `${reqBase}/api/auth/google/callback`;
  }
  return CALLBACK_URL;
}

function getFrontendOrigin(req?: Request): string {
  const tryOrigin = (raw: string | undefined | null): string | null => {
    if (!raw) return null;
    try {
      const origin = new URL(raw.trim()).origin;
      return isAllowedOrigin(origin) ? origin : null;
    } catch {
      return null;
    }
  };

  const queryOrigin =
    typeof req?.query?.frontend_origin === "string" ? tryOrigin(req.query.frontend_origin) : null;
  if (queryOrigin) return queryOrigin;

  const headerOrigin =
    typeof req?.headers?.origin === "string" ? tryOrigin(req.headers.origin) : null;
  if (headerOrigin) return headerOrigin;

  const refererOrigin =
    typeof req?.headers?.referer === "string" ? tryOrigin(req.headers.referer) : null;
  if (refererOrigin && (!req || refererOrigin !== publicBaseUrl(req))) {
    return refererOrigin;
  }

  if (!IS_PROD && req && isLoopbackUrl(publicBaseUrl(req))) {
    return "http://localhost:5173";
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
  userId: string,
  buffer: Buffer,
  detected: DetectedImageType
): Promise<{ url: string; public_id: string }> {
  if (!buffer?.length) {
    throw new Error("empty");
  }
  if (buffer.length > MAX_UPLOAD_BYTES) {
    throw new Error("too_large");
  }
  if (!isValidUuid(userId)) {
    throw new Error("invalid_user");
  }

  const assetUuid = randomUUID();

  if (isCloudinaryReady()) {
    try {
      const ownedPublicId = `dambull/${userId}/${assetUuid}`;
      const result = await new Promise<{ secure_url: string; public_id: string }>(
        (resolve, reject) => {
          const stream = cloudinary.uploader.upload_stream(
            {
              public_id: ownedPublicId,
              overwrite: false,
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

  const filename = `${assetUuid}.${detected.ext}`;
  const userDir = path.resolve(UPLOADS_ROOT, userId);
  if (!userDir.startsWith(UPLOADS_ROOT + path.sep)) {
    throw new Error("invalid_path");
  }
  await fs.mkdir(userDir, { recursive: true });
  const targetPath = path.resolve(userDir, filename);
  if (!targetPath.startsWith(userDir + path.sep)) {
    throw new Error("invalid_path");
  }
  await fs.writeFile(targetPath, buffer);
  return {
    url: `${publicBaseUrl(req)}/uploads/${userId}/${filename}`,
    public_id: `local/${userId}/${filename}`,
  };
}

/**
 * Safely deletes a single stored photo ONLY if its public_id strictly matches
 * the owner's safe local path (contained inside uploads/) or owned Cloudinary prefix.
 */
async function deleteStoredPhoto(ownerUserId: string, publicId: string | null | undefined): Promise<void> {
  if (!publicId || typeof publicId !== "string") return;
  try {
    if (publicId.startsWith("local/")) {
      const safePath = resolveSafeLocalUploadPath(UPLOADS_ROOT, ownerUserId, publicId, true);
      if (safePath) {
        await fs.unlink(safePath).catch(() => undefined);
      }
      return;
    }
    if (isCloudinaryReady() && isOwnedCloudinaryPublicId(ownerUserId, publicId)) {
      await cloudinary.uploader.destroy(publicId).catch(() => undefined);
    }
  } catch (err) {
    console.warn("[photo-cleanup] Depolama silme uyarısı:", err);
  }
}

async function deleteUserStoredPhotos(ownerUserId: string): Promise<void> {
  if (!isValidUuid(ownerUserId)) return;
  const photos = await pool.query(`SELECT public_id FROM user_photos WHERE user_id = $1`, [ownerUserId]);
  for (const row of photos.rows) {
    await deleteStoredPhoto(ownerUserId, row.public_id);
  }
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
  token_version?: number;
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
  return {
    id: u.id,
    name: u.name,
    avatar_url: u.avatar_url,
    city: u.city,
    height: u.height ?? null,
    gender: u.gender,
    bio: u.bio,
    tags: Array.isArray(u.tags) ? u.tags : [],
    personality_humor: u.personality_humor ?? 50,
    personality_energy: u.personality_energy ?? 50,
    personality_lifestyle: u.personality_lifestyle ?? 50,
    personality_first_step: u.personality_first_step ?? 50,
    personality_love_language: u.personality_love_language ?? 50,
    personality_weekend: u.personality_weekend ?? 50,
    show_on_map: Boolean(u.show_on_map),
    extra_photos: u.extra_photos ?? [],
    abstract_qa: u.abstract_qa ?? [],
    is_verified: Boolean(u.is_verified),
    free_now_until: u.free_now_until || null,
    free_now_activity: u.free_now_activity || null,
    last_active_at: u.last_active_at || null,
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
    if (!isValidUuid(id)) return done(null, false);
    const r = await pool.query<Record<string, unknown>>("SELECT * FROM users WHERE id = $1", [id]);
    if (!r.rows[0]) return done(null, false);
    done(null, rowToUser(r.rows[0]));
  } catch (e) {
    done(e);
  }
});

const clientId = (process.env.GOOGLE_CLIENT_ID || process.env.google_oauth_client_id || "").trim();
const clientSecret = (process.env.GOOGLE_CLIENT_SECRET || process.env.google_oauth_client_secret || "").trim();
const ALLOWED_GOOGLE_CLIENT_IDS = Array.from(
  new Set(
    [
      process.env.GOOGLE_CLIENT_ID,
      process.env.google_oauth_client_id,
      process.env.GOOGLE_WEB_CLIENT_ID,
      process.env.GOOGLE_ANDROID_CLIENT_ID,
      process.env.GOOGLE_IOS_CLIENT_ID,
    ]
      .map((v) => (v || "").trim())
      .filter(Boolean)
  )
);

class SignupsDisabledError extends Error {
  constructor() {
    super("Yeni üye kayıtları şu anda kapalıdır.");
    this.name = "SignupsDisabledError";
  }
}

async function upsertGoogleUser(params: {
  googleId: string;
  email: string | null;
  emailVerified: boolean;
  name: string;
  avatar: string | null;
}): Promise<DbUser> {
  const { googleId, email, emailVerified, name, avatar } = params;
  const safeAvatar = sanitizeImageUrl(avatar, IS_PROD);
  const ownerAdmin = emailVerified && isOwnerAdminEmail(email);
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
      [email, name.slice(0, 80), safeAvatar, existing.rows[0].id, ownerAdmin]
    );
    const u = await pool.query("SELECT * FROM users WHERE id = $1", [existing.rows[0].id]);
    await pool.query(
      `INSERT INTO user_profiles (user_id, preferred_gender) VALUES ($1, 'everyone') ON CONFLICT (user_id) DO NOTHING`,
      [u.rows[0].id]
    );
    return rowToUser(u.rows[0]);
  }

  // Only link an existing account by email when Google explicitly verified ownership of that email
  if (email && emailVerified) {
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
        [googleId, name.slice(0, 80), safeAvatar, existingRow.id, ownerAdmin]
      );
      const u = await pool.query("SELECT * FROM users WHERE id = $1", [existingRow.id]);
      await pool.query(
        `INSERT INTO user_profiles (user_id, preferred_gender) VALUES ($1, 'everyone') ON CONFLICT (user_id) DO NOTHING`,
        [u.rows[0].id]
      );
      return rowToUser(u.rows[0]);
    }
  }

  // Enforce allow_new_signups setting for brand-new accounts (founder admin always exempt)
  if (!ownerAdmin) {
    const settings = await getAppSettings();
    if (settings.allow_new_signups === false) {
      throw new SignupsDisabledError();
    }
  }

  const ins = await pool.query(
    `INSERT INTO users (google_id, email, name, avatar_url, role, is_verified)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
    [googleId, email, name.slice(0, 80), safeAvatar, ownerAdmin ? "admin" : "user", ownerAdmin]
  );
  await pool.query(
    `INSERT INTO user_profiles (user_id, preferred_gender) VALUES ($1, 'everyone') ON CONFLICT (user_id) DO NOTHING`,
    [ins.rows[0].id]
  );
  return rowToUser(ins.rows[0]);
}

const app = express();
app.disable("x-powered-by");
app.set("trust proxy", 1);
app.use(securityHeadersMiddleware(IS_PROD));
app.use(
  cors({
    origin: (origin, callback) => {
      // Native mobile apps & server-to-server calls send no Origin header
      if (!origin) return callback(null, true);
      if (isAllowedOrigin(origin)) return callback(null, true);
      return callback(null, false);
    },
    credentials: true,
    methods: ["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "X-Requested-With"],
  })
);

const uploadJsonParser = express.json({ limit: "7mb" });
const defaultJsonParser = express.json({ limit: "256kb" });
app.use((req, res, next) => {
  if (req.path === "/api/upload") {
    return uploadJsonParser(req, res, next);
  }
  return defaultJsonParser(req, res, next);
});

app.use(
  "/uploads",
  (_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Security-Policy", "default-src 'none'; sandbox");
    res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
    next();
  },
  express.static(UPLOADS_ROOT, {
    maxAge: "30d",
    immutable: true,
  })
);
app.use(
  session({
    name: "dambul.sid",
    secret: SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: {
      maxAge: 7 * 24 * 60 * 60 * 1000,
      httpOnly: true,
      sameSite: "lax",
      secure: IS_PROD,
    },
  })
);
app.use(passport.initialize());
app.use(passport.session());

/** Global middleware: check Bearer token + token_version revocation when no session cookie */
async function resolveTokenUser(req: Request, _res: Response, next: NextFunction) {
  if (req.user) return next(); // already resolved via session
  const auth = req.headers.authorization;
  if (auth?.startsWith("Bearer ")) {
    const token = auth.slice(7).trim();
    const verified = verifyToken(token);
    if (verified) {
      try {
        const r = await pool.query<Record<string, unknown>>("SELECT * FROM users WHERE id = $1", [
          verified.userId,
        ]);
        const row = r.rows[0];
        if (row) {
          const currentTv = Number(row.token_version ?? 1);
          if (currentTv === verified.tv) {
            (req as any).user = rowToUser(row);
          }
        }
      } catch {
        /* ignore */
      }
    }
  }
  next();
}

app.use(resolveTokenUser);

// Tiered sliding-window rate limiters
const globalApiLimiter = createRateLimiter({
  windowMs: 5 * 60 * 1000,
  max: 400,
  keyPrefix: "api",
});
const authLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 20,
  keyPrefix: "auth",
  keyByIpOnly: true,
  message: "Çok fazla giriş denemesi. Lütfen 15 dakika sonra tekrar deneyin.",
});
const uploadLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  max: 20,
  keyPrefix: "upload",
  message: "Çok fazla fotoğraf yükleme isteği. Lütfen biraz bekleyin.",
});
const locationPingLimiter = createRateLimiter({
  windowMs: 5 * 60 * 1000,
  max: 30,
  keyPrefix: "locping",
});
const interactionLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  max: 30,
  keyPrefix: "interact",
});
const chatAndLikesLimiter = createRateLimiter({
  windowMs: 5 * 60 * 1000,
  max: 120,
  keyPrefix: "chatlike",
});

app.use("/api", globalApiLimiter);

// Maintenance mode enforcement (cached 15s; exempts auth, public config, and admin routes/founder)
let cachedSettings: { data: Record<string, unknown>; ts: number } | null = null;
async function getCachedAppSettings(): Promise<Record<string, unknown>> {
  const now = Date.now();
  if (cachedSettings && now - cachedSettings.ts < 15_000) {
    return cachedSettings.data;
  }
  const data = await getAppSettings();
  cachedSettings = { data, ts: now };
  return data;
}

app.use("/api", async (req, res, next) => {
  if (
    req.path === "/config/public" ||
    req.path.startsWith("/auth/") ||
    req.path.startsWith("/admin")
  ) {
    return next();
  }
  if (req.user?.role === "admin" && isOwnerAdminEmail(req.user.email)) {
    return next();
  }
  try {
    const settings = await getCachedAppSettings();
    if (settings.maintenance_mode === true) {
      return res.status(503).json({
        error: "Uygulama şu anda bakım modundadır. Lütfen daha sonra tekrar deneyin.",
        maintenance: true,
      });
    }
  } catch {
    /* allow through if settings read fails */
  }
  next();
});

const lastActiveCache = new Map<string, number>();
const MAX_LAST_ACTIVE_CACHE = 5000;

function setLastActiveCache(userId: string, now: number) {
  if (lastActiveCache.size >= MAX_LAST_ACTIVE_CACHE) {
    const cutoff = now - 10 * 60 * 1000;
    for (const [k, ts] of lastActiveCache) {
      if (ts < cutoff) lastActiveCache.delete(k);
    }
    if (lastActiveCache.size >= MAX_LAST_ACTIVE_CACHE) {
      const excess = lastActiveCache.size - MAX_LAST_ACTIVE_CACHE + 1;
      let removed = 0;
      for (const k of lastActiveCache.keys()) {
        lastActiveCache.delete(k);
        removed++;
        if (removed >= excess) break;
      }
    }
  }
  lastActiveCache.set(userId, now);
}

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
    setLastActiveCache(req.user.id, now);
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

app.use(
  "/api/admin",
  createAdminRouter({ signToken, requireAdmin, publicUser, deleteUserStoredPhotos })
);

app.post("/api/auth/dev-login", authLimiter, async (req, res) => {
  if (IS_PROD) {
    return res.status(403).json({ error: "Test girişi canlı ortamda kapalıdır" });
  }
  if (process.env.ENABLE_DEV_LOGIN === "false") {
    return res.status(403).json({ error: "Test girişi yapılandırma ile kapatılmıştır" });
  }
  const clientIp = getClientIp(req);
  if (!isLoopbackIp(clientIp)) {
    return res.status(403).json({ error: "Test girişi yalnızca yerel makineden (localhost) yapılabilir" });
  }
  try {
    const devGoogleId = "dev-test-user-001";
    let r = await pool.query(
      `SELECT * FROM users WHERE google_id = $1 AND role != 'admin' LIMIT 1`,
      [devGoogleId]
    );

    if (!r.rows[0]) {
      const ins = await pool.query(
        `INSERT INTO users (google_id, email, name, avatar_url, city, lat, lng, gender, bio, show_on_map, birth_date, height, is_verified, role)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'user')
         ON CONFLICT (google_id) DO UPDATE SET name = EXCLUDED.name, is_banned = FALSE, role = 'user'
         RETURNING *`,
        [
          devGoogleId,
          "dev@dambul.app",
          "Dev Kullanıcı",
          "https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=600&auto=format&fit=crop&q=80",
          "İstanbul, Kadıköy",
          40.9905,
          29.029,
          "male",
          "Geliştirici test hesabı 🚀",
          true,
          "1998-06-15",
          180,
          true,
        ]
      );
      r = { ...ins, rows: [ins.rows[0]] };
    }

    const user = rowToUser(r.rows[0]);
    if (user.is_banned) {
      return res.status(403).json({ error: "Test hesabı askıya alınmış." });
    }
    await pool.query(
      `INSERT INTO user_profiles (user_id, preferred_gender) VALUES ($1, 'everyone') ON CONFLICT (user_id) DO NOTHING`,
      [user.id]
    );
    const token = signToken(user.id, Number(user.token_version ?? 1));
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

app.get("/api/auth/google", authLimiter, (req, res) => {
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

    if (mobileRedirectUriRaw && !mobileRedirectUri) {
      return res.redirect(
        302,
        `${frontendOrigin}/login?error=${encodeURIComponent("Geçersiz mobil yönlendirme adresi.")}`
      );
    }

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

    const state = signOAuthState(
      {
        mobileUri: mobileRedirectUri || null,
        frontendOrigin,
      },
      OAUTH_STATE_SECRET,
      10 * 60 * 1000
    );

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

app.get("/api/auth/google/callback", authLimiter, async (req, res) => {
  const stateRaw = typeof req.query.state === "string" ? req.query.state : undefined;
  const verifiedState = verifyOAuthState(stateRaw, OAUTH_STATE_SECRET);

  if (!verifiedState) {
    return res.redirect(
      302,
      `${FRONTEND_ORIGIN}/login?error=${encodeURIComponent("Oturum doğrulaması geçersiz veya süresi doldu. Lütfen tekrar giriş yapın.")}`
    );
  }

  const mobileUri =
    verifiedState.mobileUri && isAllowedMobileRedirect(verifiedState.mobileUri)
      ? verifiedState.mobileUri
      : null;
  const frontendOrigin =
    verifiedState.frontendOrigin && isAllowedOrigin(verifiedState.frontendOrigin)
      ? verifiedState.frontendOrigin.replace(/\/+$/, "")
      : FRONTEND_ORIGIN;
  // Always derive callbackURL strictly server-side (never read from client/state)
  const callbackURL = getGoogleCallbackUrl(req, Boolean(mobileUri));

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
        error: "Google girişi iptal edildi veya reddedildi.",
      });
    }

    const code = typeof req.query.code === "string" ? req.query.code.trim() : "";
    if (!code) {
      return redirectWithParams({ error: "Google yetkilendirme kodu eksik." });
    }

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
      });
      return redirectWithParams({
        error: "Google kimlik doğrulaması başarısız oldu. Lütfen tekrar deneyin.",
      });
    }

    let googleId = "";
    let email: string | null = null;
    let emailVerified = false;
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
          email_verified?: boolean | string;
          name?: string;
          given_name?: string;
          picture?: string;
        };
        googleId = gUser.sub || "";
        email = gUser.email ?? null;
        emailVerified = gUser.email_verified === true || gUser.email_verified === "true";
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
          aud?: string;
          iss?: string;
          exp?: string | number;
          email?: string;
          email_verified?: boolean | string;
          name?: string;
          given_name?: string;
          picture?: string;
        };
        const validIss =
          payload.iss === "https://accounts.google.com" || payload.iss === "accounts.google.com";
        const validExp = Number(payload.exp) * 1000 > Date.now();
        const validAud =
          ALLOWED_GOOGLE_CLIENT_IDS.length === 0 ||
          (typeof payload.aud === "string" && ALLOWED_GOOGLE_CLIENT_IDS.includes(payload.aud));
        if (validIss && validExp && validAud) {
          googleId = payload.sub || "";
          email = payload.email ?? null;
          emailVerified = payload.email_verified === true || payload.email_verified === "true";
          name = payload.name || payload.given_name || "Kullanıcı";
          avatar = payload.picture ?? null;
        }
      }
    }

    if (!googleId) {
      return redirectWithParams({ error: "Google hesap bilgisi alınamadı." });
    }

    const user = await upsertGoogleUser({ googleId, email, emailVerified, name, avatar });
    if (user.is_banned) {
      return redirectWithParams({
        error: user.ban_reason
          ? `Hesabınız askıya alındı: ${user.ban_reason}`
          : "Hesabınız askıya alınmıştır.",
      });
    }

    // Regenerate session on web login to prevent session fixation
    if (!mobileUri && req.session && typeof req.login === "function") {
      try {
        await new Promise<void>((resolve) => {
          req.session.regenerate((regenErr) => {
            if (regenErr) {
              console.warn("[google-callback] Session regenerate uyarısı:", regenErr?.message);
              return resolve();
            }
            req.login(user, (loginErr) => {
              if (loginErr) {
                console.warn("[google-callback] Session uyarısı:", loginErr?.message);
              }
              resolve();
            });
          });
        });
      } catch {
        /* ignore session failure; one-time code exchange will establish auth */
      }
    }

    // Issue short-lived (90s), single-use exchange code instead of putting JWT in URL
    const exchangeCode = createOAuthExchangeCode(user.id, Number(user.token_version ?? 1), 90_000);
    return redirectWithParams({ code: exchangeCode });
  } catch (err: any) {
    if (err instanceof SignupsDisabledError) {
      return redirectWithParams({ error: err.message });
    }
    console.error("[google-callback] Beklenmeyen hata:", err?.message || err);
    return redirectWithParams({
      error: "Google girişi sırasında sunucu hatası oluştu. Lütfen tekrar deneyin.",
    });
  }
});

/**
 * Tek kullanımlık OAuth kodunu JWT + kullanıcı oturumuna dönüştürür (URL'de JWT sızıntısını önler).
 */
app.post("/api/auth/exchange", authLimiter, async (req, res) => {
  try {
    const { code } = req.body as { code?: string };
    const entry = consumeOAuthExchangeCode(code);
    if (!entry) {
      return res.status(401).json({ error: "Geçersiz veya süresi dolmuş giriş kodu." });
    }

    const r = await pool.query<Record<string, unknown>>("SELECT * FROM users WHERE id = $1 LIMIT 1", [
      entry.userId,
    ]);
    if (!r.rows[0]) {
      return res.status(401).json({ error: "Kullanıcı bulunamadı." });
    }
    const user = rowToUser(r.rows[0]);
    if (user.is_banned) {
      return res.status(403).json({
        error: user.ban_reason
          ? `Hesabınız askıya alındı: ${user.ban_reason}`
          : "Hesabınız askıya alınmıştır.",
      });
    }
    const currentTv = Number(user.token_version ?? 1);
    if (currentTv !== entry.tokenVersion) {
      return res.status(401).json({ error: "Oturum geçersiz kılınmış. Lütfen tekrar giriş yapın." });
    }

    const token = signToken(user.id, currentTv);
    if (req.session && typeof req.login === "function") {
      return req.session.regenerate((regenErr) => {
        if (regenErr) {
          return res.json({ ok: true, token, user: publicUser(user) });
        }
        req.login(user, () => {
          res.json({ ok: true, token, user: publicUser(user) });
        });
      });
    }
    return res.json({ ok: true, token, user: publicUser(user) });
  } catch (e) {
    console.error("[auth/exchange] hata:", e);
    res.status(500).json({ error: "Oturum takası başarısız." });
  }
});

/**
 * Mobil Google OAuth (expo-auth-session):
 * Frontend, Google'dan aldığı access_token veya id_token'ı buraya gönderir.
 * Backend iss/aud/azp/exp/email_verified kontrollerini yapar, kullanıcıyı bulur/oluşturur ve JWT döner.
 */
app.post("/api/auth/google/mobile", authLimiter, async (req, res) => {
  const { access_token, id_token } = req.body as { access_token?: string; id_token?: string };
  if (
    (!access_token || typeof access_token !== "string") &&
    (!id_token || typeof id_token !== "string")
  ) {
    return res.status(400).json({ error: "access_token veya id_token gerekli" });
  }
  if (IS_PROD && ALLOWED_GOOGLE_CLIENT_IDS.length === 0) {
    return res.status(503).json({ error: "Google OAuth istemci kimliği sunucuda yapılandırılmamış." });
  }
  try {
    let googleId = "";
    let email: string | null = null;
    let emailVerified = false;
    let name = "Kullanıcı";
    let avatar: string | null = null;

    if (id_token && typeof id_token === "string") {
      const gRes = await fetch(
        `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(id_token.trim())}`
      );
      if (!gRes.ok) {
        return res.status(401).json({ error: "Geçersiz Google id_token" });
      }
      const payload = (await gRes.json()) as {
        sub?: string;
        iss?: string;
        aud?: string;
        azp?: string;
        exp?: string | number;
        email?: string;
        email_verified?: boolean | string;
        name?: string;
        given_name?: string;
        picture?: string;
      };

      const validIss =
        payload.iss === "https://accounts.google.com" || payload.iss === "accounts.google.com";
      const expMs = Number(payload.exp) * 1000;
      const validExp = Number.isFinite(expMs) && expMs > Date.now();
      const matchesClient =
        ALLOWED_GOOGLE_CLIENT_IDS.length === 0 ||
        (typeof payload.aud === "string" && ALLOWED_GOOGLE_CLIENT_IDS.includes(payload.aud)) ||
        (typeof payload.azp === "string" && ALLOWED_GOOGLE_CLIENT_IDS.includes(payload.azp));
      const isEmailVerified =
        payload.email_verified === true || payload.email_verified === "true";

      if (!validIss || !validExp || !matchesClient) {
        return res.status(401).json({ error: "Google id_token doğrulaması reddedildi." });
      }
      if (!isEmailVerified) {
        return res.status(401).json({ error: "Doğrulanmamış Google e-posta hesabı ile giriş yapılamaz." });
      }

      googleId = payload.sub || "";
      email = payload.email ?? null;
      emailVerified = true;
      name = payload.name || payload.given_name || "Kullanıcı";
      avatar = payload.picture ?? null;
    } else if (access_token && typeof access_token === "string") {
      const cleanAccess = access_token.trim();
      // Verify audience / client binding & verified email via tokeninfo first
      const tiRes = await fetch(
        `https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(cleanAccess)}`
      );
      if (!tiRes.ok) {
        return res.status(401).json({ error: "Geçersiz Google access_token" });
      }
      const ti = (await tiRes.json()) as {
        aud?: string;
        azp?: string;
        expires_in?: string | number;
        email_verified?: boolean | string;
        verified_email?: boolean | string;
      };
      const matchesClient =
        ALLOWED_GOOGLE_CLIENT_IDS.length === 0 ||
        (typeof ti.aud === "string" && ALLOWED_GOOGLE_CLIENT_IDS.includes(ti.aud)) ||
        (typeof ti.azp === "string" && ALLOWED_GOOGLE_CLIENT_IDS.includes(ti.azp));
      const expiresIn = Number(ti.expires_in);
      const tiVerified =
        ti.email_verified === true ||
        ti.email_verified === "true" ||
        ti.verified_email === true ||
        ti.verified_email === "true";

      if (!matchesClient || !Number.isFinite(expiresIn) || expiresIn <= 0 || !tiVerified) {
        return res.status(401).json({ error: "Google access_token doğrulaması reddedildi." });
      }

      const gRes = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
        headers: { Authorization: `Bearer ${cleanAccess}` },
      });
      if (!gRes.ok) {
        return res.status(401).json({ error: "Google profil bilgisi alınamadı" });
      }
      const gUser = (await gRes.json()) as {
        sub?: string;
        email?: string;
        email_verified?: boolean | string;
        name?: string;
        given_name?: string;
        picture?: string;
      };
      if (!(gUser.email_verified === true || gUser.email_verified === "true")) {
        return res.status(401).json({ error: "Doğrulanmamış Google e-posta hesabı ile giriş yapılamaz." });
      }
      googleId = gUser.sub || "";
      email = gUser.email ?? null;
      emailVerified = true;
      name = gUser.name || gUser.given_name || "Kullanıcı";
      avatar = gUser.picture ?? null;
    }

    if (!googleId) {
      return res.status(401).json({ error: "Google profil bilgisi alınamadı" });
    }

    const user = await upsertGoogleUser({ googleId, email, emailVerified, name, avatar });
    if (user.is_banned) {
      return res.status(403).json({
        error: user.ban_reason
          ? `Hesabınız askıya alındı: ${user.ban_reason}`
          : "Hesabınız askıya alınmıştır.",
      });
    }

    const token = signToken(user.id, Number(user.token_version ?? 1));
    if (req.session && typeof req.login === "function") {
      req.session.regenerate((regenErr) => {
        if (regenErr) {
          return res.json({ ok: true, user: publicUser(user), token });
        }
        req.login(user, (err) => {
          if (err) {
            console.warn("[mobile-auth] req.login hatası (JWT ile devam):", err?.message);
          }
          res.json({ ok: true, user: publicUser(user), token });
        });
      });
    } else {
      res.json({ ok: true, user: publicUser(user), token });
    }
  } catch (err) {
    if (err instanceof SignupsDisabledError) {
      return res.status(403).json({ error: err.message });
    }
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
      completionPercent: score,
      missingPhotosCount,
    });
  } catch (e) {
    console.error("[auth/me] hata:", e);
    res.status(500).json({ error: "Profil bilgisi alınamadı" });
  }
});

app.post("/api/auth/logout", async (req, res) => {
  try {
    // Mevcut JWT'leri anında iptal et (token_version artır)
    if (req.user?.id) {
      await pool
        .query(`UPDATE users SET token_version = token_version + 1, updated_at = NOW() WHERE id = $1`, [
          req.user.id,
        ])
        .catch(() => undefined);
    }

    const finish = () => {
      res.clearCookie("dambul.sid", { path: "/" });
      res.json({ ok: true });
    };

    if (typeof req.logout === "function") {
      req.logout(() => {
        if (req.session) {
          req.session.destroy(() => finish());
        } else {
          finish();
        }
      });
    } else if (req.session) {
      req.session.destroy(() => finish());
    } else {
      finish();
    }
  } catch (e) {
    console.error("[auth/logout] hata:", e);
    res.status(500).json({ error: "Çıkış başarısız" });
  }
});

app.post(
  "/api/upload",
  requireLogin,
  uploadLimiter,
  (req, res, next) => {
    const ct = String(req.headers["content-type"] || "");
    if (ct.includes("multipart/form-data")) {
      return upload.single("photo")(req, res, next);
    }
    next();
  },
  async (req, res) => {
    try {
      let buffer: Buffer | null = null;

      if (req.file?.buffer) {
        buffer = req.file.buffer;
      } else {
        const body = req.body as { image_base64?: string; mime?: string };
        const raw = body?.image_base64;
        if (!raw || typeof raw !== "string") {
          return res.status(400).json({ error: "Dosya yok" });
        }
        if (body.mime && !ALLOWED_UPLOAD_MIMES.has(String(body.mime).toLowerCase().trim())) {
          return res.status(400).json({ error: "Yalnızca JPEG, PNG ve WebP görselleri desteklenir." });
        }
        const cleaned = raw.replace(/^data:image\/(?:jpeg|jpg|png|webp);base64,/i, "");
        if (cleaned.startsWith("data:")) {
          return res.status(400).json({ error: "Desteklenmeyen dosya formatı." });
        }
        buffer = Buffer.from(cleaned, "base64");
      }

      if (!buffer || buffer.length === 0) {
        return res.status(400).json({ error: "Dosya boş" });
      }
      if (buffer.length > MAX_UPLOAD_BYTES) {
        return res.status(413).json({ error: "Dosya çok büyük (max 5MB)" });
      }

      // Magic-byte verification (strictly JPEG, PNG, WebP — rejects SVG, HTML, scripts, polyglots)
      const detected = detectImageMagicBytes(buffer);
      if (!detected) {
        return res.status(400).json({
          error: "Geçersiz görsel dosyası. Yalnızca JPEG, PNG veya WebP yükleyebilirsiniz.",
        });
      }

      const saved = await persistImageBuffer(req, req.user!.id, buffer, detected);
      res.json(saved);
    } catch (e) {
      console.error("[upload] hata:", e);
      const status = e instanceof Error && e.message === "too_large" ? 413 : 500;
      const msg =
        e instanceof Error && e.message === "too_large"
          ? "Dosya çok büyük (max 5MB)"
          : "Yükleme başarısız";
      res.status(status).json({ error: msg });
    }
  }
);

app.patch("/api/users/me", requireLogin, async (req, res) => {
  try {
    const b = { ...(req.body as Record<string, unknown>) };
    if (
      "languages" in b &&
      b.languages != null &&
      (!Array.isArray(b.languages) ||
        b.languages.length > 3 ||
        b.languages.some((language) => typeof language !== "string" || language.length > 40))
    ) {
      return res.status(400).json({ error: "En fazla 3 dil seçebilirsiniz" });
    }

    // Security: free_now_until is NEVER user-writable via PATCH /api/users/me (managed by POST /api/free-now)
    delete b.free_now_until;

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
    ] as const;

    const me = req.user!;

    if (b.preferred_gender && !b.pref_gender) {
      b.pref_gender = b.preferred_gender;
    } else if (b.pref_gender && !b.preferred_gender) {
      b.preferred_gender = b.pref_gender;
    }

    // Input validation: text caps, safe URLs, numeric bounds, and 18+ age check
    if ("name" in b && b.name != null) {
      if (typeof b.name !== "string") return res.status(400).json({ error: "Geçersiz ad." });
      const clean = b.name.trim();
      if (clean.length > 80) return res.status(400).json({ error: "Ad en fazla 80 karakter olabilir." });
      b.name = clean;
    }
    if ("city" in b && b.city != null) {
      if (typeof b.city !== "string") return res.status(400).json({ error: "Geçersiz şehir." });
      b.city = b.city.trim().slice(0, 100);
    }
    if ("bio" in b && b.bio != null) {
      if (typeof b.bio !== "string") return res.status(400).json({ error: "Geçersiz biyografi." });
      b.bio = b.bio.trim().slice(0, 600);
    }
    if ("gender" in b && b.gender != null) {
      if (typeof b.gender !== "string") return res.status(400).json({ error: "Geçersiz cinsiyet." });
      b.gender = b.gender.trim().slice(0, 30);
    }
    if ("pref_gender" in b && b.pref_gender != null) {
      if (typeof b.pref_gender !== "string") return res.status(400).json({ error: "Geçersiz tercih." });
      b.pref_gender = b.pref_gender.trim().slice(0, 20);
    }
    if ("free_now_activity" in b && b.free_now_activity != null) {
      if (typeof b.free_now_activity !== "string") {
        return res.status(400).json({ error: "Geçersiz aktivite." });
      }
      b.free_now_activity = b.free_now_activity.trim().slice(0, 60);
    }
    if ("avatar_url" in b) {
      if (b.avatar_url == null || b.avatar_url === "") {
        b.avatar_url = null;
      } else {
        const safeUrl = sanitizeImageUrl(b.avatar_url, IS_PROD);
        if (!safeUrl) {
          return res.status(400).json({ error: "Geçersiz veya güvenli olmayan fotoğraf adresi." });
        }
        b.avatar_url = safeUrl;
      }
    }
    if ("lat" in b && b.lat != null) {
      const n = Number(b.lat);
      if (!Number.isFinite(n) || n < -90 || n > 90) {
        return res.status(400).json({ error: "Geçersiz enlem koordinatı." });
      }
      b.lat = n;
    }
    if ("lng" in b && b.lng != null) {
      const n = Number(b.lng);
      if (!Number.isFinite(n) || n < -180 || n > 180) {
        return res.status(400).json({ error: "Geçersiz boylam koordinatı." });
      }
      b.lng = n;
    }
    if ("height" in b && b.height != null) {
      const h = Number(b.height);
      if (!Number.isFinite(h) || h < 120 || h > 240) {
        return res.status(400).json({ error: "Boy 120 ile 240 cm arasında olmalıdır." });
      }
      b.height = Math.round(h);
    }
    const personalityCols = [
      "personality_humor",
      "personality_energy",
      "personality_lifestyle",
      "personality_first_step",
      "personality_love_language",
      "personality_weekend",
    ] as const;
    for (const pCol of personalityCols) {
      if (pCol in b && b[pCol] != null) {
        const val = Number(b[pCol]);
        if (!Number.isFinite(val)) {
          return res.status(400).json({ error: "Geçersiz kişilik ölçeği değeri." });
        }
        b[pCol] = Math.max(0, Math.min(100, Math.round(val)));
      }
    }
    if ("birth_date" in b) {
      if (b.birth_date == null || b.birth_date === "") {
        b.birth_date = null;
      } else {
        const checked = isAdultBirthDate(b.birth_date);
        if (!checked.valid) {
          return res.status(400).json({
            error: "Geçerli bir doğum tarihi girin (Dambull için en az 18 yaşında olmalısınız).",
          });
        }
        b.birth_date = checked.normalized;
      }
    }
    if ("tags" in b && b.tags != null) {
      const cleanTags = sanitizeStringArray(b.tags, 20, 40);
      if (!cleanTags) return res.status(400).json({ error: "Geçersiz etiket listesi." });
      b.tags = JSON.stringify(cleanTags);
    }
    if ("extra_photos" in b && b.extra_photos != null) {
      if (!Array.isArray(b.extra_photos) || b.extra_photos.length > 10) {
        return res.status(400).json({ error: "En fazla 10 ek fotoğraf eklenebilir." });
      }
      const cleanExtras: string[] = [];
      for (const item of b.extra_photos) {
        const safe = sanitizeImageUrl(item, IS_PROD);
        if (!safe) return res.status(400).json({ error: "Geçersiz fotoğraf URL'si." });
        cleanExtras.push(safe);
      }
      b.extra_photos = JSON.stringify(cleanExtras);
    }
    if ("abstract_qa" in b && b.abstract_qa != null) {
      if (!Array.isArray(b.abstract_qa) || b.abstract_qa.length > 10) {
        return res.status(400).json({ error: "Geçersiz soru-cevap verisi." });
      }
      b.abstract_qa = JSON.stringify(b.abstract_qa);
    }

    // Sayısal tercih alanlarını güvenli tamsayı sınırlarına çek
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

    const profileStringLimits: Record<string, number> = {
      preferred_gender: 20,
      live_vibe: 120,
      looking_for: 50,
      personality_type: 100,
      alcohol_habit: 50,
      smoking_habit: 50,
      education_level: 100,
      family_plans: 100,
      communication_style: 100,
      pets: 50,
      zodiac_sign: 20,
    };

    const pSets: string[] = [];
    const pVals: unknown[] = [];
    let pi = 1;
    const arrayCols = new Set([
      "languages",
      "lifestyle_tags",
      "favorite_activities",
      "sports",
    ]);
    for (const key of profileAllowed) {
      if (key in b) {
        let val = b[key];
        if (arrayCols.has(key)) {
          if (val != null) {
            const maxItems = key === "languages" ? 3 : 20;
            const cleanedArr = sanitizeStringArray(val, maxItems, 40);
            if (!cleanedArr) {
              return res.status(400).json({ error: "Geçersiz profil listesi." });
            }
            val = cleanedArr;
          }
        } else {
          if (Array.isArray(val)) {
            val = val.map((v) => String(v)).join(", ");
          }
          if (typeof val === "string") {
            const cap = profileStringLimits[key] ?? 100;
            val = val.trim().slice(0, cap);
          }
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
      const fuzzed = fuzzCoordinates(
        String(row.id),
        Number(row.lat),
        Number(row.lng),
        COORD_FUZZ_SALT
      );
      return {
        id: row.id,
        name: row.name,
        avatar_url: optimizeServerImageUrl(rawAvatar, "card"),
        lat: fuzzed.lat,
        lng: fuzzed.lng,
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
              p.favorite_activities, p.sports,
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
        is_verified: Boolean(row.is_verified),
        last_active_at: row.last_active_at || null,
        active_responder: (row.sent_msg_count || 0) >= 2,
        free_now_until: row.free_now_until || null,
        free_now_activity: row.free_now_activity || null,
        crossing: row.crossing_count
          ? {
              count: row.crossing_count,
              crossing_count: row.crossing_count,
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
      };
    });
    res.json(out);
  } catch (e) {
    console.error("[users/swipe] hata:", e);
    res.status(500).json({ error: "Profiller yüklenemedi" });
  }
});

app.post("/api/likes", requireLogin, chatAndLikesLimiter, async (req, res) => {
  try {
    if (!req.user) return res.status(401).end();
    const { to_user, type, note } = req.body as {
      to_user?: string;
      type?: string;
      note?: string;
    };
    if (!isValidUuid(to_user) || !type) return res.status(400).json({ error: "Eksik veya geçersiz parametre" });
    if (type !== "like" && type !== "pass") {
      return res.status(400).json({ error: "Geçersiz oylama türü" });
    }
    if (to_user === req.user.id) return res.status(400).json({ error: "Geçersiz" });

    const access = await getTargetAccessStatus(req.user.id, to_user, {
      disallowAdminTarget: req.user.role !== "admin",
    });
    if (!access.exists) return res.status(404).json({ error: "Kullanıcı bulunamadı" });
    if (access.blocked) return res.status(403).json({ error: "Bu kullanıcıyla etkileşim kurulamıyor." });

    const cleanNote =
      type === "like" && typeof note === "string" && note.trim().length > 0
        ? note.trim().slice(0, 160)
        : null;

    await pool.query(
      `INSERT INTO likes (from_user, to_user, type, note, created_at) VALUES ($1, $2, $3, $4, NOW())
       ON CONFLICT (from_user, to_user) DO UPDATE SET type = EXCLUDED.type, note = EXCLUDED.note, created_at = NOW()`,
      [req.user.id, to_user, type, cleanNote]
    );

    let matched = false;
    let threadId: string | null = null;

    if (type === "like") {
      const notifAction = cleanNote
        ? `sana bir Kıvılcım Notu bıraktı ✨: "${cleanNote}"`
        : "seni beğendi";
      await pool.query(
        `INSERT INTO notifications (user_id, actor_id, action) VALUES ($1, $2, $3)`,
        [to_user, req.user.id, notifAction]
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

        if (threadId && cleanNote) {
          const msgIns = await pool.query(
            `INSERT INTO messages (thread_id, sender_id, body, delivered_at) VALUES ($1, $2, $3, NOW()) RETURNING *`,
            [threadId, req.user.id, `✨ ${cleanNote}`]
          );
          const ablyKey = process.env.ably_token;
          if (isValidAblyKey(ablyKey) && msgIns.rows[0]) {
            try {
              const rest = new AblyRest({ key: ablyKey });
              await rest.channels.get(`chat:${threadId}`).publish("message", {
                ...msgIns.rows[0],
                read_at: null,
                status: "delivered",
              });
            } catch {
              /* ignore */
            }
          }
        }
      }
    }

    res.json({ ok: true, matched, thread_id: threadId, note: cleanNote });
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

app.patch("/api/decisions/:targetUserId", requireLogin, chatAndLikesLimiter, async (req, res) => {
  try {
    const uid = req.user!.id;
    const targetUserId = String(req.params.targetUserId || "");
    const { type } = req.body as { type?: "like" | "pass" | "reset" };

    if (!isValidUuid(targetUserId) || targetUserId === uid) {
      return res.status(400).json({ error: "Geçersiz kullanıcı" });
    }
    if (!type || !["like", "pass", "reset"].includes(type)) {
      return res.status(400).json({ error: "Geçersiz karar türü" });
    }

    if (type === "reset") {
      await pool.query(`DELETE FROM likes WHERE from_user = $1 AND to_user = $2`, [uid, targetUserId]);
      return res.json({ ok: true, type: "reset", matched: false, thread_id: null });
    }

    const access = await getTargetAccessStatus(uid, targetUserId, {
      disallowAdminTarget: req.user!.role !== "admin",
    });
    if (!access.exists) return res.status(404).json({ error: "Kullanıcı bulunamadı" });
    if (access.blocked) return res.status(403).json({ error: "Bu kullanıcıyla etkileşim kurulamıyor." });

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
       JOIN users other_u ON other_u.id = CASE WHEN t.user_a = $1 THEN t.user_b ELSE t.user_a END
       WHERE (t.user_a = $1 OR t.user_b = $1)
         AND m.sender_id != $1
         AND m.read_at IS NULL
         AND other_u.is_banned = FALSE
         AND other_u.id NOT IN (SELECT blocked_id FROM blocks WHERE blocker_id = $1)
         AND other_u.id NOT IN (SELECT blocker_id FROM blocks WHERE blocked_id = $1)`,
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
              t.closed_at,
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
       WHERE (t.user_a = $1 OR t.user_b = $1)
         AND u.is_banned = FALSE
         AND u.id NOT IN (SELECT blocked_id FROM blocks WHERE blocker_id = $1)
         AND u.id NOT IN (SELECT blocker_id FROM blocks WHERE blocked_id = $1)
       ORDER BY COALESCE(lm.created_at, t.created_at) DESC
       LIMIT 100`,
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
        closed_at: row.closed_at || null,
        is_closed: Boolean(row.closed_at),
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
    const threadId = String(req.params.threadId || "");
    if (!isValidUuid(threadId)) return res.status(400).json({ error: "Geçersiz sohbet kimliği" });
    const p = await pool.query(
      `SELECT id, user_a, user_b, closed_at FROM chat_threads WHERE id = $1 AND (user_a = $2 OR user_b = $2)`,
      [threadId, uid]
    );
    if (!p.rows.length) return res.status(403).json({ error: "Erişim yok" });

    const thread = p.rows[0];
    const otherId = thread.user_a === uid ? thread.user_b : thread.user_a;

    if (await isBlockedOrBanned(uid, otherId)) {
      return res.status(403).json({ error: "Bu sohbete erişilemiyor." });
    }

    // Gelen okunmamış mesajları okundu işaretle (okunmamış sayacı temizlenir)
    await pool.query(
      `UPDATE messages SET read_at = NOW(), delivered_at = COALESCE(delivered_at, NOW())
       WHERE thread_id = $1 AND sender_id != $2 AND read_at IS NULL`,
      [threadId, uid]
    );

    const reqLimit = Number(req.query.limit);
    const msgLimit = Number.isFinite(reqLimit) && reqLimit > 0 ? Math.min(200, Math.round(reqLimit)) : 150;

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
        `SELECT * FROM (
           SELECT id, sender_id, body, delivered_at, read_at, created_at
           FROM messages
           WHERE thread_id = $1
           ORDER BY created_at DESC
           LIMIT $2
         ) sub
         ORDER BY created_at ASC`,
        [threadId, msgLimit]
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
      is_closed: Boolean(thread.closed_at),
      closed_at: thread.closed_at || null,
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
    const threadId = String(req.params.threadId || "");
    if (!isValidUuid(threadId)) return res.status(400).json({ error: "Geçersiz sohbet kimliği" });
    const p = await pool.query(
      `SELECT id, user_a, user_b FROM chat_threads WHERE id = $1 AND (user_a = $2 OR user_b = $2)`,
      [threadId, uid]
    );
    if (!p.rows.length) return res.status(403).json({ error: "Erişim yok" });
    const otherId = p.rows[0].user_a === uid ? p.rows[0].user_b : p.rows[0].user_a;
    if (await isBlockedOrBanned(uid, otherId)) {
      return res.status(403).json({ error: "Bu sohbete erişilemiyor." });
    }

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

/** Anti-Ghosting: Nazik Kapanış — karşı tarafı havada bırakmadan saygılı bir veda mesajı gönderir ve sohbeti kilitler */
app.post("/api/chat/:threadId/close", requireLogin, async (req, res) => {
  try {
    const uid = req.user!.id;
    const threadId = String(req.params.threadId || "");
    if (!isValidUuid(threadId)) return res.status(400).json({ error: "Geçersiz sohbet kimliği" });
    const { note } = req.body as { note?: string };
    const p = await pool.query(
      `SELECT id, user_a, user_b, closed_at FROM chat_threads WHERE id = $1 AND (user_a = $2 OR user_b = $2)`,
      [threadId, uid]
    );
    if (!p.rows.length) return res.status(403).json({ error: "Erişim yok" });
    const otherId = p.rows[0].user_a === uid ? p.rows[0].user_b : p.rows[0].user_a;
    if (await isBlockedOrBanned(uid, otherId)) {
      return res.status(403).json({ error: "Bu sohbete erişilemiyor." });
    }
    if (p.rows[0].closed_at) {
      return res.json({ ok: true, already_closed: true });
    }

    const cleanNote =
      typeof note === "string" && note.trim()
        ? note.trim().slice(0, 280)
        : "Tanıştığıma memnun oldum ama aradığım enerjiyi hissedemedim. Sana harika bir yolculuk dilerim! ✨";

    await pool.query(
      `INSERT INTO messages (thread_id, sender_id, body, delivered_at) VALUES ($1, $2, $3, NOW())`,
      [threadId, uid, `🕊️ ${cleanNote}`]
    );
    await pool.query(
      `UPDATE chat_threads SET closed_at = NOW(), closed_by = $2 WHERE id = $1`,
      [threadId, uid]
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

app.post("/api/chat/:threadId/messages", requireLogin, chatAndLikesLimiter, async (req, res) => {
  try {
    if (!req.user) return res.status(401).end();
    const threadId = String(req.params.threadId || "");
    if (!isValidUuid(threadId)) return res.status(400).json({ error: "Geçersiz sohbet kimliği" });
    const { body } = req.body as { body?: string };
    const cleanBody = typeof body === "string" ? body.trim() : "";
    if (!cleanBody) return res.status(400).json({ error: "Mesaj boş" });
    if (cleanBody.length > 2000) {
      return res.status(400).json({ error: "Mesaj en fazla 2000 karakter olabilir" });
    }
    const p = await pool.query(
      `SELECT id, user_a, user_b, closed_at FROM chat_threads WHERE id = $1 AND (user_a = $2 OR user_b = $2)`,
      [threadId, req.user.id]
    );
    if (!p.rows.length) return res.status(403).json({ error: "Erişim yok" });
    const otherId = p.rows[0].user_a === req.user.id ? p.rows[0].user_b : p.rows[0].user_a;
    if (await isBlockedOrBanned(req.user.id, otherId)) {
      return res.status(403).json({ error: "Bu kullanıcıya mesaj gönderilemiyor." });
    }
    if (p.rows[0].closed_at) {
      return res.status(403).json({ error: "Bu sohbet kapatılmıştır." });
    }
    const ins = await pool.query(
      `INSERT INTO messages (thread_id, sender_id, body, delivered_at) VALUES ($1, $2, $3, NOW()) RETURNING *`,
      [threadId, req.user.id, cleanBody]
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

app.post("/api/chat/threads", requireLogin, chatAndLikesLimiter, async (req, res) => {
  try {
    if (!req.user) return res.status(401).end();
    const { other_user_id } = req.body as { other_user_id?: string };
    if (!isValidUuid(other_user_id) || other_user_id === req.user.id) {
      return res.status(400).json({ error: "Geçersiz kullanıcı" });
    }
    const access = await getTargetAccessStatus(req.user.id, other_user_id, {
      disallowAdminTarget: req.user.role !== "admin",
    });
    if (!access.exists || access.blocked) {
      return res.status(403).json({ error: "Bu kullanıcıyla sohbet başlatılamıyor." });
    }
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
  } catch (e) {
    console.error("[chat/threads POST] hata:", e);
    res.status(500).json({ error: "Sohbet başlatılamadı" });
  }
});

// ============================================================================
// ÖZGÜN ÖZELLİK 1: KIVILCIM DÜELLOSU (Spark Sync Dual-Blind Game)
// ============================================================================

type SparkGameQuestion = {
  id: string;
  emoji: string;
  prompt_tr: string;
  prompt_en: string;
  option_a_tr: string;
  option_a_en: string;
  option_b_tr: string;
  option_b_en: string;
};

const SPARK_GAME_QUESTIONS: SparkGameQuestion[] = [
  {
    id: "sunset_vs_midnight",
    emoji: "🌇",
    prompt_tr: "İlk buluşma atmosferi hangisi?",
    prompt_en: "Which first-date vibe wins?",
    option_a_tr: "Teras gün batımı + caz",
    option_a_en: "Rooftop sunset + jazz",
    option_b_tr: "Gece yarısı sokak lezzetleri",
    option_b_en: "Midnight street food tour",
  },
  {
    id: "spontaneous_vs_planned",
    emoji: "✈️",
    prompt_tr: "Hafta sonu kaçamağı tarzın?",
    prompt_en: "Your weekend getaway style?",
    option_a_tr: "Son dakika sürpriz rota",
    option_a_en: "Last-minute road trip",
    option_b_tr: "Özenle planlanmış butik otel",
    option_b_en: "Curated boutique stay",
  },
  {
    id: "coffee_vs_cocktail",
    emoji: "☕",
    prompt_tr: "Sohbet en çok nerede akar?",
    prompt_en: "Where does conversation flow best?",
    option_a_tr: "3. nesil filtre kahve & yürüyüş",
    option_a_en: "Specialty coffee & coastal walk",
    option_b_tr: "Loş kokteyl bar & plak",
    option_b_en: "Dim cocktail bar & vinyl",
  },
  {
    id: "deep_vs_funny",
    emoji: "✨",
    prompt_tr: "Birinde seni anında çeken şey?",
    prompt_en: "What hooks you instantly?",
    option_a_tr: "Gece 2'de derin felsefi sohbet",
    option_a_en: "Deep 2 AM conversations",
    option_b_tr: "Gözden yaş getiren espri anlayışı",
    option_b_en: "Effortless shared humor",
  },
  {
    id: "art_vs_adventure",
    emoji: "🎨",
    prompt_tr: "İkinci buluşma planı?",
    prompt_en: "Pick the second date:",
    option_a_tr: "Sergi + seramik atölyesi",
    option_a_en: "Gallery + pottery workshop",
    option_b_tr: "Gün doğumu doğa yürüyüşü",
    option_b_en: "Sunrise trail hike",
  },
  {
    id: "cooking_vs_dining",
    emoji: "🍝",
    prompt_tr: "Cuma akşamı ritüeli?",
    prompt_en: "Ideal Friday night ritual?",
    option_a_tr: "Evde birlikte makarna & müzik",
    option_a_en: "Cooking pasta together at home",
    option_b_tr: "Şehrin gizli restoranını keşfetmek",
    option_b_en: "Discovering a hidden gem bistro",
  },
  {
    id: "texting_vs_calls",
    emoji: "💬",
    prompt_tr: "Gün içi iletişim tarzın?",
    prompt_en: "Your daily communication style?",
    option_a_tr: "Hızlı mesajlar & sesli notlar",
    option_a_en: "Quick texts & voice notes",
    option_b_tr: "Akşam uzun tek bir telefon görüşmesi",
    option_b_en: "One long evening call",
  },
  {
    id: "bookstore_vs_concert",
    emoji: "🎸",
    prompt_tr: "Cumartesi gecesi tercihin?",
    prompt_en: "Saturday night energy?",
    option_a_tr: "Küçük sahnede canlı indie konser",
    option_a_en: "Intimate live indie gig",
    option_b_tr: "Sakin kitapçı + sıcak şarap/çay",
    option_b_en: "Cozy bookstore + warm tea",
  },
  {
    id: "sea_vs_mountain",
    emoji: "🌊",
    prompt_tr: "Ruhunu hangisi dinlendirir?",
    prompt_en: "What recharges your soul?",
    option_a_tr: "Deniz kenarında dalga sesi",
    option_a_en: "Ocean breeze & waves",
    option_b_tr: "Şömineli dağ evi",
    option_b_en: "Mountain cabin & fireplace",
  },
  {
    id: "movie_vs_boardgame",
    emoji: "🎬",
    prompt_tr: "Yağmurlu pazar günü?",
    prompt_en: "Rainy Sunday afternoon?",
    option_a_tr: "Kült film maratonu & battaniye",
    option_a_en: "Cult movie marathon",
    option_b_tr: "Tatlı rekabetli kutu oyunu",
    option_b_en: "Playfully competitive board game",
  },
  {
    id: "earlybird_vs_nightowl",
    emoji: "🌙",
    prompt_tr: "Enerjin ne zaman zirvede?",
    prompt_en: "When does your energy peak?",
    option_a_tr: "Sabah kahvesi & erken başlangıç",
    option_a_en: "Morning coffee & early sun",
    option_b_tr: "Gece kuşu & şehir ışıkları",
    option_b_en: "Night owl & city lights",
  },
  {
    id: "love_words_vs_time",
    emoji: "💫",
    prompt_tr: "Sana en çok ne iyi hissettirir?",
    prompt_en: "What makes you feel most valued?",
    option_a_tr: "Telefonsuz kaliteli baş başa zaman",
    option_a_en: "Undivided phone-free time",
    option_b_tr: "Küçük düşünceli sürprizler",
    option_b_en: "Thoughtful little surprises",
  },
];

function formatSparkGameRow(
  game: any,
  thread: { user_a: string; user_b: string },
  uid: string
) {
  const isUserA = thread.user_a === uid;
  const myAnswers = isUserA ? game.user_a_answers : game.user_b_answers;
  const otherAnswersRaw = isUserA ? game.user_b_answers : game.user_a_answers;
  const isRevealed = game.status === "revealed";
  return {
    id: game.id,
    thread_id: game.thread_id,
    question_ids: Array.isArray(game.question_ids) ? game.question_ids : [],
    status: game.status as "waiting" | "revealed",
    my_answers: myAnswers || null,
    other_answered: Boolean(otherAnswersRaw),
    other_answers: isRevealed ? otherAnswersRaw || null : null,
    sync_score: isRevealed ? (game.sync_score ?? null) : null,
    created_at: game.created_at,
    updated_at: game.updated_at,
  };
}

app.get("/api/chat/:threadId/spark-game", requireLogin, async (req, res) => {
  try {
    const uid = req.user!.id;
    const threadId = String(req.params.threadId || "");
    if (!isValidUuid(threadId)) return res.status(400).json({ error: "Geçersiz sohbet kimliği" });

    const thRes = await pool.query(
      `SELECT id, user_a, user_b FROM chat_threads WHERE id = $1 AND (user_a = $2 OR user_b = $2)`,
      [threadId, uid]
    );
    if (!thRes.rows[0]) return res.status(403).json({ error: "Erişim yok" });
    const thread = thRes.rows[0];
    const otherId = thread.user_a === uid ? thread.user_b : thread.user_a;
    if (await isBlockedOrBanned(uid, otherId)) {
      return res.status(403).json({ error: "Bu sohbete erişilemiyor." });
    }

    const gRes = await pool.query(
      `SELECT * FROM chat_spark_games WHERE thread_id = $1 ORDER BY created_at DESC LIMIT 1`,
      [threadId]
    );

    res.json({
      questions: SPARK_GAME_QUESTIONS,
      active_game: gRes.rows[0] ? formatSparkGameRow(gRes.rows[0], thread, uid) : null,
    });
  } catch (e) {
    console.error("[spark-game GET] hata:", e);
    res.status(500).json({ error: "Kıvılcım Düellosu yüklenemedi" });
  }
});

app.post("/api/chat/:threadId/spark-game", requireLogin, chatAndLikesLimiter, async (req, res) => {
  try {
    const uid = req.user!.id;
    const threadId = String(req.params.threadId || "");
    if (!isValidUuid(threadId)) return res.status(400).json({ error: "Geçersiz sohbet kimliği" });

    const thRes = await pool.query(
      `SELECT id, user_a, user_b, closed_at FROM chat_threads WHERE id = $1 AND (user_a = $2 OR user_b = $2)`,
      [threadId, uid]
    );
    if (!thRes.rows[0]) return res.status(403).json({ error: "Erişim yok" });
    const thread = thRes.rows[0];
    const otherId = thread.user_a === uid ? thread.user_b : thread.user_a;
    if (await isBlockedOrBanned(uid, otherId)) {
      return res.status(403).json({ error: "Bu sohbete erişilemiyor." });
    }
    if (thread.closed_at) {
      return res.status(403).json({ error: "Bu sohbet kapatılmıştır." });
    }

    const { action, game_id, answers } = req.body as {
      action?: "start" | "submit";
      game_id?: string;
      answers?: Record<string, string>;
    };

    if (action === "start") {
      const shuffled = [...SPARK_GAME_QUESTIONS].sort(() => Math.random() - 0.5);
      const pickedIds = shuffled.slice(0, 3).map((q) => q.id);

      const ins = await pool.query(
        `INSERT INTO chat_spark_games (thread_id, question_ids, status)
         VALUES ($1, $2::jsonb, 'waiting')
         RETURNING *`,
        [threadId, JSON.stringify(pickedIds)]
      );

      await pool
        .query(`INSERT INTO notifications (user_id, actor_id, action) VALUES ($1, $2, $3)`, [
          otherId,
          uid,
          "seninle Kıvılcım Düellosu başlattı! ⚡",
        ])
        .catch(() => undefined);

      return res.status(201).json({
        questions: SPARK_GAME_QUESTIONS,
        active_game: formatSparkGameRow(ins.rows[0], thread, uid),
      });
    }

    if (action === "submit") {
      if (!isValidUuid(game_id)) {
        return res.status(400).json({ error: "Geçersiz oyun kimliği." });
      }
      if (!answers || typeof answers !== "object" || Array.isArray(answers)) {
        return res.status(400).json({ error: "Geçersiz cevap formatı." });
      }

      const gRes = await pool.query(
        `SELECT * FROM chat_spark_games WHERE id = $1 AND thread_id = $2`,
        [game_id, threadId]
      );
      if (!gRes.rows[0]) return res.status(404).json({ error: "Oyun bulunamadı." });
      const game = gRes.rows[0];
      const qIds: string[] = Array.isArray(game.question_ids) ? game.question_ids : [];
      if (qIds.length === 0) return res.status(400).json({ error: "Oyun soruları geçersiz." });

      const cleanAnswers: Record<string, "a" | "b"> = {};
      for (const qid of qIds) {
        const val = answers[qid];
        if (val !== "a" && val !== "b") {
          return res.status(400).json({ error: "Tüm sorular için 'a' veya 'b' seçimi yapmalısın." });
        }
        cleanAnswers[qid] = val;
      }

      const isUserA = thread.user_a === uid;
      let nextUserA: Record<string, "a" | "b"> | null = isUserA
        ? cleanAnswers
        : (game.user_a_answers as Record<string, "a" | "b"> | null);
      let nextUserB: Record<string, "a" | "b"> | null = isUserA
        ? (game.user_b_answers as Record<string, "a" | "b"> | null)
        : cleanAnswers;

      // Dummy kullanıcıysa demo/test için deterministik cevap üret ve anında ortaya çıkar
      const otherMissing = isUserA ? !nextUserB : !nextUserA;
      if (otherMissing) {
        const otherMeta = await pool.query(
          `SELECT is_dummy, google_id FROM users WHERE id = $1 LIMIT 1`,
          [otherId]
        );
        const o = otherMeta.rows[0];
        const isDummy = Boolean(o?.is_dummy) || String(o?.google_id || "").startsWith("seed_user_");
        if (isDummy) {
          const dummyAns: Record<string, "a" | "b"> = {};
          for (const qid of qIds) {
            const digest = createHash("sha256").update(`${game.id}:${otherId}:${qid}`).digest();
            dummyAns[qid] = digest[0] % 2 === 0 ? "a" : "b";
          }
          if (isUserA) nextUserB = dummyAns;
          else nextUserA = dummyAns;
        }
      }

      let nextStatus: "waiting" | "revealed" = game.status === "revealed" ? "revealed" : "waiting";
      let syncScore: number | null = game.sync_score ?? null;
      const newlyRevealed = nextStatus !== "revealed" && Boolean(nextUserA && nextUserB);

      if (nextUserA && nextUserB) {
        let matches = 0;
        for (const qid of qIds) {
          if (nextUserA[qid] === nextUserB[qid]) matches++;
        }
        syncScore = Math.round((matches / qIds.length) * 100);
        nextStatus = "revealed";
      }

      const upd = await pool.query(
        `UPDATE chat_spark_games
         SET user_a_answers = $1::jsonb,
             user_b_answers = $2::jsonb,
             status = $3,
             sync_score = $4,
             updated_at = NOW()
         WHERE id = $5
         RETURNING *`,
        [
          nextUserA ? JSON.stringify(nextUserA) : null,
          nextUserB ? JSON.stringify(nextUserB) : null,
          nextStatus,
          syncScore,
          game.id,
        ]
      );

      if (newlyRevealed && syncScore != null) {
        await pool
          .query(`INSERT INTO notifications (user_id, actor_id, action) VALUES ($1, $2, $3)`, [
            otherId,
            uid,
            `Kıvılcım Düellosu sonuçlandı: %${syncScore} uyum! ⚡`,
          ])
          .catch(() => undefined);
      }

      return res.json({
        questions: SPARK_GAME_QUESTIONS,
        active_game: formatSparkGameRow(upd.rows[0], thread, uid),
      });
    }

    return res.status(400).json({ error: "Geçersiz işlem türü (start veya submit olmalı)." });
  } catch (e) {
    console.error("[spark-game POST] hata:", e);
    res.status(500).json({ error: "Kıvılcım Düellosu işlemi başarısız" });
  }
});

// ============================================================================
// ÖZGÜN ÖZELLİK 2: ETKİLEŞİMLİ BULUŞMA PLANI (Interactive Date Blueprint)
// ============================================================================

app.get("/api/chat/:threadId/date-proposals", requireLogin, async (req, res) => {
  try {
    const uid = req.user!.id;
    const threadId = String(req.params.threadId || "");
    if (!isValidUuid(threadId)) return res.status(400).json({ error: "Geçersiz sohbet kimliği" });

    const thRes = await pool.query(
      `SELECT id, user_a, user_b FROM chat_threads WHERE id = $1 AND (user_a = $2 OR user_b = $2)`,
      [threadId, uid]
    );
    if (!thRes.rows[0]) return res.status(403).json({ error: "Erişim yok" });
    const otherId = thRes.rows[0].user_a === uid ? thRes.rows[0].user_b : thRes.rows[0].user_a;
    if (await isBlockedOrBanned(uid, otherId)) {
      return res.status(403).json({ error: "Bu sohbete erişilemiyor." });
    }

    const r = await pool.query(
      `SELECT id, thread_id, proposer_id, activity, activity_emoji, time_slot, spot_name, note, status, created_at, updated_at
       FROM date_proposals
       WHERE thread_id = $1
       ORDER BY created_at DESC
       LIMIT 10`,
      [threadId]
    );
    res.json(r.rows);
  } catch (e) {
    console.error("[date-proposals GET] hata:", e);
    res.status(500).json({ error: "Buluşma planları yüklenemedi" });
  }
});

app.post("/api/chat/:threadId/date-proposals", requireLogin, chatAndLikesLimiter, async (req, res) => {
  try {
    const uid = req.user!.id;
    const threadId = String(req.params.threadId || "");
    if (!isValidUuid(threadId)) return res.status(400).json({ error: "Geçersiz sohbet kimliği" });

    const thRes = await pool.query(
      `SELECT id, user_a, user_b, closed_at FROM chat_threads WHERE id = $1 AND (user_a = $2 OR user_b = $2)`,
      [threadId, uid]
    );
    if (!thRes.rows[0]) return res.status(403).json({ error: "Erişim yok" });
    const otherId = thRes.rows[0].user_a === uid ? thRes.rows[0].user_b : thRes.rows[0].user_a;
    if (await isBlockedOrBanned(uid, otherId)) {
      return res.status(403).json({ error: "Bu sohbete erişilemiyor." });
    }
    if (thRes.rows[0].closed_at) {
      return res.status(403).json({ error: "Bu sohbet kapatılmıştır." });
    }

    const { activity, activity_emoji, time_slot, spot_name, note } = req.body as {
      activity?: string;
      activity_emoji?: string;
      time_slot?: string;
      spot_name?: string | null;
      note?: string | null;
    };

    const cleanActivity = typeof activity === "string" ? activity.trim() : "";
    const cleanTimeSlot = typeof time_slot === "string" ? time_slot.trim() : "";
    if (!cleanActivity || cleanActivity.length > 60) {
      return res.status(400).json({ error: "Aktivite 1 ile 60 karakter arasında olmalıdır." });
    }
    if (!cleanTimeSlot || cleanTimeSlot.length > 60) {
      return res.status(400).json({ error: "Zaman dilimi 1 ile 60 karakter arasında olmalıdır." });
    }
    const cleanEmoji =
      typeof activity_emoji === "string" && activity_emoji.trim()
        ? activity_emoji.trim().slice(0, 12)
        : "☕";
    const cleanSpot =
      typeof spot_name === "string" && spot_name.trim() ? spot_name.trim().slice(0, 80) : null;
    const cleanNote = typeof note === "string" && note.trim() ? note.trim().slice(0, 140) : null;

    const ins = await pool.query(
      `INSERT INTO date_proposals (thread_id, proposer_id, activity, activity_emoji, time_slot, spot_name, note, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'pending')
       RETURNING *`,
      [threadId, uid, cleanActivity, cleanEmoji, cleanTimeSlot, cleanSpot, cleanNote]
    );

    const summaryMsg = `${cleanEmoji} Buluşma Planı: ${cleanActivity} • ${cleanTimeSlot}${
      cleanSpot ? ` @ ${cleanSpot}` : ""
    }${cleanNote ? ` — "${cleanNote}"` : ""}`;
    const msgIns = await pool.query(
      `INSERT INTO messages (thread_id, sender_id, body, delivered_at) VALUES ($1, $2, $3, NOW()) RETURNING *`,
      [threadId, uid, summaryMsg]
    );

    await pool
      .query(`INSERT INTO notifications (user_id, actor_id, action) VALUES ($1, $2, $3)`, [
        otherId,
        uid,
        "sana bir buluşma planı önerdi 📅",
      ])
      .catch(() => undefined);

    const ablyKey = process.env.ably_token;
    if (isValidAblyKey(ablyKey) && msgIns.rows[0]) {
      try {
        const rest = new AblyRest({ key: ablyKey });
        await rest.channels.get(`chat:${threadId}`).publish("message", {
          ...msgIns.rows[0],
          read_at: null,
          status: "delivered",
        });
      } catch {
        /* ignore */
      }
    }

    res.status(201).json(ins.rows[0]);
  } catch (e) {
    console.error("[date-proposals POST] hata:", e);
    res.status(500).json({ error: "Buluşma planı oluşturulamadı" });
  }
});

app.patch("/api/date-proposals/:proposalId", requireLogin, chatAndLikesLimiter, async (req, res) => {
  try {
    const uid = req.user!.id;
    const proposalId = String(req.params.proposalId || "");
    if (!isValidUuid(proposalId)) return res.status(400).json({ error: "Geçersiz plan kimliği" });

    const { status } = req.body as { status?: string };
    if (status !== "accepted" && status !== "declined" && status !== "reschedule") {
      return res.status(400).json({ error: "Geçersiz durum (accepted, declined veya reschedule olmalı)." });
    }

    const existing = await pool.query(
      `SELECT dp.*, ct.user_a, ct.user_b, ct.closed_at
       FROM date_proposals dp
       JOIN chat_threads ct ON ct.id = dp.thread_id
       WHERE dp.id = $1`,
      [proposalId]
    );
    if (!existing.rows[0]) return res.status(404).json({ error: "Buluşma planı bulunamadı." });

    const dp = existing.rows[0];
    if (dp.user_a !== uid && dp.user_b !== uid) {
      return res.status(403).json({ error: "Erişim yok" });
    }
    const otherId = dp.user_a === uid ? dp.user_b : dp.user_a;
    if (await isBlockedOrBanned(uid, otherId)) {
      return res.status(403).json({ error: "Bu sohbete erişilemiyor." });
    }
    if (dp.closed_at) {
      return res.status(403).json({ error: "Bu sohbet kapatılmıştır." });
    }

    const isProposer = dp.proposer_id === uid;
    if (isProposer && status !== "declined") {
      return res.status(403).json({ error: "Kendi planını yalnızca iptal edebilirsin." });
    }

    const upd = await pool.query(
      `UPDATE date_proposals SET status = $1, updated_at = NOW() WHERE id = $2 RETURNING *`,
      [status, proposalId]
    );

    const statusMsg =
      status === "accepted"
        ? `✅ Buluşma planı kabul edildi: ${dp.activity_emoji} ${dp.activity} (${dp.time_slot})`
        : status === "reschedule"
          ? `🔄 Başka bir saat önerelim: ${dp.activity_emoji} ${dp.activity}`
          : isProposer
            ? `❌ Buluşma planı iptal edildi: ${dp.activity}`
            : `🤍 Bu buluşma planı şimdilik uygun değil: ${dp.activity}`;
    const notifText =
      status === "accepted"
        ? "buluşma planını kabul etti! 🎉📅"
        : status === "reschedule"
          ? "buluşma planı için farklı bir zaman önerdi 🔄"
          : isProposer
            ? "buluşma planını iptal etti"
            : "buluşma planına yanıt verdi";

    const msgIns = await pool.query(
      `INSERT INTO messages (thread_id, sender_id, body, delivered_at) VALUES ($1, $2, $3, NOW()) RETURNING *`,
      [dp.thread_id, uid, statusMsg]
    );
    await pool
      .query(`INSERT INTO notifications (user_id, actor_id, action) VALUES ($1, $2, $3)`, [
        otherId,
        uid,
        notifText,
      ])
      .catch(() => undefined);

    const ablyKey = process.env.ably_token;
    if (isValidAblyKey(ablyKey) && msgIns.rows[0]) {
      try {
        const rest = new AblyRest({ key: ablyKey });
        await rest.channels.get(`chat:${dp.thread_id}`).publish("message", {
          ...msgIns.rows[0],
          read_at: null,
          status: "delivered",
        });
      } catch {
        /* ignore */
      }
    }

    res.json(upd.rows[0]);
  } catch (e) {
    console.error("[date-proposals PATCH] hata:", e);
    res.status(500).json({ error: "Buluşma planı güncellenemedi" });
  }
});

app.get("/api/ably/token", requireLogin, async (req, res) => {
  try {
    const key = process.env.ably_token;
    if (!isValidAblyKey(key)) return res.status(503).json({ error: "Ably yapılandırması eksik veya geçersiz" });

    // Least-privilege Ably capability: subscribe ONLY on user's own non-blocked threads + vibe:*
    const uid = req.user!.id;
    const threadsRes = await pool.query(
      `SELECT t.id
       FROM chat_threads t
       JOIN users u ON u.id = CASE WHEN t.user_a = $1 THEN t.user_b ELSE t.user_a END
       WHERE (t.user_a = $1 OR t.user_b = $1)
         AND u.is_banned = FALSE
         AND u.id NOT IN (SELECT blocked_id FROM blocks WHERE blocker_id = $1)
         AND u.id NOT IN (SELECT blocker_id FROM blocks WHERE blocked_id = $1)
       LIMIT 200`,
      [uid]
    );

    const capability: Record<string, string[]> = {
      "vibe:*": ["subscribe"],
    };
    for (const row of threadsRes.rows) {
      capability[`chat:${row.id}`] = ["subscribe"];
    }

    const rest = new AblyRest({ key });
    const auth = rest.auth as unknown as {
      createTokenRequest: (
        params: { clientId: string; capability: string; ttl: number },
        cb: (err: Error | null, result?: Record<string, unknown>) => void
      ) => void;
    };
    const tokenRequest = await new Promise<Record<string, unknown>>((resolve, reject) => {
      auth.createTokenRequest(
        {
          clientId: uid,
          capability: JSON.stringify(capability),
          ttl: 30 * 60 * 1000,
        },
        (err, result) => {
          if (err || !result) reject(err || new Error("token"));
          else resolve(result);
        }
      );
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
              CASE WHEN p.lat IS NOT NULL THEN p.lat WHEN u.show_on_map = TRUE THEN u.lat ELSE NULL END AS lat,
              CASE WHEN p.lng IS NOT NULL THEN p.lng WHEN u.show_on_map = TRUE THEN u.lng ELSE NULL END AS lng,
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

app.post("/api/vibe/posts", requireLogin, interactionLimiter, async (req, res) => {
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

    const cleanLoc = (
      typeof location_tag === "string" && location_tag.trim()
        ? location_tag.trim()
        : req.user.city || "İstanbul"
    ).slice(0, 120);

    const rawLat = lat != null ? Number(lat) : null;
    const rawLng = lng != null ? Number(lng) : null;
    if (rawLat != null && (!Number.isFinite(rawLat) || rawLat < -90 || rawLat > 90)) {
      return res.status(400).json({ error: "Geçersiz konum enlemi." });
    }
    if (rawLng != null && (!Number.isFinite(rawLng) || rawLng < -180 || rawLng > 180)) {
      return res.status(400).json({ error: "Geçersiz konum boylamı." });
    }
    const parsedLat = rawLat ?? (req.user.show_on_map ? req.user.lat : null) ?? 41.0082;
    const parsedLng = rawLng ?? (req.user.show_on_map ? req.user.lng : null) ?? 28.9784;
    const cleanCategory = (
      typeof category === "string" && category.trim() ? category.trim() : "general"
    ).slice(0, 40);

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
    });
  }
});

app.delete("/api/vibe/posts/:postId", requireLogin, async (req, res) => {
  try {
    const postId = String(req.params.postId || "");
    if (!isValidUuid(postId)) return res.status(400).json({ error: "Geçersiz vibe kimliği" });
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
    const uid = req.user!.id;
    const postId = String(req.params.postId || "");
    if (!isValidUuid(postId)) return res.status(400).json({ error: "Geçersiz vibe kimliği" });
    const r = await pool.query(
      `SELECT p.*,
              CASE WHEN p.lat IS NOT NULL THEN p.lat WHEN u.show_on_map = TRUE THEN u.lat ELSE NULL END AS lat,
              CASE WHEN p.lng IS NOT NULL THEN p.lng WHEN u.show_on_map = TRUE THEN u.lng ELSE NULL END AS lng,
              u.name AS author_name,
              COALESCE((SELECT url FROM user_photos WHERE user_id = u.id ORDER BY order_index ASC LIMIT 1), u.avatar_url) AS author_avatar,
              u.city AS author_city,
              u.tags AS author_tags,
              u.is_verified AS author_verified,
              (SELECT COUNT(*)::int FROM vibe_messages vm WHERE vm.vibe_id = p.id) AS message_count
       FROM vibe_posts p
       JOIN users u ON u.id = p.user_id
       WHERE p.id = $1
         AND p.is_active = TRUE
         AND (p.expires_at IS NULL OR p.expires_at > NOW())
         AND u.is_banned = FALSE
         AND u.id NOT IN (SELECT blocked_id FROM blocks WHERE blocker_id = $2)
         AND u.id NOT IN (SELECT blocker_id FROM blocks WHERE blocked_id = $2)`,
      [postId, uid]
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
    const uid = req.user!.id;
    const postId = String(req.params.postId || "");
    if (!isValidUuid(postId)) return res.status(400).json({ error: "Geçersiz vibe kimliği" });
    const exists = await pool.query(
      `SELECT p.id, p.user_id
       FROM vibe_posts p
       JOIN users u ON u.id = p.user_id
       WHERE p.id = $1
         AND p.is_active = TRUE
         AND (p.expires_at IS NULL OR p.expires_at > NOW())
         AND u.is_banned = FALSE
         AND u.id NOT IN (SELECT blocked_id FROM blocks WHERE blocker_id = $2)
         AND u.id NOT IN (SELECT blocker_id FROM blocks WHERE blocked_id = $2)`,
      [postId, uid]
    );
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
         AND u.id NOT IN (SELECT blocked_id FROM blocks WHERE blocker_id = $2)
         AND u.id NOT IN (SELECT blocker_id FROM blocks WHERE blocked_id = $2)
       ORDER BY vm.created_at ASC
       LIMIT 200`,
      [postId, uid]
    );
    res.json(r.rows);
  } catch (e) {
    console.error("[vibe/messages GET] hata:", e);
    res.status(500).json({ error: "Vibe sohbet mesajları alınamadı" });
  }
});

app.post("/api/vibe/posts/:postId/messages", requireLogin, chatAndLikesLimiter, async (req, res) => {
  try {
    const uid = req.user!.id;
    const postId = String(req.params.postId || "");
    if (!isValidUuid(postId)) return res.status(400).json({ error: "Geçersiz vibe kimliği" });
    const { body } = req.body as { body?: string };
    const cleanBody = typeof body === "string" ? body.trim() : "";
    if (!cleanBody) return res.status(400).json({ error: "Mesaj boş olamaz" });
    if (cleanBody.length > 500) return res.status(400).json({ error: "Mesaj en fazla 500 karakter olabilir" });

    const postRes = await pool.query(
      `SELECT p.id, p.user_id, p.title
       FROM vibe_posts p
       JOIN users u ON u.id = p.user_id
       WHERE p.id = $1
         AND p.is_active = TRUE
         AND (p.expires_at IS NULL OR p.expires_at > NOW())
         AND u.is_banned = FALSE
         AND u.id NOT IN (SELECT blocked_id FROM blocks WHERE blocker_id = $2)
         AND u.id NOT IN (SELECT blocker_id FROM blocks WHERE blocked_id = $2)`,
      [postId, uid]
    );
    if (!postRes.rows.length) return res.status(404).json({ error: "Vibe bulunamadı veya süresi dolmuş" });
    const post = postRes.rows[0];

    const ins = await pool.query(
      `INSERT INTO vibe_messages (vibe_id, sender_id, body) VALUES ($1, $2, $3) RETURNING *`,
      [postId, uid, cleanBody]
    );

    const photoRes = await pool.query(
      `SELECT url FROM user_photos WHERE user_id = $1 ORDER BY order_index ASC LIMIT 1`,
      [uid]
    );

    const enriched = {
      ...ins.rows[0],
      sender_name: req.user!.name || "Kullanıcı",
      sender_avatar: photoRes.rows[0]?.url || req.user!.avatar_url || null,
      sender_verified: Boolean(req.user!.is_verified),
    };

    // Vibe sahibine bildirim gönder (kendi mesajı değilse)
    if (post.user_id && post.user_id !== uid) {
      pool
        .query(
          `INSERT INTO notifications (user_id, actor_id, action) VALUES ($1, $2, $3)`,
          [post.user_id, uid, `vibe sohbetine yazdı: "${cleanBody.slice(0, 40)}"`]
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
  try {
    if (!req.user) return res.status(401).end();
    const uid = req.user.id;
    const r = await pool.query(
      `SELECT n.*, u.name AS actor_name, u.avatar_url AS actor_avatar
       FROM notifications n
       LEFT JOIN users u ON u.id = n.actor_id
       WHERE n.user_id = $1
         AND (
           n.actor_id IS NULL
           OR (
             COALESCE(u.is_banned, FALSE) = FALSE
             AND n.actor_id NOT IN (SELECT blocked_id FROM blocks WHERE blocker_id = $1)
             AND n.actor_id NOT IN (SELECT blocker_id FROM blocks WHERE blocked_id = $1)
           )
         )
       ORDER BY n.created_at DESC
       LIMIT 80`,
      [uid]
    );
    res.json(r.rows);
  } catch (e) {
    console.error("[notifications GET] hata:", e);
    res.status(500).json({ error: "Bildirimler alınamadı" });
  }
});

app.patch("/api/notifications/read", requireLogin, async (req, res) => {
  try {
    if (!req.user) return res.status(401).end();
    await pool.query(`UPDATE notifications SET read = true WHERE user_id = $1`, [req.user.id]);
    res.json({ ok: true });
  } catch (e) {
    console.error("[notifications/read PATCH] hata:", e);
    res.status(500).json({ error: "Bildirimler güncellenemedi" });
  }
});

app.get("/api/notifications/unread-count", requireLogin, async (req, res) => {
  try {
    if (!req.user) return res.status(401).end();
    const uid = req.user.id;
    const c = await pool.query(
      `SELECT COUNT(*)::int AS n
       FROM notifications n
       LEFT JOIN users u ON u.id = n.actor_id
       WHERE n.user_id = $1
         AND n.read = false
         AND (
           n.actor_id IS NULL
           OR (
             COALESCE(u.is_banned, FALSE) = FALSE
             AND n.actor_id NOT IN (SELECT blocked_id FROM blocks WHERE blocker_id = $1)
             AND n.actor_id NOT IN (SELECT blocker_id FROM blocks WHERE blocked_id = $1)
           )
         )`,
      [uid]
    );
    res.json({ count: c.rows[0]?.n || 0 });
  } catch (e) {
    console.error("[notifications/unread-count] hata:", e);
    res.json({ count: 0 });
  }
});

app.post("/api/wave", requireLogin, interactionLimiter, async (req, res) => {
  try {
    if (!req.user) return res.status(401).end();
    const { target_user_id } = req.body as { target_user_id?: string };
    if (!isValidUuid(target_user_id)) {
      return res.status(400).json({ error: "Geçerli target_user_id gerekli" });
    }
    if (target_user_id === req.user.id) {
      return res.status(400).json({ error: "Kendine el sallayamazsın" });
    }

    const access = await getTargetAccessStatus(req.user.id, target_user_id, {
      disallowAdminTarget: req.user.role !== "admin",
    });
    if (!access.exists) return res.status(404).json({ error: "Kullanıcı bulunamadı" });
    if (access.blocked) return res.status(403).json({ error: "Bu kullanıcıya el sallanamıyor." });

    await pool.query(
      `INSERT INTO notifications (user_id, actor_id, action) VALUES ($1, $2, $3)`,
      [target_user_id, req.user.id, "sana el salladı! 👋"]
    );

    res.json({ ok: true, message: "El sallandı! 👋" });
  } catch (e) {
    console.error("[wave POST] hata:", e);
    res.status(500).json({ error: "İşlem başarısız" });
  }
});

app.get("/api/users/:userId", requireLogin, async (req, res) => {
  try {
    const currentUserId = req.user!.id;
    const targetUserId = String(req.params.userId || "");
    if (!isValidUuid(targetUserId)) {
      return res.status(400).json({ error: "Geçersiz kullanıcı kimliği" });
    }

    if (targetUserId !== currentUserId) {
      const access = await getTargetAccessStatus(currentUserId, targetUserId);
      if (!access.exists) return res.status(404).json({ error: "Bulunamadı" });
      if (access.blocked) return res.status(403).json({ error: "Bu profile erişilemiyor." });
    }

    const r = await pool.query(
      `SELECT u.*,
              p.preferred_gender, p.languages, p.looking_for, p.live_vibe, p.personality_type,
              p.alcohol_habit, p.smoking_habit, p.education_level, p.family_plans,
              p.communication_style, p.pets, p.zodiac_sign, p.lifestyle_tags,
              p.favorite_activities, p.sports,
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
    const safeSpots = Array.isArray(row.crossing_spots)
      ? row.crossing_spots.map((s: any) => ({
          place: s?.place ?? null,
          lat: s?.lat != null && Number.isFinite(Number(s.lat)) ? coarsenCoordinate(Number(s.lat), 3) : null,
          lng: s?.lng != null && Number.isFinite(Number(s.lng)) ? coarsenCoordinate(Number(s.lng), 3) : null,
          at: s?.at ?? null,
        }))
      : [];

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
      free_now_until: row.free_now_until || null,
      free_now_activity: row.free_now_activity || null,
      last_active_at: row.last_active_at || null,
      active_responder: (row.sent_msg_count || 0) >= 2,
      crossing: row.crossing_count
        ? {
            count: row.crossing_count,
            crossing_count: row.crossing_count,
            last_location_name: row.crossing_location || null,
            last_crossed_at: row.crossing_at || null,
            spots: safeSpots,
          }
        : null,
    });
  } catch (e) {
    console.error("[users/:userId GET] hata:", e);
    res.status(500).json({ error: "Profil alınamadı" });
  }
});

// ============================================================================
// DAMBULL ÖZEL ÖZELLİKLER:
// 1) KESİŞEN YOLLAR (Path Crossings)
// 2) GÜNLÜK KAZI KAZAN (Daily Scratch & Direct Chat)
// 3) KÖR VİBE (Blind Q&A — Önce Kişilik, Fotoğraf Sonra)
// 4) ŞU AN MÜSAİTİM (2 Saatlik Spontane Buluşma)
// ============================================================================

const CROSSING_RADIUS_METERS = 250; // Gerçek fiziksel yakınlık eşiği (250 metre)
const CROSSING_TIME_WINDOW_MINUTES = 60; // Aynı noktadan ±60 dk içinde geçme penceresi
const CROSSING_COOLDOWN_MS = 2 * 60 * 60 * 1000; // Aynı çift için 2 saat soğuma süresi
const LOCATION_HISTORY_RETENTION_DAYS = 7;
const MAX_PING_BACKDATE_MS = 30 * 60 * 1000; // Konum pingleri en fazla 30 dk geriye dönük olabilir
const MAX_VELOCITY_MPS = 300; // ~1080 km/s üstü ani ışınlanma sıçramalarını reddet

function parseSafeRecordedAt(raw?: string | number | null): Date {
  const now = Date.now();
  if (raw == null) return new Date(now);
  const parsed = typeof raw === "number" ? new Date(raw) : new Date(raw);
  const ts = parsed.getTime();
  if (!Number.isFinite(ts)) return new Date(now);
  // Gelecekte 5 dk'dan ileri veya 30 dk'dan eski timestamp'leri şimdiki zamana çek
  const minTs = now - MAX_PING_BACKDATE_MS;
  const maxTs = now + 5 * 60 * 1000;
  if (ts < minTs || ts > maxTs) return new Date(now);
  return parsed;
}

function haversineMetersServer(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

async function detectAndRecordCrossings(
  userId: string,
  lat: number,
  lng: number,
  locationName: string,
  opts?: { accuracy?: number | null; recordedAt?: Date }
): Promise<number> {
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180
  ) {
    return 0;
  }

  const recordedAt = opts?.recordedAt || new Date();
  const accuracy =
    opts?.accuracy != null && Number.isFinite(Number(opts.accuracy)) ? Number(opts.accuracy) : null;
  const locClean = typeof locationName === "string" && locationName.trim() ? locationName.trim() : null;

  // 1) Kullanıcının gerçek konum izini user_location_history tablosuna kaydet (spam önlemeli)
  const lastRow = await pool.query(
    `SELECT lat, lng, recorded_at
     FROM user_location_history
     WHERE user_id = $1
     ORDER BY recorded_at DESC
     LIMIT 1`,
    [userId]
  );
  let shouldInsertBreadcrumb = true;
  if (lastRow.rows[0]) {
    const prevLat = Number(lastRow.rows[0].lat);
    const prevLng = Number(lastRow.rows[0].lng);
    const prevTs = new Date(lastRow.rows[0].recorded_at).getTime();
    const movedM = haversineMetersServer(prevLat, prevLng, lat, lng);
    const diffMs = Math.abs(recordedAt.getTime() - prevTs);
    // Hız / ışınlanma doğrulaması: 30 dk içinde imkansız hızdaki grid taramasını reddet
    if (diffMs < MAX_PING_BACKDATE_MS && movedM > 5000) {
      const elapsedSec = Math.max(1, diffMs / 1000);
      if (movedM / elapsedSec > MAX_VELOCITY_MPS) {
        return 0;
      }
    }
    if (movedM < 25 && diffMs < 120_000) {
      shouldInsertBreadcrumb = false;
    }
  }

  if (shouldInsertBreadcrumb) {
    await pool.query(
      `INSERT INTO user_location_history (user_id, lat, lng, accuracy, location_name, recorded_at)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [userId, lat, lng, accuracy, locClean, recordedAt.toISOString()]
    );
  }

  // Eski konum izlerini (7 günden eski) periyodik olarak temizle (gizlilik + performans)
  if (Math.random() < 0.05) {
    void pool
      .query(
        `DELETE FROM user_location_history WHERE recorded_at < NOW() - ($1::int * INTERVAL '1 day')`,
        [LOCATION_HISTORY_RETENTION_DAYS]
      )
      .catch(() => undefined);
  }

  // 2) Gerçek Bounding Box + Haversine Mesafe (<= 250m) + Zaman Penceresi (±60 dk) kesişim sorgusu
  const radiusKm = CROSSING_RADIUS_METERS / 1000;
  const latDelta = radiusKm / 111.32;
  const cosLat = Math.max(0.2, Math.cos((lat * Math.PI) / 180));
  const lngDelta = radiusKm / (111.32 * cosLat);

  const intersections = await pool.query(
    `SELECT DISTINCT ON (h.user_id)
            h.user_id AS id,
            u.city,
            h.lat,
            h.lng,
            h.location_name,
            h.recorded_at,
            (6371000.0 * ACOS(LEAST(1.0, GREATEST(-1.0,
              COS(RADIANS($2)) * COS(RADIANS(h.lat)) * COS(RADIANS(h.lng) - RADIANS($3))
              + SIN(RADIANS($2)) * SIN(RADIANS(h.lat))
            )))) AS dist_m
     FROM user_location_history h
     JOIN users u ON u.id = h.user_id
     WHERE h.user_id != $1
       AND u.show_on_map = TRUE
       AND u.is_banned = FALSE
       AND u.role != 'admin'
       AND h.lat BETWEEN $4 AND $5
       AND h.lng BETWEEN $6 AND $7
       AND h.recorded_at BETWEEN ($8::timestamptz - ($9::int * INTERVAL '1 minute'))
                             AND ($8::timestamptz + ($9::int * INTERVAL '1 minute'))
       AND u.id NOT IN (SELECT blocked_id FROM blocks WHERE blocker_id = $1)
       AND u.id NOT IN (SELECT blocker_id FROM blocks WHERE blocked_id = $1)
       AND (6371000.0 * ACOS(LEAST(1.0, GREATEST(-1.0,
             COS(RADIANS($2)) * COS(RADIANS(h.lat)) * COS(RADIANS(h.lng) - RADIANS($3))
             + SIN(RADIANS($2)) * SIN(RADIANS(h.lat))
           )))) <= $10
     ORDER BY h.user_id, dist_m ASC, ABS(EXTRACT(EPOCH FROM (h.recorded_at - $8::timestamptz))) ASC
     LIMIT 25`,
    [
      userId,
      lat,
      lng,
      lat - latDelta,
      lat + latDelta,
      lng - lngDelta,
      lng + lngDelta,
      recordedAt.toISOString(),
      CROSSING_TIME_WINDOW_MINUTES,
      CROSSING_RADIUS_METERS,
    ]
  );

  let recorded = 0;
  for (const target of intersections.rows) {
    const [uA, uB] = sortPair(userId, target.id);
    const targetLoc =
      typeof target.location_name === "string" && target.location_name.trim()
        ? target.location_name.trim()
        : typeof target.city === "string"
          ? target.city.trim()
          : "";
    const placeLabel =
      (locClean && locClean.includes(",") ? locClean : null) ||
      (targetLoc && targetLoc.includes(",") ? targetLoc : null) ||
      locClean ||
      targetLoc ||
      "Yakın Bölge";

    const spotLat = coarsenCoordinate((lat + Number(target.lat)) / 2, 3);
    const spotLng = coarsenCoordinate((lng + Number(target.lng)) / 2, 3);
    const spotObj = {
      place: placeLabel,
      lat: spotLat,
      lng: spotLng,
      at: recordedAt.toISOString(),
    };

    const existing = await pool.query(
      `SELECT id, last_crossed_at, spots FROM path_crossings WHERE user_a = $1 AND user_b = $2`,
      [uA, uB]
    );

    if (existing.rows[0]) {
      const lastTs = new Date(existing.rows[0].last_crossed_at).getTime();
      if (Math.abs(recordedAt.getTime() - lastTs) < CROSSING_COOLDOWN_MS) continue;
      const prevSpots = Array.isArray(existing.rows[0].spots) ? existing.rows[0].spots : [];
      const nextSpots = [spotObj, ...prevSpots].slice(0, 12);
      await pool.query(
        `UPDATE path_crossings
         SET crossing_count = crossing_count + 1,
             last_location_name = $1,
             last_lat = $2,
             last_lng = $3,
             spots = $4::jsonb,
             last_crossed_at = $5
         WHERE id = $6`,
        [placeLabel, spotLat, spotLng, JSON.stringify(nextSpots), recordedAt.toISOString(), existing.rows[0].id]
      );
      recorded++;
    } else {
      await pool.query(
        `INSERT INTO path_crossings (user_a, user_b, crossing_count, last_location_name, last_lat, last_lng, spots, last_crossed_at)
         VALUES ($1, $2, 1, $3, $4, $5, $6::jsonb, $7)
         ON CONFLICT (user_a, user_b) DO NOTHING`,
        [uA, uB, placeLabel, spotLat, spotLng, JSON.stringify([spotObj]), recordedAt.toISOString()]
      );
      recorded++;
    }
  }
  return recorded;
}

app.post("/api/location/ping", requireLogin, locationPingLimiter, async (req, res) => {
  try {
    const uid = req.user!.id;
    type PingPointInput = {
      lat?: number;
      lng?: number;
      location_name?: string;
      timestamp?: string | number;
      accuracy?: number;
    };
    const body = req.body as PingPointInput & { points?: PingPointInput[] };

    const rawPoints: PingPointInput[] =
      Array.isArray(body.points) && body.points.length > 0
        ? body.points.slice(0, 10)
        : body.lat != null && body.lng != null
          ? [body]
          : [];

    const validPoints = rawPoints
      .map((p) => ({
        lat: Number(p.lat),
        lng: Number(p.lng),
        accuracy: p.accuracy != null && Number.isFinite(Number(p.accuracy)) ? Number(p.accuracy) : null,
        locationName:
          typeof p.location_name === "string" && p.location_name.trim()
            ? p.location_name.trim().slice(0, 100)
            : typeof body.location_name === "string" && body.location_name.trim()
              ? body.location_name.trim().slice(0, 100)
              : null,
        recordedAt: parseSafeRecordedAt(p.timestamp),
      }))
      .filter(
        (p) =>
          Number.isFinite(p.lat) &&
          Number.isFinite(p.lng) &&
          p.lat >= -90 &&
          p.lat <= 90 &&
          p.lng >= -180 &&
          p.lng <= 180
      )
      .sort((a, b) => a.recordedAt.getTime() - b.recordedAt.getTime());

    if (validPoints.length === 0) {
      return res.status(400).json({ error: "Geçerli konum koordinatları gerekli." });
    }

    const latest = validPoints[validPoints.length - 1];
    await pool.query(
      `UPDATE users SET lat = $1, lng = $2, city = COALESCE($3, city), last_active_at = NOW(), updated_at = NOW() WHERE id = $4`,
      [latest.lat, latest.lng, latest.locationName, uid]
    );

    let totalNewCrossings = 0;
    for (const pt of validPoints) {
      totalNewCrossings += await detectAndRecordCrossings(
        uid,
        pt.lat,
        pt.lng,
        pt.locationName || req.user!.city || "",
        { accuracy: pt.accuracy, recordedAt: pt.recordedAt }
      );
    }

    res.json({ ok: true, recordedPoints: validPoints.length, newCrossings: totalNewCrossings });
  } catch (e) {
    console.error("[location/ping] hata:", e);
    res.status(500).json({ error: "Konum güncellenemedi" });
  }
});

app.get("/api/crossings", requireLogin, async (req, res) => {
  try {
    const uid = req.user!.id;

    const r = await pool.query(
      `SELECT pc.id, pc.crossing_count, pc.last_location_name, pc.last_lat, pc.last_lng,
              pc.spots, pc.last_crossed_at,
              u.id AS other_id, u.name, u.city, u.birth_date, u.is_verified, u.avatar_url,
              p.live_vibe,
              ph.url AS first_photo,
              ct.id AS thread_id,
              (EXISTS (SELECT 1 FROM likes l1 WHERE l1.from_user = $1 AND l1.to_user = u.id AND l1.type = 'like')
               AND EXISTS (SELECT 1 FROM likes l2 WHERE l2.from_user = u.id AND l2.to_user = $1 AND l2.type = 'like')) AS is_matched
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
        last_lat: row.last_lat != null ? coarsenCoordinate(Number(row.last_lat), 3) : null,
        last_lng: row.last_lng != null ? coarsenCoordinate(Number(row.last_lng), 3) : null,
        spots: Array.isArray(row.spots)
          ? row.spots.map((s: any) => ({
              place: s?.place ?? null,
              lat: s?.lat != null && Number.isFinite(Number(s.lat)) ? coarsenCoordinate(Number(s.lat), 3) : null,
              lng: s?.lng != null && Number.isFinite(Number(s.lng)) ? coarsenCoordinate(Number(s.lng), 3) : null,
              at: s?.at ?? null,
            }))
          : [],
        last_crossed_at: row.last_crossed_at,
        thread_id: row.thread_id ? String(row.thread_id) : null,
        is_matched: Boolean(row.is_matched),
        user: {
          id: row.other_id,
          name: row.name,
          age: ageFromBirth(row.birth_date),
          city: row.city,
          is_verified: Boolean(row.is_verified),
          avatar_url: optimizeServerImageUrl(row.first_photo || row.avatar_url, "card"),
          live_vibe: row.live_vibe || null,
        },
      }))
    );
  } catch (e) {
    console.error("[crossings GET] hata:", e);
    res.status(500).json({ error: "Kesişen yollar yüklenemedi" });
  }
});

// Kesişen kişiyle gerçek eşleşme (likes) + sohbet kanalı (chat_threads) oluşturma
app.post("/api/crossings/:crossingId/connect", requireLogin, chatAndLikesLimiter, async (req, res) => {
  try {
    const uid = req.user!.id;
    const crossingId = String(req.params.crossingId || "");
    if (!isValidUuid(crossingId)) return res.status(400).json({ error: "Geçersiz kesişim kimliği." });
    const pcRes = await pool.query(
      `SELECT id, user_a, user_b, last_location_name
       FROM path_crossings
       WHERE id = $1 AND (user_a = $2 OR user_b = $2)`,
      [crossingId, uid]
    );
    const pc = pcRes.rows[0];
    if (!pc) {
      return res.status(404).json({ error: "Kesişim kaydı bulunamadı." });
    }
    const targetId = pc.user_a === uid ? String(pc.user_b) : String(pc.user_a);

    const access = await getTargetAccessStatus(uid, targetId, {
      disallowAdminTarget: req.user!.role !== "admin",
    });
    if (!access.exists || access.blocked) {
      return res.status(403).json({ error: "Bu kullanıcıyla eşleşilemiyor." });
    }

    // Gerçek likes + chat_threads tablolarına eşleşmeyi kaydet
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
      `INSERT INTO chat_threads (user_a, user_b) VALUES ($1, $2)
       ON CONFLICT (user_a, user_b) DO NOTHING
       RETURNING id`,
      [a, b]
    );
    let createdNew = false;
    if (th.rows[0]) {
      threadId = String(th.rows[0].id);
      createdNew = true;
    } else {
      const ex = await pool.query(
        `SELECT id FROM chat_threads WHERE user_a = $1 AND user_b = $2`,
        [a, b]
      );
      threadId = ex.rows[0] ? String(ex.rows[0].id) : null;
    }

    if (createdNew) {
      const placeNote = pc.last_location_name ? ` (${pc.last_location_name})` : "";
      await pool.query(
        `INSERT INTO notifications (user_id, actor_id, action) VALUES ($1, $2, $3)`,
        [targetId, uid, `kesişen yollarınızdan${placeNote} seninle eşleşti! 🧭✨`]
      );
    }

    res.json({ ok: true, matched: true, thread_id: threadId });
  } catch (e) {
    console.error("[crossings connect POST] hata:", e);
    res.status(500).json({ error: "Kesişen kişiyle sohbet başlatılamadı" });
  }
});

// 2) GÜNLÜK KAZI KAZAN (Daily Scratch-Off Match & Instant Direct Message)
app.get("/api/scratch/today", requireLogin, async (req, res) => {
  try {
    const uid = req.user!.id;

    let scratchRes = await pool.query(
      `SELECT * FROM daily_scratches WHERE user_id = $1 AND scratch_date = CURRENT_DATE LIMIT 1`,
      [uid]
    );

    // Eğer bugün atanmış hedef artık engelli/askıda/admin ise (ve henüz açılmadıysa) yenile
    if (scratchRes.rows[0]) {
      const existingAccess = await getTargetAccessStatus(uid, scratchRes.rows[0].target_user_id, {
        disallowAdminTarget: req.user!.role !== "admin",
      });
      if (!existingAccess.exists || existingAccess.blocked) {
        if (!scratchRes.rows[0].revealed) {
          await pool.query(`DELETE FROM daily_scratches WHERE id = $1`, [scratchRes.rows[0].id]);
          scratchRes = { ...scratchRes, rows: [] };
        } else {
          const streakRes = await pool.query(
            `SELECT COUNT(*)::int AS c FROM daily_scratches WHERE user_id = $1 AND revealed = TRUE`,
            [uid]
          );
          return res.json({ available: false, scratch: null, streak: streakRes.rows[0]?.c || 0 });
        }
      }
    }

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
                p.live_vibe, p.looking_for, p.lifestyle_tags, p.zodiac_sign,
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

    const previewPhoto = optimizeServerImageUrl(t.first_photo || t.avatar_url, "detail");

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
          preview_photo: previewPhoto,
          age: ageFromBirth(t.birth_date),
          zodiac_sign: t.zodiac_sign || null,
        },
        target: sc.revealed
          ? {
              id: t.id,
              name: t.name,
              age: ageFromBirth(t.birth_date),
              city: t.city,
              bio: t.bio,
              is_verified: Boolean(t.is_verified),
              avatar_url: previewPhoto,
              live_vibe: t.live_vibe || null,
              looking_for: t.looking_for || null,
              zodiac_sign: t.zodiac_sign || null,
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
    const scRes = await pool.query(
      `SELECT * FROM daily_scratches WHERE user_id = $1 AND scratch_date = CURRENT_DATE LIMIT 1`,
      [uid]
    );
    if (!scRes.rows[0]) return res.status(404).json({ error: "Bugünün kartı bulunamadı." });

    const access = await getTargetAccessStatus(uid, scRes.rows[0].target_user_id, {
      disallowAdminTarget: req.user!.role !== "admin",
    });
    if (!access.exists || access.blocked) {
      return res.status(403).json({ error: "Bu kart artık erişilebilir değil." });
    }

    const upd = await pool.query(
      `UPDATE daily_scratches SET revealed = TRUE WHERE id = $1 RETURNING *`,
      [scRes.rows[0].id]
    );
    const sc = upd.rows[0];
    const targetRes = await pool.query(
      `SELECT u.id, u.name, u.city, u.birth_date, u.bio, u.is_verified, u.avatar_url,
              u.personality_humor, u.personality_energy, u.personality_lifestyle,
              u.personality_first_step, u.personality_love_language, u.personality_weekend,
              p.live_vibe, p.looking_for, p.lifestyle_tags, p.zodiac_sign,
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
            zodiac_sign: t.zodiac_sign || null,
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

app.post("/api/scratch/connect", requireLogin, chatAndLikesLimiter, async (req, res) => {
  try {
    const uid = req.user!.id;
    const scRes = await pool.query(
      `SELECT * FROM daily_scratches WHERE user_id = $1 AND scratch_date = CURRENT_DATE LIMIT 1`,
      [uid]
    );
    const sc = scRes.rows[0];
    if (!sc) return res.status(404).json({ error: "Bugünün kartı bulunamadı." });

    const targetId = sc.target_user_id as string;
    const access = await getTargetAccessStatus(uid, targetId, {
      disallowAdminTarget: req.user!.role !== "admin",
    });
    if (!access.exists || access.blocked) {
      return res.status(403).json({ error: "Bu kullanıcıyla eşleşilemiyor." });
    }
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
        // Kilidi açılmamışsa yalnızca ilk harf + sunucu tarafında blurlanmış (veya gizli) önizleme
        display_name: row.is_unlocked ? row.name : `${String(row.name || "?").slice(0, 1)}***`,
        avatar_url: row.is_unlocked
          ? optimizeServerImageUrl(row.first_photo || row.avatar_url, "card")
          : blurLockedAvatarUrl(row.first_photo || row.avatar_url),
      })),
    });
  } catch (e) {
    console.error("[blind-vibe GET] hata:", e);
    res.status(500).json({ error: "Kör Vibe yüklenemedi" });
  }
});

app.post("/api/blind-vibe/answer", requireLogin, interactionLimiter, async (req, res) => {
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

app.post("/api/blind-vibe/unlock", requireLogin, chatAndLikesLimiter, async (req, res) => {
  try {
    const uid = req.user!.id;
    const { target_user_id, quoted_answer } = req.body as {
      target_user_id?: string;
      quoted_answer?: string;
    };
    if (!isValidUuid(target_user_id) || target_user_id === uid) {
      return res.status(400).json({ error: "Geçersiz kullanıcı." });
    }
    const access = await getTargetAccessStatus(uid, target_user_id, {
      disallowAdminTarget: req.user!.role !== "admin",
    });
    if (!access.exists) return res.status(404).json({ error: "Kullanıcı bulunamadı." });
    if (access.blocked) {
      return res.status(403).json({ error: "Bu kullanıcıyla sohbet açılamıyor." });
    }

    // Hedef kullanıcının gerçekten bir Kör Vibe cevabı olduğunu doğrula
    const ansCheck = await pool.query(
      `SELECT 1 FROM blind_vibe_answers WHERE user_id = $1 LIMIT 1`,
      [target_user_id]
    );
    if (!ansCheck.rows[0]) {
      return res.status(404).json({ error: "Bu kullanıcının Kör Vibe cevabı bulunamadı." });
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

    if (threadId && typeof quoted_answer === "string" && quoted_answer.trim()) {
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

// PULSE HUB ÖZETİ (Tek sorguda tüm özel özellik sayaçları — engelli ve askıdaki profiller hariç)
app.get("/api/pulse/summary", requireLogin, async (req, res) => {
  try {
    const uid = req.user!.id;
    const [crossRes, scratchRes, freeRes, blindRes] = await Promise.all([
      pool.query(
        `SELECT COUNT(*)::int AS people, COALESCE(SUM(pc.crossing_count), 0)::int AS moments
         FROM path_crossings pc
         JOIN users u ON u.id = CASE WHEN pc.user_a = $1 THEN pc.user_b ELSE pc.user_a END
         WHERE (pc.user_a = $1 OR pc.user_b = $1)
           AND u.is_banned = FALSE
           AND u.role != 'admin'
           AND u.id NOT IN (SELECT blocked_id FROM blocks WHERE blocker_id = $1)
           AND u.id NOT IN (SELECT blocker_id FROM blocks WHERE blocked_id = $1)`,
        [uid]
      ),
      pool.query(
        `SELECT revealed, matched_action FROM daily_scratches WHERE user_id = $1 AND scratch_date = CURRENT_DATE LIMIT 1`,
        [uid]
      ),
      pool.query(
        `SELECT COUNT(*)::int AS c
         FROM users u
         WHERE u.id != $1
           AND u.is_banned = FALSE
           AND u.role != 'admin'
           AND u.free_now_until > NOW()
           AND u.id NOT IN (SELECT blocked_id FROM blocks WHERE blocker_id = $1)
           AND u.id NOT IN (SELECT blocker_id FROM blocks WHERE blocked_id = $1)`,
        [uid]
      ),
      pool.query(
        `SELECT COUNT(DISTINCT b.user_id)::int AS c
         FROM blind_vibe_answers b
         JOIN users u ON u.id = b.user_id
         WHERE b.user_id != $1
           AND u.is_banned = FALSE
           AND u.role != 'admin'
           AND u.id NOT IN (SELECT blocked_id FROM blocks WHERE blocker_id = $1)
           AND u.id NOT IN (SELECT blocker_id FROM blocks WHERE blocked_id = $1)`,
        [uid]
      ),
    ]);

    const sc = scratchRes.rows[0];
    res.json({
      crossingsPeople: crossRes.rows[0]?.people || 0,
      crossingsMoments: crossRes.rows[0]?.moments || 0,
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

app.post("/api/reports", requireLogin, interactionLimiter, async (req, res) => {
  try {
    const { target_user_id, reason, vibe_post_id } = req.body as {
      target_user_id?: string;
      reason?: string;
      vibe_post_id?: string | null;
    };
    const cleanReason = typeof reason === "string" ? reason.trim() : "";
    if (!isValidUuid(target_user_id) || !cleanReason) {
      return res.status(400).json({ error: "Eksik veya geçersiz parametre" });
    }
    if (target_user_id === req.user!.id) {
      return res.status(400).json({ error: "Kendinizi şikayet edemezsiniz." });
    }
    if (cleanReason.length > 500) {
      return res.status(400).json({ error: "Şikayet açıklaması en fazla 500 karakter olabilir." });
    }
    if (vibe_post_id != null && !isValidUuid(vibe_post_id)) {
      return res.status(400).json({ error: "Geçersiz vibe kimliği." });
    }
    await pool.query(
      `INSERT INTO reports (reporter_id, target_user_id, vibe_post_id, reason, status) VALUES ($1, $2, $3, $4, 'pending')`,
      [req.user!.id, target_user_id, vibe_post_id ?? null, cleanReason]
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
    if (!isValidUuid(blocked_user_id)) {
      return res.status(400).json({ error: "Geçersiz kullanıcı kimliği" });
    }
    if (blocked_user_id === req.user!.id) {
      return res.status(400).json({ error: "Kendinizi engelleyemezsiniz." });
    }
    await pool.query(
      `INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2) ON CONFLICT (blocker_id, blocked_id) DO NOTHING`,
      [req.user!.id, blocked_user_id]
    );
    await pool.query(
      `INSERT INTO likes (from_user, to_user, type) VALUES ($1, $2, 'pass') ON CONFLICT (from_user, to_user) DO UPDATE SET type = 'pass'`,
      [req.user!.id, blocked_user_id]
    );
    // Mevcut sohbet kanalını kapat
    const [a, b] = sortPair(req.user!.id, blocked_user_id);
    await pool.query(
      `UPDATE chat_threads
       SET closed_at = COALESCE(closed_at, NOW()),
           closed_by = COALESCE(closed_by, $3)
       WHERE user_a = $1 AND user_b = $2`,
      [a, b, req.user!.id]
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
    await deleteUserStoredPhotos(uid);
    await pool.query(`UPDATE users SET token_version = token_version + 1 WHERE id = $1`, [uid]);
    await pool.query(`DELETE FROM users WHERE id = $1`, [uid]);

    const finish = () => {
      res.clearCookie("dambul.sid", { path: "/" });
      res.json({ ok: true });
    };
    if (typeof req.logout === "function") {
      req.logout(() => {
        if (req.session) req.session.destroy(() => finish());
        else finish();
      });
    } else if (req.session) {
      req.session.destroy(() => finish());
    } else {
      finish();
    }
  } catch (e) {
    console.error("[users/me DELETE] hata:", e);
    res.status(500).json({ error: "Hesap silinemedi. Lütfen tekrar deneyin." });
  }
});

app.post("/api/profile-views", requireLogin, interactionLimiter, async (req, res) => {
  try {
    if (!req.user) return res.status(401).end();
    const { viewed_id } = req.body as { viewed_id?: string };
    if (!isValidUuid(viewed_id) || viewed_id === req.user.id) return res.json({ ok: true });

    const access = await getTargetAccessStatus(req.user.id, viewed_id, {
      disallowAdminTarget: req.user.role !== "admin",
    });
    if (!access.exists || access.blocked) return res.json({ ok: true });

    await pool.query(
      `INSERT INTO notifications (user_id, actor_id, action) VALUES ($1, $2, $3)`,
      [viewed_id, req.user.id, "profilini görüntüledi"]
    );
    res.json({ ok: true });
  } catch (e) {
    console.error("[profile-views POST] hata:", e);
    res.status(500).json({ error: "Görüntüleme kaydedilemedi" });
  }
});

// --- USER PHOTOS ---

app.post("/api/users/me/photos", requireLogin, async (req, res) => {
  try {
    const { url, order_index, public_id } = req.body as {
      url?: string;
      order_index?: number;
      public_id?: string | null;
    };
    const uid = req.user!.id;

    const safeUrl = sanitizeImageUrl(url, IS_PROD);
    if (!safeUrl) {
      return res.status(400).json({ error: "Geçersiz veya güvenli olmayan fotoğraf URL'si." });
    }

    const idxNum = Number(order_index);
    if (!Number.isFinite(idxNum) || idxNum < 0 || idxNum > 9) {
      return res.status(400).json({ error: "Geçersiz fotoğraf sırası." });
    }
    const cleanOrder = Math.round(idxNum);

    let safePublicId: string | null = null;
    if (public_id != null && public_id !== "") {
      if (typeof public_id !== "string" || !isOwnedUploadPublicId(uid, public_id)) {
        return res.status(400).json({ error: "Geçersiz fotoğraf depolama kimliği." });
      }
      safePublicId = public_id.trim();
    }

    const countRes = await pool.query("SELECT COUNT(*) FROM user_photos WHERE user_id = $1", [uid]);
    if (parseInt(countRes.rows[0].count, 10) >= 10) {
      return res.status(400).json({ error: "Maksimum 10 fotoğraf yükleyebilirsiniz" });
    }

    const ins = await pool.query(
      "INSERT INTO user_photos (user_id, url, public_id, order_index) VALUES ($1, $2, $3, $4) RETURNING id, user_id, url, order_index, created_at",
      [uid, safeUrl, safePublicId, cleanOrder]
    );
    if (cleanOrder === 0) {
      await pool.query("UPDATE users SET avatar_url = $1, updated_at = NOW() WHERE id = $2", [
        safeUrl,
        uid,
      ]);
    }
    res.json(ins.rows[0]);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Fotoğraf eklenemedi" });
  }
});

app.get("/api/users/:userId/photos", requireLogin, async (req, res) => {
  try {
    const userId = String(req.params.userId || "");
    if (!isValidUuid(userId)) return res.status(400).json({ error: "Geçersiz kullanıcı kimliği" });

    if (userId !== req.user!.id) {
      const access = await getTargetAccessStatus(req.user!.id, userId);
      if (!access.exists) return res.status(404).json({ error: "Kullanıcı bulunamadı" });
      if (access.blocked) return res.status(403).json({ error: "Bu fotoğraflara erişilemiyor." });
    }

    const r = await pool.query(
      "SELECT id, user_id, url, order_index, created_at FROM user_photos WHERE user_id = $1 ORDER BY order_index ASC",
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
    const photoId = String(req.params.photoId || "");
    if (!isValidUuid(photoId)) return res.status(400).json({ error: "Geçersiz fotoğraf kimliği" });
    const uid = req.user!.id;

    const exist = await pool.query("SELECT id, url, public_id FROM user_photos WHERE id = $1 AND user_id = $2", [
      photoId,
      uid,
    ]);
    if (!exist.rows.length) return res.status(404).json({ error: "Fotoğraf bulunamadı" });

    const photo = exist.rows[0] as { url: string; public_id: string | null };
    await pool.query("DELETE FROM user_photos WHERE id = $1 AND user_id = $2", [photoId, uid]);

    // Güvenli depolama temizliği (yalnızca sahip olunan güvenli local/ veya dambull/<uid>/<uuid>; URL ayrıştırma fallback yok)
    await deleteStoredPhoto(uid, photo.public_id);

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
    const { photos } = req.body as { photos?: { id?: string; order_index?: number }[] };
    if (!Array.isArray(photos) || photos.length === 0 || photos.length > 10) {
      return res.status(400).json({ error: "Geçersiz fotoğraf sıralaması" });
    }
    const uid = req.user!.id;

    for (const p of photos) {
      const idx = Number(p?.order_index);
      if (!isValidUuid(p?.id) || !Number.isFinite(idx) || idx < 0 || idx > 9) {
        return res.status(400).json({ error: "Geçersiz fotoğraf sırası öğesi" });
      }
    }

    for (const p of photos) {
      await pool.query(
        "UPDATE user_photos SET order_index = $1 WHERE id = $2 AND user_id = $3",
        [Math.round(Number(p.order_index)), p.id, uid]
      );
    }

    const ordered = await pool.query(
      "SELECT id, user_id, url, order_index, created_at FROM user_photos WHERE user_id = $1 ORDER BY order_index ASC, created_at ASC",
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

process.on("unhandledRejection", (reason) => {
  console.error("[server] Yakalanmamış Rejection (Unhandled Rejection):", reason);
});

process.on("uncaughtException", (err) => {
  console.error("[server] Yakalanmamış İstisna (Uncaught Exception):", err);
  process.exit(1);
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

// Global Express 5 hata yakalayıcısı — Postgres / Multer / JSON hatalarını temiz eşler, ham mesaj sızdırmaz
app.use((err: any, req: Request, res: Response, _next: NextFunction) => {
  console.error("[server] Yakalanan Express hatası:", req.method, req.originalUrl, err?.code || "", err?.message || err);
  if (res.headersSent) return;
  if (req.path.startsWith("/api/auth/google")) {
    const fallbackOrigin = getFrontendOrigin(req);
    return res.redirect(
      302,
      `${fallbackOrigin}/login?error=${encodeURIComponent("Google girişi sırasında sunucu hatası oluştu.")}`
    );
  }
  if (err?.code === "22P02") {
    return res.status(400).json({ error: "Geçersiz kimlik veya parametre formatı." });
  }
  if (err?.code === "23503") {
    return res.status(404).json({ error: "İlgili kayıt bulunamadı." });
  }
  if (err?.code === "LIMIT_FILE_SIZE" || err?.type === "entity.too.large") {
    return res.status(413).json({ error: "İstek veya dosya boyutu sınırı aşıldı." });
  }
  if (err?.message === "INVALID_FILE_TYPE") {
    return res.status(400).json({ error: "Yalnızca JPEG, PNG ve WebP görselleri yüklenebilir." });
  }
  const status = typeof err?.status === "number" && err.status >= 400 && err.status < 600 ? err.status : 500;
  const safeMessage =
    status === 400
      ? "Geçersiz istek."
      : status === 401
        ? "Giriş gerekli."
        : status === 403
          ? "Bu işlem için yetkiniz yok."
          : status === 404
            ? "Kayıt bulunamadı."
            : status === 413
              ? "İstek boyutu çok büyük."
              : status === 429
                ? "Çok fazla istek gönderdiniz. Lütfen biraz bekleyin."
                : "Sunucu hatası oluştu. Lütfen tekrar deneyin.";
  res.status(status).json({ error: safeMessage });
});

async function start() {
  await initSchema();

  const server = app.listen(API_PORT, "0.0.0.0", () => {
    console.log(`API http://localhost:${API_PORT} (0.0.0.0:${API_PORT})`);
    console.log(`Admin Paneli: ${FRONTEND_ORIGIN}/admin`);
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
  console.error("[server] Kritik başlatma hatası:", e);
  process.exit(1);
});
