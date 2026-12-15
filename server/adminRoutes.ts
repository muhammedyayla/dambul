import { Router } from "express";
import type { Request, Response, NextFunction } from "express";
import {
  pool,
  getAppSettings,
  DEFAULT_APP_SETTINGS,
  isOwnerAdminEmail,
} from "./db.js";
import { seedDummyData, clearDummyData } from "./seedData.js";
import { isValidUuid, getClientIp, logAdminAction } from "./security.js";

const VALID_REPORT_STATUSES = new Set(["pending", "reviewed", "resolved", "dismissed"]);

export type AdminRouteDeps = {
  signToken: (userId: string, tokenVersion?: number) => string;
  requireAdmin: (req: Request, res: Response, next: NextFunction) => void;
  publicUser: (u: any) => Record<string, unknown>;
  deleteUserStoredPhotos: (userId: string) => Promise<void>;
};

export function createAdminRouter({
  requireAdmin,
  deleteUserStoredPhotos,
}: AdminRouteDeps): Router {
  const router = Router();

  // Şifre ile admin girişi güvenlik gereği tamamen devre dışıdır (Yalnızca Kurucu Google Hesabı)
  router.post("/login", (_req, res) => {
    return res.status(403).json({
      error: "Yönetici paneli şifre ile girişe kapalıdır. Yalnızca kurucu Google hesabı erişebilir.",
    });
  });

  // Genel Bakış & Derin Analitik + Sistem Sağlığı
  router.get("/stats", requireAdmin, async (_req, res) => {
    try {
      const dbStart = Date.now();
      const [
        usersAgg,
        vibesAgg,
        likesAgg,
        matchesAgg,
        reportsAgg,
        messagesAgg,
        vibeMsgsAgg,
        genderRes,
        districtsRes,
        dailyUsersRes,
        dailyVibesRes,
        recentUsersRes,
        crossingsAgg,
        scratchAgg,
        blindAgg,
        freeNowAgg,
        tableCountsRes,
        topHotspotsRes,
        demographicsAgg,
        ageBucketsRes,
        topLookingForRes,
        topZodiacsRes,
      ] = await Promise.all([
        pool.query(`
          SELECT
            COUNT(*)::int AS total_users,
            COUNT(*) FILTER (WHERE last_active_at >= NOW() - INTERVAL '24 hours' AND is_banned = FALSE)::int AS active_24h,
            COUNT(*) FILTER (WHERE last_active_at >= NOW() - INTERVAL '7 days' AND is_banned = FALSE)::int AS active_7d,
            COUNT(*) FILTER (WHERE is_verified = TRUE)::int AS verified_users,
            COUNT(*) FILTER (WHERE is_banned = TRUE)::int AS banned_users,
            COUNT(*) FILTER (WHERE is_dummy = TRUE OR google_id LIKE 'seed_user_%')::int AS dummy_users,
            COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '7 days')::int AS new_7d,
            COUNT(*) FILTER (WHERE name IS NOT NULL AND birth_date IS NOT NULL AND gender IS NOT NULL)::int AS completed_profiles
          FROM users
        `),
        pool.query(`
          SELECT
            COUNT(*)::int AS total_vibes,
            COUNT(*) FILTER (WHERE is_active = TRUE AND (expires_at IS NULL OR expires_at > NOW()))::int AS active_vibes,
            COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '24 hours')::int AS daily_vibes
          FROM vibe_posts
        `),
        pool.query(`
          SELECT
            COUNT(*) FILTER (WHERE type = 'like')::int AS total_likes,
            COUNT(*) FILTER (WHERE type = 'pass')::int AS total_passes
          FROM likes
        `),
        pool.query(`SELECT COUNT(*)::int AS total_matches FROM chat_threads`),
        pool.query(`
          SELECT
            COUNT(*)::int AS total_reports,
            COUNT(*) FILTER (WHERE status = 'pending')::int AS pending_reports
          FROM reports
        `),
        pool.query(`
          SELECT
            COUNT(*)::int AS total_messages,
            COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '24 hours')::int AS messages_24h
          FROM messages
        `),
        pool.query(`SELECT COUNT(*)::int AS total_vibe_messages FROM vibe_messages`),
        pool.query(`
          SELECT
            COUNT(*) FILTER (WHERE LOWER(COALESCE(gender, '')) IN ('female', 'kadın', 'kadin'))::int AS female,
            COUNT(*) FILTER (WHERE LOWER(COALESCE(gender, '')) IN ('male', 'erkek'))::int AS male,
            COUNT(*) FILTER (WHERE LOWER(COALESCE(gender, '')) NOT IN ('female', 'kadın', 'kadin', 'male', 'erkek'))::int AS other
          FROM users
          WHERE is_banned = FALSE
        `),
        pool.query(`
          SELECT
            CASE
              WHEN city ILIKE '%Kadıköy%' OR city ILIKE '%Moda%' OR city ILIKE '%Suadiye%' OR city ILIKE '%Bağdat%' THEN 'Kadıköy'
              WHEN city ILIKE '%Beşiktaş%' OR city ILIKE '%Bebek%' OR city ILIKE '%Ortaköy%' OR city ILIKE '%Arnavutköy%' OR city ILIKE '%Etiler%' THEN 'Beşiktaş'
              WHEN city ILIKE '%Şişli%' OR city ILIKE '%Nişantaşı%' OR city ILIKE '%Bomonti%' THEN 'Şişli'
              WHEN city ILIKE '%Beyoğlu%' OR city ILIKE '%Karaköy%' OR city ILIKE '%Cihangir%' OR city ILIKE '%Galata%' OR city ILIKE '%Asmalımescit%' THEN 'Beyoğlu'
              WHEN city ILIKE '%Sarıyer%' OR city ILIKE '%Maslak%' OR city ILIKE '%Tarabya%' OR city ILIKE '%Yeniköy%' OR city ILIKE '%İstinye%' THEN 'Sarıyer'
              WHEN city ILIKE '%Üsküdar%' OR city ILIKE '%Kuzguncuk%' OR city ILIKE '%Çengelköy%' OR city ILIKE '%Beylerbeyi%' THEN 'Üsküdar'
              WHEN city ILIKE '%Bakırköy%' OR city ILIKE '%Florya%' OR city ILIKE '%Yeşilköy%' THEN 'Bakırköy'
              WHEN city ILIKE '%Ataşehir%' OR city ILIKE '%Ümraniye%' THEN 'Ataşehir'
              ELSE 'Diğer'
            END AS district,
            COUNT(*)::int AS count
          FROM users
          WHERE is_banned = FALSE
          GROUP BY district
          ORDER BY count DESC
        `),
        pool.query(`
          SELECT to_char(d::date, 'DD.MM') AS day,
                 COUNT(u.id)::int AS count
          FROM generate_series(NOW() - INTERVAL '6 days', NOW(), INTERVAL '1 day') AS d
          LEFT JOIN users u ON u.created_at::date = d::date
          GROUP BY d::date
          ORDER BY d::date ASC
        `),
        pool.query(`
          SELECT to_char(d::date, 'DD.MM') AS day,
                 COUNT(v.id)::int AS count
          FROM generate_series(NOW() - INTERVAL '6 days', NOW(), INTERVAL '1 day') AS d
          LEFT JOIN vibe_posts v ON v.created_at::date = d::date
          GROUP BY d::date
          ORDER BY d::date ASC
        `),
        pool.query(`
          SELECT id, name, city, is_dummy, is_verified, created_at
          FROM users
          WHERE role != 'admin'
          ORDER BY created_at DESC
          LIMIT 6
        `),
        pool.query(`
          SELECT
            COUNT(*)::int AS crossing_pairs,
            COALESCE(SUM(crossing_count), 0)::int AS total_crossings
          FROM path_crossings
        `),
        pool.query(`
          SELECT
            COUNT(*)::int AS total_scratches,
            COUNT(*) FILTER (WHERE revealed = TRUE)::int AS scratch_revealed,
            COUNT(*) FILTER (WHERE matched_action = 'connected')::int AS scratch_connected
          FROM daily_scratches
        `),
        pool.query(`SELECT COUNT(*)::int AS blind_answers FROM blind_vibe_answers`),
        pool.query(`
          SELECT COUNT(*)::int AS free_now_active
          FROM users
          WHERE free_now_until IS NOT NULL AND free_now_until > NOW() AND is_banned = FALSE
        `),
        pool.query(`
          SELECT
            (SELECT COUNT(*)::int FROM users) AS users,
            (SELECT COUNT(*)::int FROM user_photos) AS user_photos,
            (SELECT COUNT(*)::int FROM likes) AS likes,
            (SELECT COUNT(*)::int FROM chat_threads) AS chat_threads,
            (SELECT COUNT(*)::int FROM messages) AS messages,
            (SELECT COUNT(*)::int FROM vibe_posts) AS vibe_posts,
            (SELECT COUNT(*)::int FROM vibe_messages) AS vibe_messages,
            (SELECT COUNT(*)::int FROM path_crossings) AS path_crossings,
            (SELECT COUNT(*)::int FROM daily_scratches) AS daily_scratches,
            (SELECT COUNT(*)::int FROM blind_vibe_answers) AS blind_vibe_answers,
            (SELECT COUNT(*)::int FROM reports) AS reports,
            (SELECT COUNT(*)::int FROM notifications) AS notifications
        `),
        pool.query(`
          SELECT COALESCE(NULLIF(TRIM(last_location_name), ''), 'İstanbul') AS spot,
                 COALESCE(SUM(crossing_count), 0)::int AS count
          FROM path_crossings
          GROUP BY spot
          ORDER BY count DESC
          LIMIT 8
        `),
        pool.query(`
          SELECT
            ROUND(AVG(EXTRACT(YEAR FROM AGE(CURRENT_DATE, birth_date)))::numeric, 1)::float AS avg_age,
            MIN(EXTRACT(YEAR FROM AGE(CURRENT_DATE, birth_date)))::int AS min_age,
            MAX(EXTRACT(YEAR FROM AGE(CURRENT_DATE, birth_date)))::int AS max_age,
            ROUND(AVG(height) FILTER (WHERE height BETWEEN 120 AND 230)::numeric, 1)::float AS avg_height,
            COUNT(*) FILTER (WHERE COALESCE(TRIM(bio), '') != '')::int AS bio_count
          FROM users
          WHERE is_banned = FALSE AND role != 'admin'
        `),
        pool.query(`
          SELECT
            CASE
              WHEN age_y < 25 THEN '18-24'
              WHEN age_y <= 30 THEN '25-30'
              WHEN age_y <= 40 THEN '31-40'
              ELSE '41+'
            END AS bucket,
            COUNT(*)::int AS count
          FROM (
            SELECT EXTRACT(YEAR FROM AGE(CURRENT_DATE, birth_date))::int AS age_y
            FROM users
            WHERE is_banned = FALSE AND role != 'admin' AND birth_date IS NOT NULL
          ) sub
          GROUP BY bucket
          ORDER BY bucket ASC
        `),
        pool.query(`
          SELECT looking_for AS label, COUNT(*)::int AS count
          FROM user_profiles
          WHERE COALESCE(TRIM(looking_for), '') != ''
          GROUP BY looking_for
          ORDER BY count DESC
          LIMIT 6
        `),
        pool.query(`
          SELECT zodiac_sign AS label, COUNT(*)::int AS count
          FROM user_profiles
          WHERE COALESCE(TRIM(zodiac_sign), '') != ''
          GROUP BY zodiac_sign
          ORDER BY count DESC
          LIMIT 6
        `),
      ]);
      const dbLatencyMs = Date.now() - dbStart;

      const u = usersAgg.rows[0];
      const v = vibesAgg.rows[0];
      const l = likesAgg.rows[0];
      const m = matchesAgg.rows[0];
      const rep = reportsAgg.rows[0];
      const msg = messagesAgg.rows[0];
      const vm = vibeMsgsAgg.rows[0];
      const gen = genderRes.rows[0];
      const cr = crossingsAgg.rows[0];
      const sc = scratchAgg.rows[0];
      const bl = blindAgg.rows[0];
      const fn = freeNowAgg.rows[0];
      const totalLikes = l.total_likes || 0;
      const totalMatches = m.total_matches || 0;
      const totalMessages = msg.total_messages || 0;
      const matchRate =
        totalLikes > 0 ? Math.min(100, Math.round((totalMatches * 200) / totalLikes)) : 0;
      const scratchConversionPercent =
        (sc.scratch_revealed || 0) > 0
          ? Math.min(100, Math.round(((sc.scratch_connected || 0) * 100) / sc.scratch_revealed))
          : 0;
      const avgMessagesPerMatch =
        totalMatches > 0 ? Number((totalMessages / totalMatches).toFixed(1)) : 0;

      res.json({
        overview: {
          totalUsers: u.total_users,
          active24h: u.active_24h,
          active7d: u.active_7d,
          verifiedUsers: u.verified_users,
          bannedUsers: u.banned_users,
          dummyUsers: u.dummy_users,
          realUsers: Math.max(0, u.total_users - u.dummy_users),
          newUsers7d: u.new_7d,
          totalVibes: v.total_vibes,
          activeVibes: v.active_vibes,
          dailyVibes: v.daily_vibes,
          totalLikes,
          totalPasses: l.total_passes || 0,
          totalMatches,
          matchRatePercent: matchRate,
          totalReports: rep.total_reports,
          pendingReports: rep.pending_reports,
          totalMessages,
          messages24h: msg.messages_24h || 0,
          totalVibeMessages: vm.total_vibe_messages || 0,
        },
        featureStats: {
          totalCrossings: cr.total_crossings || 0,
          crossingPairs: cr.crossing_pairs || 0,
          totalScratches: sc.total_scratches || 0,
          scratchRevealed: sc.scratch_revealed || 0,
          scratchConnected: sc.scratch_connected || 0,
          scratchConversionPercent,
          blindAnswersCount: bl.blind_answers || 0,
          freeNowActiveCount: fn.free_now_active || 0,
          completedProfilesCount: u.completed_profiles || 0,
          avgMessagesPerMatch,
        },
        tableCounts: tableCountsRes.rows[0] || {},
        topHotspots: topHotspotsRes.rows,
        demographics: {
          avgAge: demographicsAgg.rows[0]?.avg_age ?? null,
          minAge: demographicsAgg.rows[0]?.min_age ?? null,
          maxAge: demographicsAgg.rows[0]?.max_age ?? null,
          avgHeight: demographicsAgg.rows[0]?.avg_height ?? null,
          bioCount: demographicsAgg.rows[0]?.bio_count ?? 0,
          ageDistribution: ageBucketsRes.rows,
          topLookingFor: topLookingForRes.rows,
          topZodiacs: topZodiacsRes.rows,
        },
        genderSplit: {
          female: gen.female || 0,
          male: gen.male || 0,
          other: gen.other || 0,
        },
        systemHealth: {
          dbLatencyMs,
          uptimeSeconds: Math.round(process.uptime()),
          memoryMb: Math.round(process.memoryUsage().rss / (1024 * 1024)),
          googleOauthReady: Boolean(
            (process.env.GOOGLE_CLIENT_ID || process.env.google_oauth_client_id) &&
              (process.env.GOOGLE_CLIENT_SECRET || process.env.google_oauth_client_secret)
          ),
          cloudinaryReady: Boolean(
            (process.env.CLOUDINARY_CLOUD_NAME || process.env.cloudinary_cloud_name) &&
              (process.env.CLOUDINARY_API_KEY || process.env.cloudinary_api_key)
          ),
          ablyReady: Boolean(process.env.ably_token),
        },
        recentUsers: recentUsersRes.rows,
        districts: districtsRes.rows,
        dailyUsers: dailyUsersRes.rows,
        dailyVibes: dailyVibesRes.rows,
      });
    } catch (e) {
      console.error("[admin/stats] hata:", e);
      res.status(500).json({ error: "İstatistikler alınamadı." });
    }
  });

  // Derin Veri & Özellik Kayıtları (Kesişen Yollar, Kazı Kazan, Kör Vibe)
  router.get("/feature-data", requireAdmin, async (_req, res) => {
    try {
      const [recentCrossingsRes, recentScratchesRes, recentBlindRes] =
        await Promise.all([
          pool.query(`
            SELECT pc.id, pc.crossing_count, pc.last_location_name, pc.last_crossed_at,
                   ua.name AS user_a_name, ua.city AS user_a_city,
                   ub.name AS user_b_name, ub.city AS user_b_city
            FROM path_crossings pc
            JOIN users ua ON ua.id = pc.user_a
            JOIN users ub ON ub.id = pc.user_b
            ORDER BY pc.last_crossed_at DESC
            LIMIT 25
          `),
          pool.query(`
            SELECT ds.id, ds.scratch_date, ds.revealed, ds.matched_action, ds.created_at,
                   u.name AS user_name, t.name AS target_name, t.city AS target_city
            FROM daily_scratches ds
            JOIN users u ON u.id = ds.user_id
            JOIN users t ON t.id = ds.target_user_id
            ORDER BY ds.created_at DESC
            LIMIT 25
          `),
          pool.query(`
            SELECT b.id, b.prompt_key, b.answer_text, b.created_at,
                   u.name AS user_name, u.city AS user_city
            FROM blind_vibe_answers b
            JOIN users u ON u.id = b.user_id
            ORDER BY b.created_at DESC
            LIMIT 25
          `),
        ]);

      res.json({
        recentCrossings: recentCrossingsRes.rows,
        recentScratches: recentScratchesRes.rows,
        recentBlindAnswers: recentBlindRes.rows,
      });
    } catch (e) {
      console.error("[admin/feature-data] hata:", e);
      res.status(500).json({ error: "Özellik verileri alınamadı." });
    }
  });

  // Tüm aktif kullanıcılara resmi Dambull duyuru bildirimi gönder
  router.post("/broadcast", requireAdmin, async (req, res) => {
    try {
      const { message } = req.body as { message?: string };
      const clean = typeof message === "string" ? message.trim() : "";
      if (!clean || clean.length < 3) {
        return res.status(400).json({ error: "Duyuru metni en az 3 karakter olmalıdır." });
      }
      if (clean.length > 240) {
        return res.status(400).json({ error: "Duyuru en fazla 240 karakter olabilir." });
      }
      const targets = await pool.query(
        `SELECT id FROM users WHERE is_banned = FALSE AND is_dummy = FALSE AND role != 'admin'`
      );
      for (const row of targets.rows) {
        await pool.query(
          `INSERT INTO notifications (user_id, actor_id, action) VALUES ($1, $2, $3)`,
          [row.id, req.user!.id, `📢 ${clean}`]
        );
      }
      await logAdminAction({
        adminId: req.user!.id,
        action: "admin.broadcast",
        details: { sentCount: targets.rows.length, preview: clean.slice(0, 80) },
        ip: getClientIp(req),
      });
      res.json({ ok: true, sentCount: targets.rows.length });
    } catch (e) {
      console.error("[admin/broadcast] hata:", e);
      res.status(500).json({ error: "Duyuru gönderilemedi." });
    }
  });

  // Kullanıcı Listeleme, Arama, Filtreleme
  router.get("/users", requireAdmin, async (req, res) => {
    try {
      const search = String(req.query.search || "").trim();
      const filter = String(req.query.filter || "all").toLowerCase();
      const limit = Math.min(100, Math.max(10, Number(req.query.limit) || 50));
      const offset = Math.max(0, Number(req.query.offset) || 0);

      const where: string[] = [];
      const params: unknown[] = [];

      if (search) {
        params.push(`%${search}%`);
        const idx = params.length;
        where.push(`(u.name ILIKE $${idx} OR u.email ILIKE $${idx} OR u.city ILIKE $${idx})`);
      }

      if (filter === "verified") where.push(`u.is_verified = TRUE`);
      else if (filter === "banned") where.push(`u.is_banned = TRUE`);
      else if (filter === "new") where.push(`u.created_at >= NOW() - INTERVAL '7 days'`);
      else if (filter === "dummy") where.push(`(u.is_dummy = TRUE OR u.google_id LIKE 'seed_user_%')`);
      else if (filter === "real") where.push(`(u.is_dummy = FALSE AND u.google_id NOT LIKE 'seed_user_%')`);
      else if (filter === "admin") where.push(`u.role = 'admin'`);

      const whereSql = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";

      const countRes = await pool.query(`SELECT COUNT(*)::int AS total FROM users u ${whereSql}`, params);

      params.push(limit, offset);
      const listRes = await pool.query(
        `SELECT u.id, u.name, u.email, u.avatar_url, u.city, u.gender, u.bio, u.birth_date, u.height,
                u.role, u.is_verified, u.is_banned, u.ban_reason, u.is_dummy, u.show_on_map,
                u.last_active_at, u.created_at,
                (SELECT COUNT(*)::int FROM vibe_posts vp WHERE vp.user_id = u.id) AS vibe_count,
                (SELECT COUNT(*)::int FROM reports rp WHERE rp.target_user_id = u.id) AS report_count
         FROM users u
         ${whereSql}
         ORDER BY u.created_at DESC
         LIMIT $${params.length - 1} OFFSET $${params.length}`,
        params
      );

      res.json({
        total: countRes.rows[0].total,
        users: listRes.rows,
      });
    } catch (e) {
      console.error("[admin/users] hata:", e);
      res.status(500).json({ error: "Kullanıcılar listelenemedi." });
    }
  });

  // Tek kullanıcı detayı
  router.get("/users/:id", requireAdmin, async (req, res) => {
    try {
      const id = String(req.params.id || "");
      if (!isValidUuid(id)) return res.status(400).json({ error: "Geçersiz kullanıcı kimliği." });
      const uRes = await pool.query(
        `SELECT u.*, p.looking_for, p.live_vibe, p.personality_type, p.languages, p.lifestyle_tags,
                (SELECT COALESCE(json_agg(url ORDER BY order_index ASC), '[]'::json) FROM user_photos WHERE user_id = u.id) AS photos
         FROM users u
         LEFT JOIN user_profiles p ON p.user_id = u.id
         WHERE u.id = $1`,
        [id]
      );
      if (!uRes.rows[0]) return res.status(404).json({ error: "Kullanıcı bulunamadı." });
      const { password_hash: _ph, token_version: _tv, ...safeUser } = uRes.rows[0];
      res.json(safeUser);
    } catch (e) {
      console.error("[admin/users/:id] hata:", e);
      res.status(500).json({ error: "Kullanıcı detayı alınamadı." });
    }
  });

  // Kullanıcı düzenleme / Verified / Ban / Role
  router.patch("/users/:id", requireAdmin, async (req, res) => {
    try {
      const id = String(req.params.id || "");
      if (!isValidUuid(id)) return res.status(400).json({ error: "Geçersiz kullanıcı kimliği." });
      const b = req.body as Record<string, unknown>;
      const allowed = [
        "name",
        "city",
        "bio",
        "gender",
        "height",
        "is_verified",
        "is_banned",
        "ban_reason",
        "show_on_map",
      ] as const;

      if (id === req.user!.id && b.is_banned === true) {
        return res.status(400).json({ error: "Kendi yönetici hesabınızı askıya alamazsınız." });
      }
      if ("role" in b) {
        const targetCheck = await pool.query(`SELECT email FROM users WHERE id = $1`, [id]);
        if (b.role === "admin" && !isOwnerAdminEmail(targetCheck.rows[0]?.email)) {
          return res.status(403).json({
            error: "Yönetici yetkisi yalnızca kurucu Google hesabına aittir.",
          });
        }
      }

      if ("height" in b && b.height != null) {
        const h = Number(b.height);
        if (!Number.isFinite(h) || h < 120 || h > 240) {
          return res.status(400).json({ error: "Boy 120 ile 240 cm arasında olmalıdır." });
        }
        b.height = Math.round(h);
      }
      if ("name" in b && typeof b.name === "string") b.name = b.name.trim().slice(0, 80);
      if ("city" in b && typeof b.city === "string") b.city = b.city.trim().slice(0, 100);
      if ("bio" in b && typeof b.bio === "string") b.bio = b.bio.trim().slice(0, 600);
      if ("gender" in b && typeof b.gender === "string") b.gender = b.gender.trim().slice(0, 30);
      if ("ban_reason" in b && typeof b.ban_reason === "string") {
        b.ban_reason = b.ban_reason.trim().slice(0, 300);
      }

      const sets: string[] = [];
      const vals: unknown[] = [];
      const changedKeys: string[] = [];
      let i = 1;
      for (const key of allowed) {
        if (key in b) {
          sets.push(`${key} = $${i++}`);
          vals.push(b[key]);
          changedKeys.push(key);
        }
      }
      if (sets.length === 0) {
        return res.status(400).json({ error: "Güncellenecek alan belirtilmedi." });
      }

      // Kullanıcı askıya alındığında mevcut tüm JWT'leri anında iptal et
      if (b.is_banned === true) {
        sets.push(`token_version = token_version + 1`);
      }

      sets.push(`updated_at = NOW()`);
      vals.push(id);
      const r = await pool.query(
        `UPDATE users SET ${sets.join(", ")} WHERE id = $${i} RETURNING *`,
        vals
      );
      if (!r.rows[0]) return res.status(404).json({ error: "Kullanıcı bulunamadı." });
      await logAdminAction({
        adminId: req.user!.id,
        action: b.is_banned === true ? "admin.user.ban" : "admin.user.update",
        targetId: id,
        details: { changedKeys, is_banned: b.is_banned ?? undefined, is_verified: b.is_verified ?? undefined },
        ip: getClientIp(req),
      });
      const { password_hash: _ph, token_version: _tv, ...safeUser } = r.rows[0];
      res.json(safeUser);
    } catch (e) {
      console.error("[admin/users PATCH] hata:", e);
      res.status(500).json({ error: "Kullanıcı güncellenemedi." });
    }
  });

  // Kullanıcı kalıcı silme (fotoğraf depolama temizliği + KVKK/GDPR uyumu)
  router.delete("/users/:id", requireAdmin, async (req, res) => {
    try {
      const id = String(req.params.id || "");
      if (!isValidUuid(id)) return res.status(400).json({ error: "Geçersiz kullanıcı kimliği." });
      if (id === req.user!.id) {
        return res.status(400).json({ error: "Kendi yönetici hesabınızı silemezsiniz." });
      }
      const exist = await pool.query(`SELECT id FROM users WHERE id = $1`, [id]);
      if (!exist.rows[0]) return res.status(404).json({ error: "Kullanıcı bulunamadı." });

      await deleteUserStoredPhotos(id);
      await pool.query(`DELETE FROM users WHERE id = $1`, [id]);

      await logAdminAction({
        adminId: req.user!.id,
        action: "admin.user.delete",
        targetId: id,
        ip: getClientIp(req),
      });
      res.json({ ok: true, id });
    } catch (e) {
      console.error("[admin/users DELETE] hata:", e);
      res.status(500).json({ error: "Kullanıcı silinemedi." });
    }
  });

  // Dummy kullanıcıları yenile / ekle
  router.post("/dummy/seed", requireAdmin, async (req, res) => {
    try {
      const result = await seedDummyData();
      await logAdminAction({
        adminId: req.user!.id,
        action: "admin.dummy.seed",
        ip: getClientIp(req),
      });
      res.json({ ok: true, ...result });
    } catch (e) {
      console.error("[admin/dummy/seed] hata:", e);
      res.status(500).json({ error: "Dummy veriler yüklenemedi." });
    }
  });

  // Dummy kullanıcıları temizle
  router.delete("/dummy/clear", requireAdmin, async (req, res) => {
    try {
      const result = await clearDummyData();
      await logAdminAction({
        adminId: req.user!.id,
        action: "admin.dummy.clear",
        ip: getClientIp(req),
      });
      res.json({ ok: true, ...result });
    } catch (e) {
      console.error("[admin/dummy/clear] hata:", e);
      res.status(500).json({ error: "Dummy veriler temizlenemedi." });
    }
  });

  // Vibe & İçerik Moderasyonu
  router.get("/vibes", requireAdmin, async (req, res) => {
    try {
      const search = String(req.query.search || "").trim();
      const status = String(req.query.status || "all").toLowerCase();
      const where: string[] = [];
      const params: unknown[] = [];

      if (search) {
        params.push(`%${search}%`);
        const idx = params.length;
        where.push(`(p.title ILIKE $${idx} OR p.location_tag ILIKE $${idx} OR u.name ILIKE $${idx})`);
      }
      if (status === "active") {
        where.push(`p.is_active = TRUE AND (p.expires_at IS NULL OR p.expires_at > NOW())`);
      } else if (status === "expired") {
        where.push(`(p.is_active = FALSE OR (p.expires_at IS NOT NULL AND p.expires_at <= NOW()))`);
      }

      const whereSql = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";
      const r = await pool.query(
        `SELECT p.*, u.name AS author_name, u.avatar_url AS author_avatar, u.city AS author_city,
                u.is_verified AS author_verified, u.is_banned AS author_banned
         FROM vibe_posts p
         JOIN users u ON u.id = p.user_id
         ${whereSql}
         ORDER BY p.created_at DESC
         LIMIT 100`,
        params
      );
      res.json(r.rows);
    } catch (e) {
      console.error("[admin/vibes] hata:", e);
      res.status(500).json({ error: "Vibe listesi alınamadı." });
    }
  });

  router.delete("/vibes/:id", requireAdmin, async (req, res) => {
    try {
      const id = String(req.params.id || "");
      if (!isValidUuid(id)) return res.status(400).json({ error: "Geçersiz vibe kimliği." });
      const del = await pool.query(`DELETE FROM vibe_posts WHERE id = $1 RETURNING id`, [id]);
      if (!del.rows[0]) return res.status(404).json({ error: "Vibe bulunamadı." });
      await logAdminAction({
        adminId: req.user!.id,
        action: "admin.vibe.delete",
        targetId: id,
        ip: getClientIp(req),
      });
      res.json({ ok: true, id });
    } catch (e) {
      console.error("[admin/vibes DELETE] hata:", e);
      res.status(500).json({ error: "Vibe silinemedi." });
    }
  });

  // Şikayetler (Reports)
  router.get("/reports", requireAdmin, async (req, res) => {
    try {
      const status = String(req.query.status || "all").toLowerCase();
      const params: unknown[] = [];
      let whereSql = "";
      if (status !== "all") {
        params.push(status);
        whereSql = `WHERE r.status = $1`;
      }

      const r = await pool.query(
        `SELECT r.*,
                rep.name AS reporter_name, rep.avatar_url AS reporter_avatar,
                tgt.name AS target_name, tgt.avatar_url AS target_avatar,
                tgt.is_banned AS target_banned, tgt.city AS target_city,
                vp.title AS vibe_title
         FROM reports r
         LEFT JOIN users rep ON rep.id = r.reporter_id
         LEFT JOIN users tgt ON tgt.id = r.target_user_id
         LEFT JOIN vibe_posts vp ON vp.id = r.vibe_post_id
         ${whereSql}
         ORDER BY CASE WHEN r.status = 'pending' THEN 0 ELSE 1 END, r.created_at DESC
         LIMIT 100`,
        params
      );
      res.json(r.rows);
    } catch (e) {
      console.error("[admin/reports] hata:", e);
      res.status(500).json({ error: "Şikayetler alınamadı." });
    }
  });

  router.patch("/reports/:id", requireAdmin, async (req, res) => {
    try {
      const id = String(req.params.id || "");
      if (!isValidUuid(id)) return res.status(400).json({ error: "Geçersiz şikayet kimliği." });
      const { status, admin_note, ban_target, delete_vibe } = req.body as {
        status?: "pending" | "reviewed" | "resolved" | "dismissed";
        admin_note?: string;
        ban_target?: boolean;
        delete_vibe?: boolean;
      };

      if (status !== undefined && (typeof status !== "string" || !VALID_REPORT_STATUSES.has(status))) {
        return res.status(400).json({ error: "Geçersiz şikayet durumu." });
      }
      const cleanNote =
        typeof admin_note === "string" ? admin_note.trim().slice(0, 500) : null;

      const existing = await pool.query(`SELECT * FROM reports WHERE id = $1`, [id]);
      if (!existing.rows[0]) return res.status(404).json({ error: "Şikayet bulunamadı." });
      const report = existing.rows[0];

      if (ban_target && report.target_user_id && report.target_user_id !== req.user!.id) {
        await pool.query(
          `UPDATE users
           SET is_banned = TRUE,
               ban_reason = $1,
               token_version = token_version + 1,
               updated_at = NOW()
           WHERE id = $2`,
          [cleanNote || report.reason || "Moderasyon ihlali", report.target_user_id]
        );
      }

      if (delete_vibe && report.vibe_post_id) {
        await pool.query(`DELETE FROM vibe_posts WHERE id = $1`, [report.vibe_post_id]);
      }

      const nextStatus = status || "resolved";
      const upd = await pool.query(
        `UPDATE reports
         SET status = $1,
             admin_note = COALESCE($2, admin_note),
             resolved_at = CASE WHEN $1 IN ('resolved', 'dismissed') THEN NOW() ELSE resolved_at END
         WHERE id = $3
         RETURNING *`,
        [nextStatus, cleanNote, id]
      );
      await logAdminAction({
        adminId: req.user!.id,
        action: "admin.report.update",
        targetId: id,
        details: {
          status: nextStatus,
          ban_target: Boolean(ban_target),
          delete_vibe: Boolean(delete_vibe),
          target_user_id: report.target_user_id,
        },
        ip: getClientIp(req),
      });
      res.json({ ok: true, report: upd.rows[0] });
    } catch (e) {
      console.error("[admin/reports PATCH] hata:", e);
      res.status(500).json({ error: "Şikayet güncellenemedi." });
    }
  });

  // Uygulama Ayarları (Dinamik Kontrol Merkezi)
  router.get("/settings", requireAdmin, async (_req, res) => {
    try {
      const settings = await getAppSettings();
      res.json(settings);
    } catch (e) {
      console.error("[admin/settings GET] hata:", e);
      res.status(500).json({ error: "Ayarlar alınamadı." });
    }
  });

  router.patch("/settings", requireAdmin, async (req, res) => {
    try {
      const body = req.body as Record<string, unknown>;
      const validKeys = Object.keys(DEFAULT_APP_SETTINGS);

      for (const key of validKeys) {
        if (key in body) {
          let val = body[key];
          if (key === "default_map_zoom") {
            const num = Number(val);
            if (!Number.isFinite(num) || num < 8 || num > 17) {
              return res.status(400).json({ error: "Harita zoom seviyesi 8 ile 17 arasında olmalıdır." });
            }
            val = Number(num.toFixed(1));
          } else if (key === "max_discovery_distance_km") {
            const num = Number(val);
            if (!Number.isFinite(num) || num < 5 || num > 500) {
              return res.status(400).json({ error: "Maksimum keşif mesafesi 5-500 km arasında olmalıdır." });
            }
            val = Math.round(num);
          } else if (key === "vibe_ttl_hours") {
            const num = Number(val);
            if (!Number.isFinite(num) || num < 1 || num > 168) {
              return res.status(400).json({ error: "Vibe geçerlilik süresi 1-168 saat arasında olmalıdır." });
            }
            val = Math.round(num);
          } else if (key === "maintenance_mode" || key === "allow_new_signups") {
            val = Boolean(val);
          }

          await pool.query(
            `INSERT INTO app_settings (key, value, updated_at)
             VALUES ($1, $2::jsonb, NOW())
             ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
            [key, JSON.stringify(val)]
          );
        }
      }

      const updated = await getAppSettings();
      await logAdminAction({
        adminId: req.user!.id,
        action: "admin.settings.update",
        details: { updatedKeys: validKeys.filter((k) => k in body) },
        ip: getClientIp(req),
      });
      res.json({ ok: true, settings: updated });
    } catch (e) {
      console.error("[admin/settings PATCH] hata:", e);
      res.status(500).json({ error: "Ayarlar kaydedilemedi." });
    }
  });

  // Kullanıcı Mesajlaşmaları (Şifresiz Sohbet İzleme & Arama — Moderasyon)
  router.get("/messages", requireAdmin, async (req, res) => {
    try {
      const search = String(req.query.search || "").trim();
      const params: unknown[] = [];
      let searchWhere = "";
      if (search) {
        params.push(`%${search}%`);
        searchWhere = `
          WHERE (
            ua.name ILIKE $1 OR ua.email ILIKE $1
            OR ub.name ILIKE $1 OR ub.email ILIKE $1
            OR EXISTS (SELECT 1 FROM messages ms WHERE ms.thread_id = ct.id AND ms.body ILIKE $1)
          )
        `;
      }

      const r = await pool.query(
        `SELECT ct.id, ct.created_at,
                ua.id AS user_a_id, ua.name AS user_a_name, ua.email AS user_a_email, ua.avatar_url AS user_a_avatar, ua.city AS user_a_city,
                ub.id AS user_b_id, ub.name AS user_b_name, ub.email AS user_b_email, ub.avatar_url AS user_b_avatar, ub.city AS user_b_city,
                (SELECT COUNT(*)::int FROM messages m WHERE m.thread_id = ct.id) AS message_count,
                lm.body AS last_message,
                lm.created_at AS last_message_at
         FROM chat_threads ct
         JOIN users ua ON ua.id = ct.user_a
         JOIN users ub ON ub.id = ct.user_b
         LEFT JOIN LATERAL (
           SELECT body, created_at FROM messages WHERE thread_id = ct.id ORDER BY created_at DESC LIMIT 1
         ) lm ON TRUE
         ${searchWhere}
         ORDER BY COALESCE(lm.created_at, ct.created_at) DESC
         LIMIT 80`,
        params
      );

      await logAdminAction({
        adminId: req.user!.id,
        action: "admin.messages.list",
        details: { search: search ? search.slice(0, 80) : null, count: r.rows.length },
        ip: getClientIp(req),
      });

      res.json(r.rows);
    } catch (e) {
      console.error("[admin/messages GET] hata:", e);
      res.status(500).json({ error: "Sohbetler alınamadı." });
    }
  });

  router.get("/messages/:threadId", requireAdmin, async (req, res) => {
    try {
      const threadId = String(req.params.threadId || "");
      if (!isValidUuid(threadId)) return res.status(400).json({ error: "Geçersiz sohbet kimliği." });
      const [threadRes, msgsRes] = await Promise.all([
        pool.query(
          `SELECT ct.id, ct.created_at, ct.closed_at,
                  ua.id AS user_a_id, ua.name AS user_a_name, ua.email AS user_a_email, ua.avatar_url AS user_a_avatar,
                  ub.id AS user_b_id, ub.name AS user_b_name, ub.email AS user_b_email, ub.avatar_url AS user_b_avatar
           FROM chat_threads ct
           JOIN users ua ON ua.id = ct.user_a
           JOIN users ub ON ub.id = ct.user_b
           WHERE ct.id = $1`,
          [threadId]
        ),
        pool.query(
          `SELECT m.id, m.thread_id, m.sender_id, m.body, m.created_at, m.read_at,
                  u.name AS sender_name, u.avatar_url AS sender_avatar
           FROM messages m
           LEFT JOIN users u ON u.id = m.sender_id
           WHERE m.thread_id = $1
           ORDER BY m.created_at ASC
           LIMIT 300`,
          [threadId]
        ),
      ]);

      if (!threadRes.rows[0]) {
        return res.status(404).json({ error: "Sohbet bulunamadı." });
      }
      await logAdminAction({
        adminId: req.user!.id,
        action: "admin.messages.view",
        targetId: threadId,
        ip: getClientIp(req),
      });
      res.json({
        thread: threadRes.rows[0],
        messages: msgsRes.rows,
      });
    } catch (e) {
      console.error("[admin/messages/:threadId GET] hata:", e);
      res.status(500).json({ error: "Mesaj detayları alınamadı." });
    }
  });

  router.delete("/messages/:messageId", requireAdmin, async (req, res) => {
    try {
      const messageId = String(req.params.messageId || "");
      if (!isValidUuid(messageId)) return res.status(400).json({ error: "Geçersiz mesaj kimliği." });
      const del = await pool.query(`DELETE FROM messages WHERE id = $1 RETURNING id`, [messageId]);
      if (!del.rows[0]) return res.status(404).json({ error: "Mesaj bulunamadı." });
      await logAdminAction({
        adminId: req.user!.id,
        action: "admin.message.delete",
        targetId: messageId,
        ip: getClientIp(req),
      });
      res.json({ ok: true });
    } catch (e) {
      console.error("[admin/messages DELETE] hata:", e);
      res.status(500).json({ error: "Mesaj silinemedi." });
    }
  });

  router.get("/audit-logs", requireAdmin, async (_req, res) => {
    try {
      const r = await pool.query(
        `SELECT l.id, l.admin_id, l.action, l.target_id, l.details, l.ip, l.created_at,
                u.name AS admin_name, u.email AS admin_email
         FROM admin_audit_logs l
         LEFT JOIN users u ON u.id = l.admin_id
         ORDER BY l.created_at DESC
         LIMIT 100`
      );
      res.json(r.rows);
    } catch (e) {
      console.error("[admin/audit-logs GET] hata:", e);
      res.status(500).json({ error: "Denetim kayıtları alınamadı." });
    }
  });

  return router;
}
