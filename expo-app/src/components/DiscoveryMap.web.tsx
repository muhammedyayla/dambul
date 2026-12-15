import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";
import { View, StyleSheet } from "react-native";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { API_BASE } from "../api";
import {
  clusterPoints,
  deltaToZoom,
  filterByBounds,
  type MapBounds,
} from "../lib/mapCluster";
import { optimizeImageUrl } from "../lib/imageUrl";
import {
  MapFlightOverlay,
  computeFlightBearingDeg,
  haversineKmMap,
  type FlightOverlayState,
} from "./MapFlightOverlay";
import { AppLoader } from "./AppLoader";
import type {
  DiscoveryMapHandle,
  DiscoveryMapProps,
  MapCrossing,
  MapVibe,
} from "./DiscoveryMap.types";

const CARTO_DARK_TILES =
  "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png";

function escapeHtml(text: string): string {
  return String(text ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function safeImageUrl(raw: string | null | undefined): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || /[\u0000-\u001f\u007f\\]/.test(trimmed)) return null;

  let candidate = trimmed;
  if (candidate.startsWith("/uploads/")) {
    if (candidate.startsWith("//") || candidate.includes("..")) return null;
    if (!API_BASE) {
      return candidate;
    }
    candidate = `${API_BASE.replace(/\/+$/, "")}${candidate}`;
  }

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === "https:") {
      return parsed.href;
    }
    if (__DEV__ && parsed.protocol === "http:") {
      const host = parsed.hostname.toLowerCase();
      if (host === "localhost" || host === "127.0.0.1") {
        return parsed.href;
      }
      if (API_BASE) {
        try {
          const apiOrigin = new URL(API_BASE).origin;
          if (parsed.origin === apiOrigin && parsed.pathname.startsWith("/uploads/")) {
            return parsed.href;
          }
        } catch {
          /* ignore invalid API_BASE */
        }
      }
    }
  } catch {
    return null;
  }
  return null;
}

function getEmojiForVibe(vibe: MapVibe): string {
  if (vibe.emoji && vibe.emoji.trim()) return vibe.emoji.trim();
  const map: Record<string, string> = {
    coffee: "☕",
    music: "🎸",
    sport: "🏃",
    art: "🎨",
    food: "🍽️",
    beach: "🌊",
    nightlife: "🌙",
    party: "🎉",
    chat: "💬",
  };
  return (vibe.category && map[vibe.category]) || "🔥";
}

function injectMapStylesOnce() {
  if (typeof document === "undefined") return;
  if (document.getElementById("dambul-leaflet-styles")) return;
  const style = document.createElement("style");
  style.id = "dambul-leaflet-styles";
  style.textContent = `
    .leaflet-container { background: #09090b !important; font-family: system-ui, -apple-system, sans-serif; }
    .leaflet-control-attribution, .leaflet-control-zoom { display: none !important; }
    .dm-leaflet-icon { background: transparent !important; border: none !important; }
    @keyframes dmCrossPulse {
      0% { transform: scale(0.92); box-shadow: 0 0 0 0 rgba(255, 0, 127, 0.65); }
      70% { transform: scale(1.04); box-shadow: 0 0 0 12px rgba(255, 0, 127, 0); }
      100% { transform: scale(0.92); box-shadow: 0 0 0 0 rgba(255, 0, 127, 0); }
    }
    .dm-cross-marker {
      animation: dmCrossPulse 2.4s infinite ease-in-out;
    }
    .dm-map-viewport {
      width: 100%;
      height: 100%;
      transition: transform 0.82s cubic-bezier(0.22, 1, 0.36, 1), filter 0.6s ease;
      transform-origin: center center;
    }
    .dm-map-viewport.dm-globe-spin {
      transform: perspective(1100px) rotateX(15deg) rotateZ(-8deg) scale(1.09);
      filter: saturate(1.18);
    }
    .dm-map-viewport.dm-globe-spin-short {
      transform: perspective(1100px) rotateX(6deg) rotateZ(-3deg) scale(1.03);
    }
    @keyframes dmRadarExpand {
      0% { transform: scale(0.28); opacity: 0.92; }
      70% { opacity: 0.35; }
      100% { transform: scale(2.6); opacity: 0; }
    }
    @keyframes dmCoreBeat {
      0%, 100% { transform: scale(1); box-shadow: 0 0 18px rgba(255, 0, 127, 0.95); }
      50% { transform: scale(1.22); box-shadow: 0 0 28px rgba(56, 189, 248, 0.95); }
    }
    .dm-landing-pin {
      position: relative;
      width: 72px;
      height: 72px;
      display: flex;
      align-items: center;
      justify-content: center;
      pointer-events: none;
    }
    .dm-radar-ring {
      position: absolute;
      width: 34px;
      height: 34px;
      border-radius: 50%;
      border: 2.5px solid #FF007F;
      background: rgba(255, 0, 127, 0.14);
      animation: dmRadarExpand 1.35s cubic-bezier(0.16, 1, 0.3, 1) infinite;
    }
    .dm-radar-ring-2 {
      border-color: #38bdf8;
      background: rgba(56, 189, 248, 0.1);
      animation-delay: 0.42s;
    }
    .dm-radar-ring-3 {
      border-color: #c084fc;
      background: transparent;
      animation-delay: 0.84s;
    }
    .dm-radar-core {
      position: relative;
      z-index: 3;
      width: 16px;
      height: 16px;
      border-radius: 50%;
      background: #FF007F;
      border: 3px solid #ffffff;
      animation: dmCoreBeat 1.1s ease-in-out infinite;
    }
  `;
  document.head.appendChild(style);
}

type StoredMarker = {
  marker: L.Marker;
  sig: string;
};

export const DiscoveryMap = forwardRef<DiscoveryMapHandle, DiscoveryMapProps>(
  function DiscoveryMapWeb(
    {
      initialLat,
      initialLng,
      initialZoom,
      users,
      vibes,
      crossings = [],
      destinationMarker,
      pickedSpot,
      onUserPress,
      onVibePress,
      onCrossingPress,
      onBoundsChange,
      onMapPress,
    },
    ref
  ) {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const mapInstanceRef = useRef<L.Map | null>(null);
    const markersRef = useRef<Map<string, StoredMarker>>(new Map());
    const landingMarkerRef = useRef<L.Marker | null>(null);
    const flightTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
    const flightSeqRef = useRef(0);
    const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const lastEmittedRef = useRef<MapBounds | null>(null);
    const [bounds, setBounds] = useState<MapBounds | null>(null);
    const [mapReady, setMapReady] = useState(false);
    const [flightState, setFlightState] = useState<FlightOverlayState | null>(null);
    const [spinClass, setSpinClass] = useState<"" | "dm-globe-spin" | "dm-globe-spin-short">("");

    const clearActiveFlight = useCallback((keepLandingPin = false) => {
      for (const timer of flightTimersRef.current) clearTimeout(timer);
      flightTimersRef.current = [];
      setSpinClass("");
      setFlightState(null);
      if (!keepLandingPin && landingMarkerRef.current) {
        landingMarkerRef.current.remove();
        landingMarkerRef.current = null;
      }
    }, []);

    const onUserPressRef = useRef(onUserPress);
    const onVibePressRef = useRef(onVibePress);
    const onCrossingPressRef = useRef(onCrossingPress);
    const onBoundsChangeRef = useRef(onBoundsChange);
    const onMapPressRef = useRef(onMapPress);
    onUserPressRef.current = onUserPress;
    onVibePressRef.current = onVibePress;
    onCrossingPressRef.current = onCrossingPress;
    onBoundsChangeRef.current = onBoundsChange;
    onMapPressRef.current = onMapPress;

    const emitBounds = useCallback((next: MapBounds, immediate = false) => {
      const prev = lastEmittedRef.current;
      if (
        !immediate &&
        prev &&
        Math.abs(prev.minLat - next.minLat) < 0.004 &&
        Math.abs(prev.maxLat - next.maxLat) < 0.004 &&
        Math.abs(prev.minLng - next.minLng) < 0.004 &&
        Math.abs(prev.maxLng - next.maxLng) < 0.004
      ) {
        return;
      }
      if (debounceRef.current) clearTimeout(debounceRef.current);
      if (immediate) {
        lastEmittedRef.current = next;
        onBoundsChangeRef.current?.(next);
        return;
      }
      debounceRef.current = setTimeout(() => {
        lastEmittedRef.current = next;
        onBoundsChangeRef.current?.(next);
      }, 280);
    }, []);

    const syncBoundsFromMap = useCallback(
      (map: L.Map, immediate = false) => {
        const b = map.getBounds();
        const sw = b.getSouthWest();
        const ne = b.getNorthEast();
        const next: MapBounds = {
          minLat: sw.lat,
          maxLat: ne.lat,
          minLng: sw.lng,
          maxLng: ne.lng,
          latitudeDelta: Math.abs(ne.lat - sw.lat),
          longitudeDelta: Math.abs(ne.lng - sw.lng),
        };
        setBounds(next);
        emitBounds(next, immediate);
      },
      [emitBounds]
    );

    useEffect(() => {
      const el = containerRef.current;
      if (!el || mapInstanceRef.current) return;

      injectMapStylesOnce();

      const map = L.map(el, {
        center: [initialLat, initialLng],
        zoom: Math.max(2, Math.min(18, initialZoom)),
        minZoom: 2,
        maxZoom: 18,
        zoomControl: false,
        attributionControl: false,
        worldCopyJump: false,
      });

      const tileLayer = L.tileLayer(CARTO_DARK_TILES, {
        subdomains: "abcd",
        maxZoom: 19,
        detectRetina: true,
      }).addTo(map);

      let readyTimer: ReturnType<typeof setTimeout> | null = setTimeout(() => {
        setMapReady(true);
      }, 950);
      tileLayer.once("load", () => {
        if (readyTimer) {
          clearTimeout(readyTimer);
          readyTimer = null;
        }
        setMapReady(true);
      });

      mapInstanceRef.current = map;
      syncBoundsFromMap(map, true);

      map.on("moveend", () => syncBoundsFromMap(map, false));
      map.on("zoomend", () => syncBoundsFromMap(map, false));
      map.on("dragstart", () => clearActiveFlight(true));
      map.on("click", (e: L.LeafletMouseEvent) => {
        const origTarget = (e.originalEvent?.target as HTMLElement | null) || null;
        if (origTarget && origTarget.closest("[data-dambull-pin='1']")) return;
        onMapPressRef.current?.({ lat: e.latlng.lat, lng: e.latlng.lng });
      });

      return () => {
        if (readyTimer) clearTimeout(readyTimer);
        clearActiveFlight(false);
        if (debounceRef.current) clearTimeout(debounceRef.current);
        for (const item of markersRef.current.values()) {
          item.marker.remove();
        }
        markersRef.current.clear();
        map.remove();
        mapInstanceRef.current = null;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const appliedZoomRef = useRef(initialZoom);
    useEffect(() => {
      if (mapInstanceRef.current && appliedZoomRef.current !== initialZoom) {
        appliedZoomRef.current = initialZoom;
        mapInstanceRef.current.setZoom(Math.max(3, Math.min(18, initialZoom)));
      }
    }, [initialZoom]);

    useImperativeHandle(
      ref,
      () => ({
        flyTo(lat, lng, opts) {
          const map = mapInstanceRef.current;
          if (!map) return;
          clearActiveFlight(true);
          const zoom = opts?.zoom ?? (opts?.delta ? deltaToZoom(opts.delta) : 13);
          map.flyTo([lat, lng], Math.max(2, Math.min(18, zoom)), {
            duration: 0.55,
          });
        },
        cinematicFlyToLocation(lat, lng, targetZoom = 13.5) {
          const map = mapInstanceRef.current;
          if (!map || !Number.isFinite(lat) || !Number.isFinite(lng)) return;

          clearActiveFlight(false);
          const id = ++flightSeqRef.current;
          const finalZoom = Math.max(4, Math.min(17, targetZoom));
          const curCenter = map.getCenter();
          const curZoom = map.getZoom();
          const distKm = haversineKmMap(curCenter.lat, curCenter.lng, lat, lng);
          const bearingDeg = computeFlightBearingDeg(curCenter.lat, curCenter.lng, lat, lng);
          const isShort = distKm < 2.5 && curZoom >= 10.5;

          const zoomOutMs = isShort ? 260 : 800;
          const flightDurationMs = isShort ? 660 : 1650;
          const worldZoom = isShort
            ? Math.max(9.5, curZoom - 1.6)
            : distKm > 150
              ? 2.4
              : 3.3;

          // 1. Aşama: Uzaklaşma ve Dünya Dönüşü
          setSpinClass(isShort ? "dm-globe-spin-short" : "dm-globe-spin");
          setFlightState({
            id,
            phase: "zoomout",
            bearingDeg,
            isShort,
            flightDurationMs,
          });
          map.flyTo([curCenter.lat, curCenter.lng], worldZoom, {
            duration: zoomOutMs / 1000,
            easeLinearity: 0.35,
          });

          // 2. Aşama: Kavisli Uçuş & Yönlü Uçak İkonu
          const tFlight = setTimeout(() => {
            if (flightSeqRef.current !== id) return;
            setSpinClass("");
            setFlightState({
              id,
              phase: "flying",
              bearingDeg,
              isShort,
              flightDurationMs,
            });
            map.flyTo([lat, lng], finalZoom, {
              duration: flightDurationMs / 1000,
              easeLinearity: isShort ? 0.35 : 0.22,
            });
          }, zoomOutMs);

          // 3. Aşama (İniş): Uçak fade-out + Kullanıcı Pininde Radar/Pulse Halkası
          const tLandingFade = setTimeout(() => {
            if (flightSeqRef.current !== id) return;
            setFlightState({
              id,
              phase: "landing",
              bearingDeg,
              isShort,
              flightDurationMs,
            });
          }, zoomOutMs + Math.max(250, flightDurationMs - 260));

          const tTouchdown = setTimeout(() => {
            if (flightSeqRef.current !== id) return;
            const landingIcon = L.divIcon({
              className: "dm-leaflet-icon",
              html: `<div class="dm-landing-pin"><span class="dm-radar-ring"></span><span class="dm-radar-ring dm-radar-ring-2"></span><span class="dm-radar-ring dm-radar-ring-3"></span><span class="dm-radar-core"></span></div>`,
              iconSize: [72, 72],
              iconAnchor: [36, 36],
            });
            landingMarkerRef.current = L.marker([lat, lng], {
              icon: landingIcon,
              zIndexOffset: 500,
              interactive: false,
            }).addTo(map);
          }, zoomOutMs + flightDurationMs - 80);

          const tClearPlane = setTimeout(() => {
            if (flightSeqRef.current !== id) return;
            setFlightState(null);
          }, zoomOutMs + flightDurationMs + 220);

          const tClearPulse = setTimeout(() => {
            if (landingMarkerRef.current) {
              landingMarkerRef.current.remove();
              landingMarkerRef.current = null;
            }
          }, zoomOutMs + flightDurationMs + 2500);

          flightTimersRef.current = [tFlight, tLandingFade, tTouchdown, tClearPlane, tClearPulse];
        },
      }),
      [clearActiveFlight]
    );

    const clusteredUsers = useMemo(() => clusterPoints(users, bounds), [users, bounds]);

    const visibleVibes = useMemo(() => {
      const geoVibes = vibes.filter(
        (v): v is MapVibe & { lat: number; lng: number } =>
          v.lat != null && v.lng != null && Number.isFinite(v.lat) && Number.isFinite(v.lng)
      );
      const filtered = filterByBounds(geoVibes, bounds);
      const maxCount = bounds && bounds.latitudeDelta > 0.14 ? 14 : 28;
      return filtered.slice(0, maxCount);
    }, [vibes, bounds]);

    const visibleCrossings = useMemo(() => {
      return crossings
        .filter(
          (c): c is MapCrossing & { last_lat: number; last_lng: number } =>
            c.last_lat != null &&
            c.last_lng != null &&
            Number.isFinite(c.last_lat) &&
            Number.isFinite(c.last_lng)
        )
        .slice(0, 24);
    }, [crossings]);

    useEffect(() => {
      const map = mapInstanceRef.current;
      if (!map) return;

      const nextKeys = new Set<string>();

      const upsert = (
        key: string,
        lat: number,
        lng: number,
        sig: string,
        size: [number, number],
        html: string,
        zIndexOffset: number,
        onClick: () => void
      ) => {
        nextKeys.add(key);
        const existing = markersRef.current.get(key);
        if (existing) {
          existing.marker.setLatLng([lat, lng]);
          if (existing.sig !== sig) {
            existing.marker.setIcon(
              L.divIcon({
                className: "dm-leaflet-icon",
                html,
                iconSize: size,
                iconAnchor: [size[0] / 2, size[1] / 2],
              })
            );
            existing.sig = sig;
          }
          return;
        }

        const icon = L.divIcon({
          className: "dm-leaflet-icon",
          html,
          iconSize: size,
          iconAnchor: [size[0] / 2, size[1] / 2],
        });

        const marker = L.marker([lat, lng], {
          icon,
          zIndexOffset,
          interactive: true,
        }).addTo(map);

        marker.on("click", (ev) => {
          L.DomEvent.stopPropagation(ev);
          onClick();
        });

        markersRef.current.set(key, { marker, sig });
      };

      // 1) User / Cluster markers
      for (const item of clusteredUsers) {
        if (item.kind === "single") {
          const u = item.item;
          const key = `u:${u.id}`;
          const imgUrl = safeImageUrl(optimizeImageUrl(u.avatar_url, "pin"));
          const sig = `u:${u.id}:${imgUrl || ""}:${u.is_verified ? 1 : 0}`;
          const border = u.is_verified ? "#38bdf8" : "#FF007F";
          const inner = imgUrl
            ? `<img src="${escapeHtml(imgUrl)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" style="width:100%;height:100%;object-fit:cover;display:block;pointer-events:none;" />`
            : `<span style="color:#fff;font-weight:900;font-size:17px;">${escapeHtml(
                (u.name || "U").slice(0, 1).toUpperCase()
              )}</span>`;
          const html = `<div data-dambull-pin="1" style="width:46px;height:46px;border-radius:50%;overflow:hidden;border:2.5px solid ${border};background:#18181b;display:flex;align-items:center;justify-content:center;cursor:pointer;box-shadow:0 3px 12px rgba(0,0,0,0.55);box-sizing:border-box;">${inner}</div>`;
          upsert(key, u.lat, u.lng, sig, [46, 46], html, 100, () => {
            onUserPressRef.current(u.id);
          });
        } else {
          const key = `c:${item.id}`;
          const cover = safeImageUrl(optimizeImageUrl(item.items[0]?.avatar_url, "pin"));
          const clusterCount = Math.max(0, Math.floor(Number(item.count) || 0));
          const sig = `c:${clusterCount}:${cover || ""}`;
          const bgImg = cover
            ? `<img src="${escapeHtml(cover)}" alt="" loading="lazy" referrerpolicy="no-referrer" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:0.35;pointer-events:none;" />`
            : "";
          const html = `<div data-dambull-pin="1" style="position:relative;width:46px;height:46px;border-radius:50%;overflow:hidden;border:2px solid #FF007F;background:#1e1b2e;display:flex;align-items:center;justify-content:center;cursor:pointer;box-shadow:0 3px 12px rgba(0,0,0,0.55);box-sizing:border-box;">${bgImg}<span style="position:relative;z-index:2;color:#fff;font-weight:900;font-size:12px;">+${clusterCount}</span></div>`;
          upsert(key, item.lat, item.lng, sig, [46, 46], html, 120, () => {
            const nextZoom = Math.min(16, (map.getZoom() || 11) + 2);
            map.flyTo([item.lat, item.lng], nextZoom, { duration: 0.45 });
          });
        }
      }

      // 2) Crossed Paths ("X" marker)
      for (const c of visibleCrossings) {
        const key = `x:${c.id}`;
        const thumb = safeImageUrl(optimizeImageUrl(c.user.avatar_url, "pin"));
        const crossingCount = Math.max(0, Math.floor(Number(c.crossing_count) || 0));
        const placeShort = (c.last_location_name || c.user.city || "").split(",").pop()?.trim() || "";
        const sig = `x:${c.id}:${crossingCount}:${placeShort}:${thumb || ""}`;
        const avatarBadge = thumb
          ? `<img src="${escapeHtml(thumb)}" alt="" referrerpolicy="no-referrer" style="position:absolute;bottom:-4px;right:-4px;width:20px;height:20px;border-radius:50%;object-fit:cover;border:1.5px solid #09090b;pointer-events:none;" />`
          : "";
        const html = `<div data-dambull-pin="1" class="dm-cross-marker" style="position:relative;width:42px;height:42px;border-radius:14px;background:linear-gradient(135deg,#FF007F 0%,#f97316 100%);border:2px solid #fff;display:flex;align-items:center;justify-content:center;cursor:pointer;box-shadow:0 4px 16px rgba(255,0,127,0.55);box-sizing:border-box;">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" style="pointer-events:none;">
            <line x1="18" y1="6" x2="6" y2="18"></line>
            <line x1="6" y1="6" x2="18" y2="18"></line>
          </svg>
          <span style="position:absolute;top:-7px;left:-7px;min-width:19px;height:19px;padding:0 4px;border-radius:999px;background:#09090b;border:1.5px solid #fbbf24;color:#fde68a;font-size:9px;font-weight:900;display:flex;align-items:center;justify-content:center;pointer-events:none;">${crossingCount}x</span>
          ${avatarBadge}
        </div>`;
        upsert(key, c.last_lat, c.last_lng, sig, [42, 42], html, 260, () => {
          onCrossingPressRef.current?.(c);
        });
      }

      // 3) Vibe Emoji markers
      for (const v of visibleVibes) {
        const key = `v:${v.id}`;
        const emoji = getEmojiForVibe(v);
        const count = Math.max(0, Math.floor(Number(v.message_count) || 0));
        const sig = `v:${v.id}:${emoji}:${count}`;
        const badge =
          count > 0
            ? `<span style="position:absolute;top:-5px;right:-6px;min-width:19px;height:19px;padding:0 5px;border-radius:999px;background:#FF007F;border:2px solid #09090b;color:#fff;font-size:10px;font-weight:900;display:flex;align-items:center;justify-content:center;box-sizing:border-box;pointer-events:none;">${
                count > 99 ? "99+" : count
              }</span>`
            : "";
        const html = `<div data-dambull-pin="1" style="position:relative;width:44px;height:44px;border-radius:50%;background:rgba(15,15,22,0.94);border:2px solid #34d399;display:flex;align-items:center;justify-content:center;cursor:pointer;box-shadow:0 4px 14px rgba(16,185,129,0.4);box-sizing:border-box;"><span style="font-size:22px;line-height:1;pointer-events:none;">${escapeHtml(
          emoji
        )}</span>${badge}</div>`;
        upsert(key, v.lat, v.lng, sig, [44, 44], html, 200, () => {
          onVibePressRef.current(v.id);
        });
      }

      // 4) Destination marker
      if (destinationMarker) {
        const key = "dest";
        const sig = `d:${destinationMarker.title}:${destinationMarker.latitude}:${destinationMarker.longitude}`;
        const html = `<div data-dambull-pin="1" style="display:inline-flex;align-items:center;justify-content:center;background:#FF007F;border:2px solid #fff;border-radius:999px;padding:4px 11px;color:#fff;font-size:11px;font-weight:900;white-space:nowrap;box-shadow:0 3px 10px rgba(0,0,0,0.45);">📍 ${escapeHtml(
          destinationMarker.title
        )}</div>`;
        upsert(
          key,
          destinationMarker.latitude,
          destinationMarker.longitude,
          sig,
          [120, 28],
          html,
          300,
          () => {}
        );
      }

      // 5) Picked spot for new vibe
      if (pickedSpot) {
        const key = "picked";
        const emoji = pickedSpot.emoji || "📍";
        const sig = `p:${pickedSpot.lat}:${pickedSpot.lng}:${emoji}`;
        const html = `<div data-dambull-pin="1" style="width:44px;height:44px;border-radius:50%;background:rgba(16,185,129,0.28);border:2.5px solid #34d399;display:flex;align-items:center;justify-content:center;font-size:22px;box-shadow:0 0 14px rgba(52,211,153,0.45);">${escapeHtml(
          emoji
        )}</div>`;
        upsert(key, pickedSpot.lat, pickedSpot.lng, sig, [44, 44], html, 320, () => {});
      }

      for (const [k, stored] of markersRef.current.entries()) {
        if (!nextKeys.has(k)) {
          stored.marker.remove();
          markersRef.current.delete(k);
        }
      }
    }, [clusteredUsers, visibleVibes, visibleCrossings, destinationMarker, pickedSpot]);

    return (
      <View style={styles.root}>
        <div
          ref={containerRef}
          className={`dm-map-viewport ${spinClass}`}
          style={webContainerStyle}
        />
        <MapFlightOverlay flight={flightState} />
        {!mapReady ? <AppLoader overlay size="lg" /> : null}
      </View>
    );
  }
);

const webContainerStyle: React.CSSProperties = {
  width: "100%",
  height: "100%",
  backgroundColor: "#09090b",
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    width: "100%",
    height: "100%",
    backgroundColor: "#09090b",
  },
});
