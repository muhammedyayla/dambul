import { Platform } from "react-native";
import Constants from "expo-constants";
import { getToken } from "./auth";

function isHttpsUrl(url: string): boolean {
  try {
    return new URL(url).protocol === "https:";
  } catch {
    return false;
  }
}

function getDefaultApiBase(): string {
  const configuredApiBase = process.env.EXPO_PUBLIC_API_URL?.trim();
  if (configuredApiBase) {
    const normalized = configuredApiBase.replace(/\/+$/, "");
    if (!__DEV__ && !isHttpsUrl(normalized)) {
      console.error(
        "[Dambull] Release build requires an https:// EXPO_PUBLIC_API_URL. Refusing cleartext HTTP base URL."
      );
      return "";
    }
    return normalized;
  }

  if (Platform.OS === "web") {
    if (__DEV__) {
      if (typeof window !== "undefined") {
        const host = window.location.hostname;
        if (host === "localhost" || host === "127.0.0.1") {
          return `http://${host}:3001`;
        }
      }
      return "http://localhost:3001";
    }
    return "";
  }

  if (!__DEV__) {
    console.error(
      "[Dambull] Release build requires an https:// EXPO_PUBLIC_API_URL. Refusing cleartext HTTP fallback IP."
    );
    return "";
  }

  const debuggerHost =
    Constants.expoConfig?.hostUri ||
    (Constants as any).expoGoConfig?.debuggerHost ||
    (Constants as any).manifest2?.extra?.expoGo?.debuggerHost;
  const ip = debuggerHost ? debuggerHost.split(":")[0] : "10.0.3.107";

  return `http://${ip}:3001`;
}

export let API_BASE = getDefaultApiBase();

export function setApiBase(url: string) {
  const normalized = url.trim().replace(/\/+$/, "");
  if (!__DEV__ && normalized && !isHttpsUrl(normalized)) {
    console.error(
      "[Dambull] Refusing insecure non-HTTPS API_BASE in release build."
    );
    return;
  }
  API_BASE = normalized;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

async function parseErrorResponse(res: Response): Promise<ApiError> {
  const raw = await res.text().catch(() => "");
  let message = "";
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as { error?: string; message?: string };
      message = parsed.error || parsed.message || raw;
    } catch {
      message = raw;
    }
  }
  if (!message) {
    if (res.status === 401) message = "Oturumunuz sona erdi. Lütfen tekrar giriş yapın.";
    else if (res.status === 403) message = "Bu işlem için yetkiniz bulunmuyor.";
    else if (res.status === 404) message = "İstenen kayıt bulunamadı.";
    else message = `Sunucu hatası (${res.status})`;
  }
  return new ApiError(message, res.status);
}

export async function apiFetch(path: string, init?: RequestInit): Promise<Response> {
  if (!__DEV__) {
    if (Platform.OS !== "web") {
      if (!API_BASE || !isHttpsUrl(API_BASE)) {
        throw new ApiError(
          "Güvenli sunucu bağlantısı (HTTPS EXPO_PUBLIC_API_URL) yapılandırılmamış.",
          0
        );
      }
    } else if (API_BASE && !isHttpsUrl(API_BASE)) {
      throw new ApiError(
        "Güvenli sunucu bağlantısı (HTTPS) gereklidir.",
        0
      );
    }
  }

  const headers = new Headers(init?.headers);

  // Attach JWT token for both mobile & web auth
  const token = await getToken();
  if (token && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  if (init?.body && !(init.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  return fetch(`${API_BASE}${path}`, {
    ...init,
    credentials: "include",
    headers,
  });
}

export async function apiGet<T>(path: string, init?: { signal?: AbortSignal }): Promise<T> {
  const res = await apiFetch(path, init?.signal ? { signal: init.signal } : undefined);
  if (!res.ok) throw await parseErrorResponse(res);
  return res.json() as Promise<T>;
}

export async function apiPost<T>(path: string, body?: unknown): Promise<T> {
  const res = await apiFetch(path, {
    method: "POST",
    body: body instanceof FormData ? body : body != null ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw await parseErrorResponse(res);
  return res.json() as Promise<T>;
}

export async function apiPatch<T>(path: string, body: unknown): Promise<T> {
  const res = await apiFetch(path, { method: "PATCH", body: JSON.stringify(body) });
  if (!res.ok) throw await parseErrorResponse(res);
  return res.json() as Promise<T>;
}

export async function apiDelete<T>(path: string): Promise<T> {
  const res = await apiFetch(path, { method: "DELETE" });
  if (!res.ok) throw await parseErrorResponse(res);
  return res.json() as Promise<T>;
}
