import { createHmac, randomBytes, timingSafeEqual } from "crypto";
import path from "path";
import type { Request, Response, NextFunction, RequestHandler } from "express";
import { pool } from "./db.js";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_REGEX.test(value.trim());
}

export function getClientIp(req: Request): string {
  const ip = req.ip || req.socket?.remoteAddress || "";
  return ip.replace(/^::ffff:/, "").trim() || "unknown";
}

export function isLoopbackIp(ip: string): boolean {
  const clean = ip.replace(/^::ffff:/, "").trim().toLowerCase();
  return clean === "127.0.0.1" || clean === "::1" || clean === "localhost";
}

export function isPrivateOrLoopbackHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  if (h === "localhost" || h === "127.0.0.1" || h === "::1" || h === "[::1]") return true;
  if (/^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(h)) return true;
  if (/^192\.168\.\d{1,3}\.\d{1,3}$/.test(h)) return true;
  const m = h.match(/^172\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/);
  if (m) {
    const second = Number(m[1]);
    if (second >= 16 && second <= 31) return true;
  }
  return false;
}

/**
 * Strictly validates image URLs to prevent javascript:/data:/vbscript:/SSRF-like schemes.
 * Allows https:// URLs, relative /uploads/... paths, and (in non-production only)
 * http:// loopback or private LAN URLs for local development.
 */
export function sanitizeImageUrl(
  value: unknown,
  isProd = process.env.NODE_ENV === "production"
): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 2048) return null;
  if (/[\u0000-\u001f\u007f\s<>'"]/.test(trimmed)) return null;

  // Relative local uploads path
  if (trimmed.startsWith("/uploads/")) {
    if (trimmed.includes("..") || trimmed.includes("//") || trimmed.includes("\\")) return null;
    if (!/^\/uploads\/[a-zA-Z0-9._/-]+$/.test(trimmed)) return null;
    return trimmed;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.username || parsed.password) return null;

  if (parsed.protocol === "https:") {
    return parsed.toString();
  }

  if (!isProd && parsed.protocol === "http:" && isPrivateOrLoopbackHost(parsed.hostname)) {
    return parsed.toString();
  }

  return null;
}

export type DetectedImageType = {
  mime: "image/jpeg" | "image/png" | "image/webp";
  ext: "jpg" | "png" | "webp";
};

export const ALLOWED_UPLOAD_MIMES = new Set<string>([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
]);

/**
 * Verifies image file magic bytes strictly (JPEG, PNG, WebP only).
 * Rejects SVG, HTML, scripts, GIFs, and arbitrary payloads regardless of claimed MIME.
 */
export function detectImageMagicBytes(buf: Buffer | null | undefined): DetectedImageType | null {
  if (!buf || !Buffer.isBuffer(buf) || buf.length < 12) return null;

  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { mime: "image/jpeg", ext: "jpg" };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return { mime: "image/png", ext: "png" };
  }

  // WebP: "RIFF" .... "WEBP"
  if (
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return { mime: "image/webp", ext: "webp" };
  }

  return null;
}

const LOCAL_EXT_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$/i;
const SAFE_UUID_SEGMENT = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Verifies a submitted upload public_id belongs strictly to `userId` and has a safe UUID format.
 */
export function isOwnedUploadPublicId(userId: string, publicId: string): boolean {
  if (!isValidUuid(userId) || typeof publicId !== "string") return false;
  const pid = publicId.trim();
  if (!pid || pid.includes("..") || pid.includes("\\")) return false;

  if (pid.startsWith("local/")) {
    const rest = pid.slice("local/".length);
    const parts = rest.split("/");
    if (parts.length !== 2) return false;
    return parts[0] === userId && LOCAL_EXT_REGEX.test(parts[1]);
  }

  if (pid.startsWith("dambull/")) {
    const rest = pid.slice("dambull/".length);
    const parts = rest.split("/");
    if (parts.length !== 2) return false;
    return parts[0] === userId && SAFE_UUID_SEGMENT.test(parts[1]);
  }

  return false;
}

/**
 * Resolves a local upload public_id to an absolute path strictly contained inside `uploadsRoot`.
 * Returns null if the public_id is unsafe, points outside `uploadsRoot`, or does not match ownership.
 */
export function resolveSafeLocalUploadPath(
  uploadsRoot: string,
  ownerUserId: string,
  publicId: string,
  allowLegacyFlat = true
): string | null {
  if (!isValidUuid(ownerUserId) || typeof publicId !== "string") return null;
  const pid = publicId.trim();
  if (!pid.startsWith("local/") || pid.includes("..") || pid.includes("\\") || pid.includes("\0")) {
    return null;
  }

  const rel = pid.slice("local/".length);
  const parts = rel.split("/");
  if (parts.length === 2) {
    if (parts[0] !== ownerUserId || !LOCAL_EXT_REGEX.test(parts[1])) return null;
  } else if (allowLegacyFlat && parts.length === 1) {
    if (!LOCAL_EXT_REGEX.test(parts[0])) return null;
  } else {
    return null;
  }

  const rootResolved = path.resolve(uploadsRoot);
  const targetResolved = path.resolve(rootResolved, ...parts);
  if (!targetResolved.startsWith(rootResolved + path.sep)) {
    return null;
  }
  return targetResolved;
}

export function isOwnedCloudinaryPublicId(ownerUserId: string, publicId: string): boolean {
  if (!isValidUuid(ownerUserId) || typeof publicId !== "string") return false;
  const pid = publicId.trim();
  if (!pid.startsWith("dambull/") || pid.includes("..") || pid.includes("\\")) return false;
  const parts = pid.slice("dambull/".length).split("/");
  return parts.length === 2 && parts[0] === ownerUserId && SAFE_UUID_SEGMENT.test(parts[1]);
}

// ============================================================================
// HMAC-SHA256 Signed OAuth State (with TTL + Replay Prevention)
// ============================================================================

export type OAuthStatePayload = {
  mobileUri: string | null;
  frontendOrigin: string | null;
  nonce: string;
  exp: number;
};

const consumedOAuthNonces = new Map<string, number>();
const MAX_NONCE_CACHE = 5000;

function pruneConsumedNonces(now: number) {
  for (const [k, exp] of consumedOAuthNonces) {
    if (exp <= now) consumedOAuthNonces.delete(k);
  }
  if (consumedOAuthNonces.size > MAX_NONCE_CACHE) {
    const excess = consumedOAuthNonces.size - MAX_NONCE_CACHE;
    let removed = 0;
    for (const k of consumedOAuthNonces.keys()) {
      consumedOAuthNonces.delete(k);
      removed++;
      if (removed >= excess) break;
    }
  }
}

export function signOAuthState(
  payload: { mobileUri?: string | null; frontendOrigin?: string | null },
  secret: string,
  ttlMs = 10 * 60 * 1000
): string {
  const data: OAuthStatePayload = {
    mobileUri: payload.mobileUri || null,
    frontendOrigin: payload.frontendOrigin || null,
    nonce: randomBytes(16).toString("hex"),
    exp: Date.now() + ttlMs,
  };
  const body = Buffer.from(JSON.stringify(data), "utf8").toString("base64url");
  const sig = createHmac("sha256", secret).update(body).digest("base64url");
  return `${body}.${sig}`;
}

export function verifyOAuthState(state: string | undefined | null, secret: string): OAuthStatePayload | null {
  if (!state || typeof state !== "string") return null;
  const dotIdx = state.indexOf(".");
  if (dotIdx <= 0 || dotIdx !== state.lastIndexOf(".")) return null;

  const body = state.slice(0, dotIdx);
  const sig = state.slice(dotIdx + 1);
  if (!body || !sig) return null;

  try {
    const expectedSig = createHmac("sha256", secret).update(body).digest();
    const providedSig = Buffer.from(sig, "base64url");
    if (expectedSig.length !== providedSig.length) return null;
    if (!timingSafeEqual(expectedSig, providedSig)) return null;

    const parsed = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as Partial<OAuthStatePayload>;
    const now = Date.now();
    if (
      typeof parsed.exp !== "number" ||
      !Number.isFinite(parsed.exp) ||
      parsed.exp <= now ||
      typeof parsed.nonce !== "string" ||
      parsed.nonce.length < 16
    ) {
      return null;
    }

    pruneConsumedNonces(now);
    if (consumedOAuthNonces.has(parsed.nonce)) {
      return null;
    }
    consumedOAuthNonces.set(parsed.nonce, parsed.exp);

    return {
      mobileUri: typeof parsed.mobileUri === "string" ? parsed.mobileUri : null,
      frontendOrigin: typeof parsed.frontendOrigin === "string" ? parsed.frontendOrigin : null,
      nonce: parsed.nonce,
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}

// ============================================================================
// Single-Use Short-Lived OAuth Exchange Code Store
// ============================================================================

export type OAuthExchangeEntry = {
  userId: string;
  tokenVersion: number;
  exp: number;
};

const oauthExchangeStore = new Map<string, OAuthExchangeEntry>();
const MAX_EXCHANGE_CODES = 5000;

function pruneExchangeCodes(now: number) {
  for (const [k, v] of oauthExchangeStore) {
    if (v.exp <= now) oauthExchangeStore.delete(k);
  }
  if (oauthExchangeStore.size > MAX_EXCHANGE_CODES) {
    const excess = oauthExchangeStore.size - MAX_EXCHANGE_CODES;
    let removed = 0;
    for (const k of oauthExchangeStore.keys()) {
      oauthExchangeStore.delete(k);
      removed++;
      if (removed >= excess) break;
    }
  }
}

export function createOAuthExchangeCode(
  userId: string,
  tokenVersion: number,
  ttlMs = 90 * 1000
): string {
  const now = Date.now();
  pruneExchangeCodes(now);
  const code = randomBytes(32).toString("base64url");
  oauthExchangeStore.set(code, {
    userId,
    tokenVersion,
    exp: now + ttlMs,
  });
  return code;
}

export function consumeOAuthExchangeCode(code: unknown): OAuthExchangeEntry | null {
  if (typeof code !== "string") return null;
  const trimmed = code.trim();
  if (trimmed.length < 20 || trimmed.length > 128) return null;

  const entry = oauthExchangeStore.get(trimmed);
  if (!entry) return null;
  // Single-use: always delete immediately upon lookup
  oauthExchangeStore.delete(trimmed);

  if (entry.exp <= Date.now()) {
    return null;
  }
  return entry;
}

// ============================================================================
// Memory-Bounded Sliding-Window Rate Limiter Middleware
// ============================================================================

export type RateLimitOptions = {
  windowMs: number;
  max: number;
  keyPrefix: string;
  keyByIpOnly?: boolean;
  message?: string;
  maxKeys?: number;
};

export function createRateLimiter(opts: RateLimitOptions): RequestHandler {
  const hits = new Map<string, number[]>();
  const maxKeys = opts.maxKeys ?? 10_000;
  let lastSweep = Date.now();

  const sweep = (now: number) => {
    const cutoff = now - opts.windowMs;
    for (const [key, timestamps] of hits) {
      const recent = timestamps.filter((t) => t > cutoff);
      if (recent.length === 0) {
        hits.delete(key);
      } else if (recent.length !== timestamps.length) {
        hits.set(key, recent);
      }
    }
    if (hits.size > maxKeys) {
      const excess = hits.size - maxKeys;
      let removed = 0;
      for (const key of hits.keys()) {
        hits.delete(key);
        removed++;
        if (removed >= excess) break;
      }
    }
    lastSweep = now;
  };

  return (req: Request, res: Response, next: NextFunction) => {
    const now = Date.now();
    if (now - lastSweep > Math.min(opts.windowMs, 60_000) || hits.size > maxKeys) {
      sweep(now);
    }

    const identity =
      !opts.keyByIpOnly && req.user?.id ? `u:${req.user.id}` : `ip:${getClientIp(req)}`;
    const key = `${opts.keyPrefix}:${identity}`;
    const cutoff = now - opts.windowMs;

    const prev = hits.get(key) || [];
    const recent = prev.filter((t) => t > cutoff);

    res.setHeader("X-RateLimit-Limit", String(opts.max));

    if (recent.length >= opts.max) {
      const oldest = recent[0] ?? now;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + opts.windowMs - now) / 1000));
      res.setHeader("X-RateLimit-Remaining", "0");
      res.setHeader("Retry-After", String(retryAfterSec));
      hits.set(key, recent);
      return res.status(429).json({
        error: opts.message || "Çok fazla istek gönderdiniz. Lütfen biraz bekleyin.",
      });
    }

    recent.push(now);
    hits.set(key, recent);
    res.setHeader("X-RateLimit-Remaining", String(Math.max(0, opts.max - recent.length)));
    next();
  };
}

// ============================================================================
// HTTP Security Headers & Sensitive Cache Controls
// ============================================================================

export function securityHeadersMiddleware(isProd: boolean): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=(self)");
    if (isProd) {
      res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
    }
    if (
      req.path.startsWith("/api/auth") ||
      req.path.startsWith("/api/chat") ||
      req.path.startsWith("/api/admin")
    ) {
      res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
      res.setHeader("Pragma", "no-cache");
    }
    next();
  };
}

// ============================================================================
// Coordinate Privacy Helpers (Deterministic Fuzzing + Coarsening)
// ============================================================================

/**
 * Deterministically offsets map pin coordinates by ~120–200m seeded by userId + UTC day
 * so exact home locations are never exposed while map markers remain stable during the day.
 */
export function fuzzCoordinates(
  userId: string,
  lat: number,
  lng: number,
  salt: string
): { lat: number; lng: number } {
  const dayKey = new Date().toISOString().slice(0, 10);
  const hash = createHmac("sha256", salt).update(`${userId}:${dayKey}`).digest();
  const angleNorm = hash.readUInt32BE(0) / 0xffffffff;
  const distNorm = hash.readUInt32BE(4) / 0xffffffff;

  const angle = angleNorm * Math.PI * 2;
  const radiusM = 120 + distNorm * 80; // 120m .. 200m

  const dLat = (radiusM * Math.cos(angle)) / 111_320;
  const cosLat = Math.max(0.2, Math.cos((lat * Math.PI) / 180));
  const dLng = (radiusM * Math.sin(angle)) / (111_320 * cosLat);

  const fLat = Math.max(-90, Math.min(90, lat + dLat));
  const fLng = Math.max(-180, Math.min(180, lng + dLng));
  return {
    lat: Number(fLat.toFixed(5)),
    lng: Number(fLng.toFixed(5)),
  };
}

export function coarsenCoordinate(val: number, decimals = 3): number {
  return Number(val.toFixed(decimals));
}

// ============================================================================
// Blind Vibe Server-Side Photo Blur Helper
// ============================================================================

export function blurLockedAvatarUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  if (url.includes("res.cloudinary.com/") && url.includes("/upload/")) {
    const stripped = url.replace(
      /\/upload\/(?:f_auto|q_[^/,]+|w_\d+|c_[^/,]+|e_[^/,]+)(?:,[^/]+)*\//,
      "/upload/"
    );
    return stripped.replace("/upload/", "/upload/e_blur:1600,w_240,q_auto:low,f_auto/");
  }
  return null;
}

// ============================================================================
// Shared Block / Ban / Existence Access Control Helper
// ============================================================================

export type TargetAccessStatus = {
  exists: boolean;
  isBanned: boolean;
  isBlocked: boolean;
  isAdmin: boolean;
  blocked: boolean;
};

export async function getTargetAccessStatus(
  uid: string,
  targetId: string,
  opts?: { disallowAdminTarget?: boolean }
): Promise<TargetAccessStatus> {
  if (!isValidUuid(uid) || !isValidUuid(targetId)) {
    return { exists: false, isBanned: false, isBlocked: false, isAdmin: false, blocked: true };
  }

  const r = await pool.query(
    `SELECT u.is_banned,
            u.role,
            EXISTS (
              SELECT 1 FROM blocks
              WHERE (blocker_id = $1 AND blocked_id = $2)
                 OR (blocker_id = $2 AND blocked_id = $1)
            ) AS is_blocked
     FROM users u
     WHERE u.id = $2
     LIMIT 1`,
    [uid, targetId]
  );

  if (!r.rows[0]) {
    return { exists: false, isBanned: false, isBlocked: false, isAdmin: false, blocked: true };
  }

  const isBanned = Boolean(r.rows[0].is_banned);
  const isBlocked = Boolean(r.rows[0].is_blocked);
  const isAdmin = r.rows[0].role === "admin";
  const blocked = isBanned || isBlocked || (Boolean(opts?.disallowAdminTarget) && isAdmin);

  return { exists: true, isBanned, isBlocked, isAdmin, blocked };
}

export async function isBlockedOrBanned(
  uid: string,
  targetId: string,
  opts?: { disallowAdminTarget?: boolean }
): Promise<boolean> {
  const status = await getTargetAccessStatus(uid, targetId, opts);
  return status.blocked;
}

// ============================================================================
// Input Validation Helpers
// ============================================================================

export function isAdultBirthDate(value: unknown): { valid: boolean; normalized?: string } {
  if (typeof value !== "string") return { valid: false };
  const trimmed = value.trim();
  const m = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return { valid: false };

  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() !== month - 1 ||
    dt.getUTCDate() !== day
  ) {
    return { valid: false };
  }

  const now = new Date();
  let age = now.getUTCFullYear() - year;
  const monthDiff = now.getUTCMonth() + 1 - month;
  if (monthDiff < 0 || (monthDiff === 0 && now.getUTCDate() < day)) {
    age--;
  }

  if (age < 18 || age > 110) return { valid: false };
  return { valid: true, normalized: trimmed };
}

export function sanitizeStringArray(
  value: unknown,
  maxItems: number,
  maxItemLen: number
): string[] | null {
  if (!Array.isArray(value)) return null;
  if (value.length > maxItems) return null;
  const out: string[] = [];
  for (const item of value) {
    if (typeof item !== "string") return null;
    const clean = item.trim();
    if (!clean) continue;
    if (clean.length > maxItemLen) return null;
    out.push(clean);
  }
  return out;
}

// ============================================================================
// Admin Audit Logging Helper
// ============================================================================

export async function logAdminAction(params: {
  adminId: string;
  action: string;
  targetId?: string | null;
  details?: Record<string, unknown> | null;
  ip?: string | null;
}): Promise<void> {
  try {
    await pool.query(
      `INSERT INTO admin_audit_logs (admin_id, action, target_id, details, ip)
       VALUES ($1, $2, $3, $4::jsonb, $5)`,
      [
        params.adminId,
        params.action.slice(0, 120),
        params.targetId ? String(params.targetId).slice(0, 120) : null,
        params.details ? JSON.stringify(params.details) : null,
        params.ip ? params.ip.slice(0, 80) : null,
      ]
    );
  } catch (err) {
    console.warn("[audit] Admin log yazılamadı:", err);
  }
}
