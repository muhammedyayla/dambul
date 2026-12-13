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
import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import {
  clusterPoints,
  deltaToZoom,
  filterByBounds,
  type MapBounds,
} from "../lib/mapCluster";
import { optimizeImageUrl } from "../lib/imageUrl";
import type {
  DiscoveryMapHandle,
  DiscoveryMapProps,
  MapVibe,
} from "./DiscoveryMap.types";

const OPENFREEMAP_DARK_STYLE = "https://tiles.openfreemap.org/styles/dark";

const FALLBACK_RASTER_DARK_STYLE: maplibregl.StyleSpecification = {
  version: 8,
  sources: {
    "carto-dark": {
      type: "raster",
      tiles: [
        "https://a.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}@2x.png",
        "https://b.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}@2x.png",
        "https://c.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}@2x.png",
      ],
      tileSize: 256,
    },
  },
  layers: [
    {
      id: "carto-dark-layer",
      type: "raster",
      source: "carto-dark",
      minzoom: 0,
      maxzoom: 19,
    },
  ],
};

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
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

type StoredMarker = {
  marker: maplibregl.Marker;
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
      destinationMarker,
      pickedSpot,
      onUserPress,
      onVibePress,
      onBoundsChange,
      onMapPress,
    },
    ref
  ) {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const mapInstanceRef = useRef<maplibregl.Map | null>(null);
    const markersRef = useRef<Map<string, StoredMarker>>(new Map());
    const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const lastEmittedRef = useRef<MapBounds | null>(null);
    const usedFallbackRef = useRef(false);
    const [bounds, setBounds] = useState<MapBounds | null>(null);

    const onUserPressRef = useRef(onUserPress);
    const onVibePressRef = useRef(onVibePress);
    const onBoundsChangeRef = useRef(onBoundsChange);
    const onMapPressRef = useRef(onMapPress);
    onUserPressRef.current = onUserPress;
    onVibePressRef.current = onVibePress;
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
      (map: maplibregl.Map, immediate = false) => {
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

      const map = new maplibregl.Map({
        container: el,
        style: OPENFREEMAP_DARK_STYLE,
        center: [initialLng, initialLat],
        zoom: Math.max(3, Math.min(18, initialZoom)),
        minZoom: 3,
        maxZoom: 18,
        pitchWithRotate: false,
        dragRotate: false,
        touchPitch: false,
        maxPitch: 0,
        attributionControl: false,
        fadeDuration: 0,
        renderWorldCopies: false,
        maxTileCacheSize: 40,
        pixelRatio: Math.min(typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1, 1.75),
      });

      map.on("error", () => {
        if (!usedFallbackRef.current) {
          usedFallbackRef.current = true;
          try {
            map.setStyle(FALLBACK_RASTER_DARK_STYLE);
          } catch {
            /* ignore */
          }
        }
      });

      mapInstanceRef.current = map;
      syncBoundsFromMap(map, true);

      map.on("moveend", () => syncBoundsFromMap(map, false));
      map.on("zoomend", () => syncBoundsFromMap(map, false));
      map.on("click", (e: maplibregl.MapMouseEvent) => {
        const target = e.originalEvent?.target as HTMLElement | null;
        if (target && target.closest("[data-dambull-pin='1']")) return;
        onMapPressRef.current?.({ lat: e.lngLat.lat, lng: e.lngLat.lng });
      });

      return () => {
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
        mapInstanceRef.current.setZoom(initialZoom);
      }
    }, [initialZoom]);

    useImperativeHandle(
      ref,
      () => ({
        flyTo(lat, lng, opts) {
          const map = mapInstanceRef.current;
          if (!map) return;
          const zoom = opts?.zoom ?? (opts?.delta ? deltaToZoom(opts.delta) : 13);
          map.easeTo({
            center: [lng, lat],
            zoom: Math.max(3, Math.min(18, zoom)),
            duration: 450,
          });
        },
      }),
      []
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

    // Diffed marker updates (zero DOM thrash, zero image flicker while panning)
    useEffect(() => {
      const map = mapInstanceRef.current;
      if (!map) return;

      const store = markersRef.current;
      const nextKeys = new Set<string>();

      const upsertMarker = (
        key: string,
        lng: number,
        lat: number,
        sig: string,
        buildEl: () => HTMLElement
      ) => {
        nextKeys.add(key);
        const existing = store.get(key);
        if (existing && existing.sig === sig) {
          existing.marker.setLngLat([lng, lat]);
          return;
        }
        if (existing) {
          existing.marker.remove();
          store.delete(key);
        }
        const el = buildEl();
        el.setAttribute("data-dambull-pin", "1");
        const marker = new maplibregl.Marker({ element: el, anchor: "center" })
          .setLngLat([lng, lat])
          .addTo(map);
        store.set(key, { marker, sig });
      };

      for (const entry of clusteredUsers) {
        if (entry.kind === "single") {
          const u = entry.item;
          const borderColor = u.is_verified ? "#38bdf8" : "#FF007F";
          const thumb = optimizeImageUrl(u.avatar_url, "pin") || "";
          const sig = `u:${u.id}:${thumb}:${borderColor}`;
          upsertMarker(`user-${u.id}`, u.lng, u.lat, sig, () => {
            const wrap = document.createElement("div");
            wrap.style.cssText = `width:48px;height:48px;border-radius:24px;overflow:hidden;border:2.5px solid ${borderColor};background:#18181b;display:flex;align-items:center;justify-content:center;cursor:pointer;box-shadow:0 3px 10px rgba(0,0,0,0.45);`;
            wrap.innerHTML = thumb
              ? `<img src="${escapeHtml(thumb)}" width="44" height="44" style="width:100%;height:100%;object-fit:cover;display:block;pointer-events:none;" loading="lazy" decoding="async" />`
              : `<span style="color:#fff;font-weight:900;font-size:17px;pointer-events:none;">${escapeHtml((u.name || "?").slice(0, 1))}</span>`;
            wrap.addEventListener("click", (ev) => {
              ev.stopPropagation();
              onUserPressRef.current(u.id);
            });
            return wrap;
          });
        } else {
          const preview = optimizeImageUrl(entry.items[0]?.avatar_url, "pin") || "";
          const sig = `c:${entry.count}:${preview}`;
          upsertMarker(entry.id, entry.lng, entry.lat, sig, () => {
            const wrap = document.createElement("div");
            wrap.style.cssText =
              "position:relative;width:48px;height:48px;border-radius:24px;overflow:hidden;background:#1e1b2e;border:2px solid #FF007F;display:flex;align-items:center;justify-content:center;cursor:pointer;box-shadow:0 3px 10px rgba(0,0,0,0.45);";
            const bg = preview
              ? `<img src="${escapeHtml(preview)}" width="44" height="44" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:0.35;pointer-events:none;" loading="lazy" decoding="async" />`
              : "";
            wrap.innerHTML = `${bg}<span style="position:relative;z-index:2;color:#fff;font-weight:900;font-size:12px;pointer-events:none;">+${entry.count}</span>`;
            wrap.addEventListener("click", (ev) => {
              ev.stopPropagation();
              const nextZoom = Math.min(15.5, map.getZoom() + 2);
              map.easeTo({ center: [entry.lng, entry.lat], zoom: nextZoom, duration: 350 });
            });
            return wrap;
          });
        }
      }

      // Emoji Drops on Map (tap to open live emoji chat right on the map!)
      for (const vibe of visibleVibes) {
        const emoji = getEmojiForVibe(vibe);
        const msgCount = vibe.message_count || 0;
        const sig = `e:${vibe.id}:${emoji}:${msgCount}`;
        upsertMarker(`vibe-${vibe.id}`, vibe.lng, vibe.lat, sig, () => {
          const wrap = document.createElement("div");
          wrap.style.cssText =
            "position:relative;display:flex;align-items:center;justify-content:center;width:46px;height:46px;border-radius:23px;background:rgba(15,15,22,0.94);border:2px solid #34d399;box-shadow:0 4px 14px rgba(16,185,129,0.35);cursor:pointer;";
          const badge =
            msgCount > 0
              ? `<span style="position:absolute;top:-5px;right:-6px;min-width:19px;height:19px;padding:0 5px;border-radius:999px;background:#FF007F;border:2px solid #09090b;color:#fff;font-size:10px;font-weight:900;display:flex;align-items:center;justify-content:center;pointer-events:none;">${msgCount > 99 ? "99+" : msgCount}</span>`
              : "";
          wrap.innerHTML = `<span style="font-size:23px;line-height:1;pointer-events:none;">${escapeHtml(emoji)}</span>${badge}`;
          wrap.addEventListener("click", (ev) => {
            ev.stopPropagation();
            onVibePressRef.current(vibe.id);
          });
          return wrap;
        });
      }

      if (destinationMarker) {
        const sig = `dest:${destinationMarker.title}`;
        upsertMarker(
          "destination-pin",
          destinationMarker.longitude,
          destinationMarker.latitude,
          sig,
          () => {
            const wrap = document.createElement("div");
            wrap.style.cssText =
              "display:inline-flex;align-items:center;justify-content:center;background:#FF007F;border:2px solid #fff;border-radius:999px;padding:4px 11px;color:#fff;font-size:11px;font-weight:900;white-space:nowrap;box-shadow:0 3px 10px rgba(0,0,0,0.45);";
            wrap.textContent = `📍 ${destinationMarker.title}`;
            return wrap;
          }
        );
      }

      if (pickedSpot) {
        const spotEmoji = pickedSpot.emoji || "📍";
        const sig = `spot:${spotEmoji}`;
        upsertMarker("picked-spot", pickedSpot.lng, pickedSpot.lat, sig, () => {
          const wrap = document.createElement("div");
          wrap.style.cssText =
            "width:44px;height:44px;border-radius:22px;background:rgba(16,185,129,0.28);border:2.5px solid #34d399;display:flex;align-items:center;justify-content:center;font-size:22px;box-shadow:0 0 14px rgba(52,211,153,0.45);";
          wrap.textContent = spotEmoji;
          return wrap;
        });
      }

      for (const [key, item] of store.entries()) {
        if (!nextKeys.has(key)) {
          item.marker.remove();
          store.delete(key);
        }
      }
    }, [clusteredUsers, visibleVibes, destinationMarker, pickedSpot]);

    return (
      <View style={[StyleSheet.absoluteFill, { backgroundColor: "#09090b" }]}>
        <div
          ref={containerRef}
          style={{
            width: "100%",
            height: "100%",
            backgroundColor: "#09090b",
          }}
        />
      </View>
    );
  }
);
