import { Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Location from "expo-location";
import * as TaskManager from "expo-task-manager";
import { API_BASE } from "../api";
import { getToken } from "../auth";

export const CROSSED_PATHS_LOCATION_TASK = "dambull-crossed-paths-bg-location";

const OPT_IN_KEY = "dambul_bg_crossings_opt_in";
const LAST_SENT_KEY = "dambul_bg_crossings_last_sent";

// Pil dostu arka plan takip eşikleri: saniyede bir değil, mesafe ve zaman aralığı tabanlı
const MIN_DISTANCE_METERS = 150;
const DEFERRED_INTERVAL_MS = 5 * 60 * 1000; // 5 dakika
const ANDROID_TIME_INTERVAL_MS = 2 * 60 * 1000; // 2 dakika
const CLIENT_THROTTLE_MS = 90 * 1000; // Ağ çağrısı koruması
const MAX_ACCEPTABLE_ACCURACY_M = 150;

type LastSentState = {
  lat: number;
  lng: number;
  ts: number;
};

function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// TaskManager.defineTask native ortamda mutlaka kök (global) kapsamda tanımlanmalıdır.
if (Platform.OS !== "web") {
  try {
    if (!TaskManager.isTaskDefined(CROSSED_PATHS_LOCATION_TASK)) {
      TaskManager.defineTask(CROSSED_PATHS_LOCATION_TASK, async ({ data, error }) => {
        if (error) {
          console.warn("[bg-location] Task hatası:", error.message);
          return;
        }
        const payload = data as { locations?: Location.LocationObject[] } | undefined;
        const locations = payload?.locations;
        if (!Array.isArray(locations) || locations.length === 0) return;

        const token = await getToken();
        if (!token) return;

        // Düşük doğruluklu veya geçersiz koordinatları ele
        const validPoints = locations
          .filter((loc) => {
            const lat = loc?.coords?.latitude;
            const lng = loc?.coords?.longitude;
            const acc = loc?.coords?.accuracy;
            if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
            if (acc != null && acc > MAX_ACCEPTABLE_ACCURACY_M) return false;
            return true;
          })
          .map((loc) => ({
            lat: loc.coords.latitude,
            lng: loc.coords.longitude,
            accuracy: loc.coords.accuracy ?? undefined,
            timestamp: new Date(loc.timestamp || Date.now()).toISOString(),
          }));

        if (validPoints.length === 0) return;

        const latest = validPoints[validPoints.length - 1];
        const now = Date.now();

        // Pil ve bant genişliği için son gönderimden çok kısa süre / kısa mesafe geçtiyse atla
        try {
          const rawLast = await AsyncStorage.getItem(LAST_SENT_KEY);
          if (rawLast) {
            const last = JSON.parse(rawLast) as LastSentState;
            const elapsed = now - (last.ts || 0);
            const moved = haversineMeters(last.lat, last.lng, latest.lat, latest.lng);
            if (elapsed < CLIENT_THROTTLE_MS && moved < MIN_DISTANCE_METERS * 0.75) {
              return;
            }
          }
        } catch {
          /* ignore storage read error */
        }

        try {
          const res = await fetch(`${API_BASE}/api/location/ping`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              lat: latest.lat,
              lng: latest.lng,
              accuracy: latest.accuracy,
              timestamp: latest.timestamp,
              points: validPoints.slice(-15),
            }),
          });
          if (res.ok) {
            await AsyncStorage.setItem(
              LAST_SENT_KEY,
              JSON.stringify({ lat: latest.lat, lng: latest.lng, ts: now } satisfies LastSentState)
            );
          }
        } catch (err) {
          console.warn("[bg-location] Ağ gönderim hatası:", err);
        }
      });
    }
  } catch (err) {
    console.warn("[bg-location] Task tanımlama uyarısı:", err);
  }
}

export type BackgroundTrackingStatus = {
  supported: boolean;
  foregroundGranted: boolean;
  backgroundGranted: boolean;
  isRunning: boolean;
  optedIn: boolean;
};

export async function getBackgroundTrackingStatus(): Promise<BackgroundTrackingStatus> {
  if (Platform.OS === "web") {
    return {
      supported: false,
      foregroundGranted: false,
      backgroundGranted: false,
      isRunning: false,
      optedIn: false,
    };
  }
  try {
    const [fg, bg, running, optRaw] = await Promise.all([
      Location.getForegroundPermissionsAsync(),
      Location.getBackgroundPermissionsAsync(),
      Location.hasStartedLocationUpdatesAsync(CROSSED_PATHS_LOCATION_TASK).catch(() => false),
      AsyncStorage.getItem(OPT_IN_KEY).catch(() => null),
    ]);
    return {
      supported: true,
      foregroundGranted: fg.status === "granted",
      backgroundGranted: bg.status === "granted",
      isRunning: Boolean(running),
      optedIn: optRaw === "1",
    };
  } catch {
    return {
      supported: false,
      foregroundGranted: false,
      backgroundGranted: false,
      isRunning: false,
      optedIn: false,
    };
  }
}

export type StartTrackingResult =
  | { ok: true; alreadyRunning: boolean }
  | { ok: false; reason: "web_unsupported" | "foreground_denied" | "background_denied" | "error"; message?: string };

export async function startCrossedPathsBackgroundTracking(opts?: {
  requestPermissions?: boolean;
}): Promise<StartTrackingResult> {
  if (Platform.OS === "web") {
    return { ok: false, reason: "web_unsupported" };
  }

  try {
    const request = opts?.requestPermissions !== false;

    const fg = request
      ? await Location.requestForegroundPermissionsAsync()
      : await Location.getForegroundPermissionsAsync();
    if (fg.status !== "granted") {
      return { ok: false, reason: "foreground_denied" };
    }

    const bg = request
      ? await Location.requestBackgroundPermissionsAsync()
      : await Location.getBackgroundPermissionsAsync();
    if (bg.status !== "granted") {
      return { ok: false, reason: "background_denied" };
    }

    const already = await Location.hasStartedLocationUpdatesAsync(CROSSED_PATHS_LOCATION_TASK).catch(
      () => false
    );
    if (already) {
      await AsyncStorage.setItem(OPT_IN_KEY, "1").catch(() => undefined);
      return { ok: true, alreadyRunning: true };
    }

    await Location.startLocationUpdatesAsync(CROSSED_PATHS_LOCATION_TASK, {
      accuracy: Location.Accuracy.Balanced,
      distanceInterval: MIN_DISTANCE_METERS,
      timeInterval: ANDROID_TIME_INTERVAL_MS,
      deferredUpdatesInterval: DEFERRED_INTERVAL_MS,
      deferredUpdatesDistance: MIN_DISTANCE_METERS,
      pausesUpdatesAutomatically: true,
      activityType: Location.ActivityType.Other,
      showsBackgroundLocationIndicator: false,
      foregroundService: {
        notificationTitle: "Dambull · Kesişen Yollar",
        notificationBody: "Yollarının kesiştiği kişiler pil dostu modda tespit ediliyor.",
        notificationColor: "#FF007F",
      },
    });

    await AsyncStorage.setItem(OPT_IN_KEY, "1").catch(() => undefined);
    return { ok: true, alreadyRunning: false };
  } catch (err) {
    return {
      ok: false,
      reason: "error",
      message: err instanceof Error ? err.message : "Arka plan konum takibi başlatılamadı.",
    };
  }
}

export async function stopCrossedPathsBackgroundTracking(): Promise<void> {
  if (Platform.OS === "web") return;
  try {
    await AsyncStorage.setItem(OPT_IN_KEY, "0").catch(() => undefined);
    const running = await Location.hasStartedLocationUpdatesAsync(CROSSED_PATHS_LOCATION_TASK).catch(
      () => false
    );
    if (running) {
      await Location.stopLocationUpdatesAsync(CROSSED_PATHS_LOCATION_TASK);
    }
  } catch {
    /* ignore */
  }
}

export async function ensureCrossedPathsTrackingIfPermitted(): Promise<void> {
  if (Platform.OS === "web") return;
  try {
    const status = await getBackgroundTrackingStatus();
    if (status.optedIn && status.foregroundGranted && status.backgroundGranted && !status.isRunning) {
      await startCrossedPathsBackgroundTracking({ requestPermissions: false });
    }
  } catch {
    /* ignore */
  }
}
