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
import { WebView, type WebViewMessageEvent } from "react-native-webview";

const NativeWebView = WebView as unknown as React.ComponentType<any>;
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

function buildMapHtml(initialLat: number, initialLng: number, initialZoom: number): string {
  const safeLat = Number.isFinite(initialLat) ? initialLat : 41.018;
  const safeLng = Number.isFinite(initialLng) ? initialLng : 29.005;
  const safeZoom = Math.max(3, Math.min(18, Number.isFinite(initialZoom) ? initialZoom : 11));

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no" />
  <link rel="preconnect" href="https://tiles.openfreemap.org" crossorigin />
  <link rel="preconnect" href="https://cdn.jsdelivr.net" crossorigin />
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/maplibre-gl@5.1.0/dist/maplibre-gl.css" />
  <style>
    html, body, #map {
      margin: 0; padding: 0; width: 100%; height: 100%;
      background: #09090b; overflow: hidden;
      -webkit-user-select: none; user-select: none;
      -webkit-tap-highlight-color: transparent;
      touch-action: manipulation;
    }
    .maplibregl-ctrl-logo, .maplibregl-ctrl-attrib { display: none !important; }
    .dm-pin {
      display: flex; align-items: center; justify-content: center;
      border-radius: 50%; cursor: pointer; will-change: transform;
      box-sizing: border-box;
    }
    .dm-user {
      width: 48px; height: 48px; overflow: hidden;
      background: #18181b; border: 2.5px solid #FF007F;
      box-shadow: 0 3px 10px rgba(0,0,0,0.45);
    }
    .dm-user.verified { border-color: #38bdf8; }
    .dm-user img { width: 100%; height: 100%; object-fit: cover; display: block; pointer-events: none; }
    .dm-user span { color: #fff; font-family: system-ui, -apple-system, sans-serif; font-weight: 900; font-size: 17px; pointer-events: none; }
    .dm-cluster {
      position: relative; width: 48px; height: 48px; overflow: hidden;
      background: #1e1b2e; border: 2px solid #FF007F;
      box-shadow: 0 3px 10px rgba(0,0,0,0.45);
    }
    .dm-cluster img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; opacity: 0.35; pointer-events: none; }
    .dm-cluster span { position: relative; z-index: 2; color: #fff; font-family: system-ui, -apple-system, sans-serif; font-weight: 900; font-size: 12px; pointer-events: none; }
    .dm-emoji {
      position: relative; width: 46px; height: 46px;
      background: rgba(15,15,22,0.94); border: 2px solid #34d399;
      box-shadow: 0 4px 14px rgba(16,185,129,0.35);
    }
    .dm-emoji-char { font-size: 23px; line-height: 1; pointer-events: none; }
    .dm-emoji-badge {
      position: absolute; top: -5px; right: -6px;
      min-width: 19px; height: 19px; padding: 0 5px; border-radius: 999px;
      background: #FF007F; border: 2px solid #09090b; color: #fff;
      font-family: system-ui, -apple-system, sans-serif;
      font-size: 10px; font-weight: 900;
      display: flex; align-items: center; justify-content: center;
      box-sizing: border-box; pointer-events: none;
    }
    .dm-dest {
      display: inline-flex; align-items: center; justify-content: center;
      background: #FF007F; border: 2px solid #fff; border-radius: 999px;
      padding: 4px 11px; color: #fff; font-family: system-ui, -apple-system, sans-serif;
      font-size: 11px; font-weight: 900; white-space: nowrap;
      box-shadow: 0 3px 10px rgba(0,0,0,0.45);
    }
    .dm-spot {
      width: 44px; height: 44px; border-radius: 50%;
      background: rgba(16,185,129,0.28); border: 2.5px solid #34d399;
      display: flex; align-items: center; justify-content: center;
      font-size: 22px; box-shadow: 0 0 14px rgba(52,211,153,0.45);
    }
  </style>
</head>
<body>
  <div id="map"></div>
  <script src="https://cdn.jsdelivr.net/npm/maplibre-gl@5.1.0/dist/maplibre-gl.js" onerror="var s=document.createElement('script');s.src='https://unpkg.com/maplibre-gl@5.1.0/dist/maplibre-gl.js';document.head.appendChild(s);"></script>
  <script>
    (function() {
      var OPENFREEMAP_STYLE = "https://tiles.openfreemap.org/styles/dark";
      var FALLBACK_STYLE = {
        version: 8,
        sources: {
          "carto-dark": {
            type: "raster",
            tiles: [
              "https://a.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}@2x.png",
              "https://b.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}@2x.png",
              "https://c.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}@2x.png"
            ],
            tileSize: 256
          }
        },
        layers: [{ id: "carto-dark-layer", type: "raster", source: "carto-dark", minzoom: 0, maxzoom: 19 }]
      };

      var map = null;
      var markers = new Map();
      var fallbackUsed = false;
      var debounceTimer = null;
      var pendingSync = null;

      function postRN(obj) {
        try {
          if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
            window.ReactNativeWebView.postMessage(JSON.stringify(obj));
          }
        } catch (e) {}
      }

      function esc(str) {
        return String(str || "")
          .replace(/&/g, "&amp;")
          .replace(/</g, "&lt;")
          .replace(/>/g, "&gt;")
          .replace(/"/g, "&quot;");
      }

      function emitBounds(immediate) {
        if (!map) return;
        var b = map.getBounds();
        var sw = b.getSouthWest();
        var ne = b.getNorthEast();
        var payload = {
          type: "bounds",
          bounds: {
            minLat: sw.lat,
            maxLat: ne.lat,
            minLng: sw.lng,
            maxLng: ne.lng,
            latitudeDelta: Math.abs(ne.lat - sw.lat),
            longitudeDelta: Math.abs(ne.lng - sw.lng)
          }
        };
        if (debounceTimer) clearTimeout(debounceTimer);
        if (immediate) {
          postRN(payload);
        } else {
          debounceTimer = setTimeout(function() { postRN(payload); }, 260);
        }
      }

      function upsert(key, lng, lat, sig, buildFn) {
        var existing = markers.get(key);
        if (existing && existing.sig === sig) {
          existing.marker.setLngLat([lng, lat]);
          return;
        }
        if (existing) {
          existing.marker.remove();
          markers.delete(key);
        }
        var el = buildFn();
        el.setAttribute("data-dambull-pin", "1");
        var m = new maplibregl.Marker({ element: el, anchor: "center" }).setLngLat([lng, lat]).addTo(map);
        markers.set(key, { marker: m, sig: sig });
      }

      function syncData(data) {
        if (!map) { pendingSync = data; return; }
        var nextKeys = new Set();

        (data.clusters || []).forEach(function(entry) {
          if (entry.kind === "single") {
            var u = entry.item;
            var key = "u-" + u.id;
            nextKeys.add(key);
            var sig = "u:" + u.id + ":" + (u.thumb || "") + ":" + (u.verified ? 1 : 0);
            upsert(key, u.lng, u.lat, sig, function() {
              var div = document.createElement("div");
              div.className = "dm-pin dm-user" + (u.verified ? " verified" : "");
              div.innerHTML = u.thumb
                ? '<img src="' + esc(u.thumb) + '" width="44" height="44" decoding="async" />'
                : '<span>' + esc((u.name || "?").slice(0, 1)) + '</span>';
              div.addEventListener("click", function(ev) {
                ev.stopPropagation();
                postRN({ type: "userPress", id: u.id });
              });
              return div;
            });
          } else {
            var cKey = entry.id;
            nextKeys.add(cKey);
            var cSig = "c:" + entry.count + ":" + (entry.thumb || "");
            upsert(cKey, entry.lng, entry.lat, cSig, function() {
              var div = document.createElement("div");
              div.className = "dm-pin dm-cluster";
              var bg = entry.thumb ? '<img src="' + esc(entry.thumb) + '" width="44" height="44" decoding="async" />' : "";
              div.innerHTML = bg + '<span>+' + entry.count + '</span>';
              div.addEventListener("click", function(ev) {
                ev.stopPropagation();
                map.easeTo({ center: [entry.lng, entry.lat], zoom: Math.min(15.5, map.getZoom() + 2), duration: 350 });
              });
              return div;
            });
          }
        });

        (data.vibes || []).forEach(function(v) {
          var vKey = "v-" + v.id;
          nextKeys.add(vKey);
          var count = v.count || 0;
          var vSig = "v:" + v.id + ":" + v.emoji + ":" + count;
          upsert(vKey, v.lng, v.lat, vSig, function() {
            var div = document.createElement("div");
            div.className = "dm-pin dm-emoji";
            var badge = count > 0
              ? '<span class="dm-emoji-badge">' + (count > 99 ? "99+" : count) + '</span>'
              : "";
            div.innerHTML = '<span class="dm-emoji-char">' + esc(v.emoji) + '</span>' + badge;
            div.addEventListener("click", function(ev) {
              ev.stopPropagation();
              postRN({ type: "vibePress", id: v.id });
            });
            return div;
          });
        });

        if (data.dest) {
          nextKeys.add("dest");
          var dSig = "d:" + data.dest.title;
          upsert("dest", data.dest.lng, data.dest.lat, dSig, function() {
            var div = document.createElement("div");
            div.className = "dm-dest";
            div.textContent = "📍 " + data.dest.title;
            return div;
          });
        }

        if (data.spot) {
          nextKeys.add("spot");
          var sEmoji = data.spot.emoji || "📍";
          upsert("spot", data.spot.lng, data.spot.lat, "s:" + sEmoji, function() {
            var div = document.createElement("div");
            div.className = "dm-spot";
            div.textContent = sEmoji;
            return div;
          });
        }

        markers.forEach(function(val, key) {
          if (!nextKeys.has(key)) {
            val.marker.remove();
            markers.delete(key);
          }
        });
      }

      function handleMsg(raw) {
        try {
          var msg = typeof raw === "string" ? JSON.parse(raw) : raw;
          if (!msg || !msg.type) return;
          if (msg.type === "sync") {
            syncData(msg.payload);
          } else if (msg.type === "flyTo" && map) {
            map.easeTo({
              center: [msg.lng, msg.lat],
              zoom: Math.max(3, Math.min(18, msg.zoom || 13)),
              duration: 420
            });
          }
        } catch (e) {}
      }

      window.addEventListener("message", function(e) { handleMsg(e.data); });
      document.addEventListener("message", function(e) { handleMsg(e.data); });

      function boot() {
        if (typeof maplibregl === "undefined") {
          setTimeout(boot, 80);
          return;
        }
        try {
          map = new maplibregl.Map({
            container: "map",
            style: OPENFREEMAP_STYLE,
            center: [${safeLng}, ${safeLat}],
            zoom: ${safeZoom},
            minZoom: 3,
            maxZoom: 18,
            pitchWithRotate: false,
            dragRotate: false,
            touchPitch: false,
            maxPitch: 0,
            antialias: false,
            fadeDuration: 0,
            renderWorldCopies: false,
            maxTileCacheSize: 36,
            pixelRatio: Math.min(window.devicePixelRatio || 1, 1.75),
            attributionControl: false
          });
        } catch (err) {
          postRN({ type: "error", message: String(err) });
          return;
        }

        map.on("error", function() {
          if (!fallbackUsed) {
            fallbackUsed = true;
            try { map.setStyle(FALLBACK_STYLE); } catch (e) {}
          }
        });

        map.on("load", function() {
          emitBounds(true);
          if (pendingSync) {
            syncData(pendingSync);
            pendingSync = null;
          }
          postRN({ type: "ready" });
        });

        map.on("moveend", function() { emitBounds(false); });
        map.on("zoomend", function() { emitBounds(false); });
        map.on("click", function(e) {
          var t = e.originalEvent && e.originalEvent.target;
          if (t && t.closest && t.closest("[data-dambull-pin='1']")) return;
          postRN({ type: "mapPress", lat: e.lngLat.lat, lng: e.lngLat.lng });
        });
      }

      boot();
    })();
  </script>
</body>
</html>`;
}

export const DiscoveryMap = forwardRef<DiscoveryMapHandle, DiscoveryMapProps>(
  function DiscoveryMapNative(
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
    const webViewRef = useRef<any>(null);
    const readyRef = useRef(false);
    const [bounds, setBounds] = useState<MapBounds | null>(null);

    const onUserPressRef = useRef(onUserPress);
    const onVibePressRef = useRef(onVibePress);
    const onBoundsChangeRef = useRef(onBoundsChange);
    const onMapPressRef = useRef(onMapPress);
    onUserPressRef.current = onUserPress;
    onVibePressRef.current = onVibePress;
    onBoundsChangeRef.current = onBoundsChange;
    onMapPressRef.current = onMapPress;

    // HTML yalnızca ilk mount'ta üretilir — WebView asla yeniden yüklenmez
    const htmlSource = useMemo(
      () => ({ html: buildMapHtml(initialLat, initialLng, initialZoom) }),
      // eslint-disable-next-line react-hooks/exhaustive-deps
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

    const syncPayload = useMemo(() => {
      return {
        clusters: clusteredUsers.map((entry) =>
          entry.kind === "single"
            ? {
                kind: "single",
                item: {
                  id: entry.item.id,
                  name: entry.item.name,
                  lat: entry.item.lat,
                  lng: entry.item.lng,
                  verified: Boolean(entry.item.is_verified),
                  thumb: optimizeImageUrl(entry.item.avatar_url, "pin"),
                },
              }
            : {
                kind: "cluster",
                id: entry.id,
                lat: entry.lat,
                lng: entry.lng,
                count: entry.count,
                thumb: optimizeImageUrl(entry.items[0]?.avatar_url, "pin"),
              }
        ),
        vibes: visibleVibes.map((v) => ({
          id: v.id,
          lat: v.lat,
          lng: v.lng,
          emoji: getEmojiForVibe(v),
          count: v.message_count || 0,
        })),
        dest: destinationMarker
          ? {
              lat: destinationMarker.latitude,
              lng: destinationMarker.longitude,
              title: destinationMarker.title,
            }
          : null,
        spot: pickedSpot
          ? {
              lat: pickedSpot.lat,
              lng: pickedSpot.lng,
              emoji: pickedSpot.emoji || "📍",
            }
          : null,
      };
    }, [clusteredUsers, visibleVibes, destinationMarker, pickedSpot]);

    const latestPayloadRef = useRef(syncPayload);
    latestPayloadRef.current = syncPayload;

    const pushSyncToWebView = useCallback(() => {
      if (!readyRef.current || !webViewRef.current) return;
      webViewRef.current.postMessage(
        JSON.stringify({ type: "sync", payload: latestPayloadRef.current })
      );
    }, []);

    useEffect(() => {
      pushSyncToWebView();
    }, [syncPayload, pushSyncToWebView]);

    useImperativeHandle(
      ref,
      () => ({
        flyTo(lat, lng, opts) {
          const zoom = opts?.zoom ?? (opts?.delta ? deltaToZoom(opts.delta) : 13);
          webViewRef.current?.postMessage(
            JSON.stringify({ type: "flyTo", lat, lng, zoom })
          );
        },
      }),
      []
    );

    const handleMessage = useCallback(
      (event: WebViewMessageEvent) => {
        try {
          const msg = JSON.parse(event.nativeEvent.data);
          if (msg.type === "ready") {
            readyRef.current = true;
            pushSyncToWebView();
          } else if (msg.type === "bounds" && msg.bounds) {
            setBounds(msg.bounds);
            onBoundsChangeRef.current?.(msg.bounds);
          } else if (msg.type === "userPress" && msg.id) {
            onUserPressRef.current(msg.id);
          } else if (msg.type === "vibePress" && msg.id) {
            onVibePressRef.current(msg.id);
          } else if (msg.type === "mapPress") {
            onMapPressRef.current?.({ lat: msg.lat, lng: msg.lng });
          }
        } catch {
          /* ignore malformed message */
        }
      },
      [pushSyncToWebView]
    );

    return (
      <View style={[StyleSheet.absoluteFill, { backgroundColor: "#09090b" }]}>
        <NativeWebView
          ref={webViewRef}
          source={htmlSource}
          originWhitelist={["*"]}
          onMessage={handleMessage}
          javaScriptEnabled
          domStorageEnabled
          cacheEnabled
          scrollEnabled={false}
          bounces={false}
          overScrollMode="never"
          showsHorizontalScrollIndicator={false}
          showsVerticalScrollIndicator={false}
          style={{ flex: 1, backgroundColor: "#09090b" }}
        />
      </View>
    );
  }
);
