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
import * as Haptics from "expo-haptics";
import { WebView, type WebViewMessageEvent } from "react-native-webview";

const NativeWebView = WebView as unknown as React.ComponentType<any>;
import {
  clusterPoints,
  deltaToZoom,
  filterByBounds,
  type MapBounds,
} from "../lib/mapCluster";
import { optimizeImageUrl } from "../lib/imageUrl";
import { MapFlightOverlay, type FlightOverlayState } from "./MapFlightOverlay";
import { AppLoader } from "./AppLoader";
import type {
  DiscoveryMapHandle,
  DiscoveryMapProps,
  MapCrossing,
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
      border-radius: 50%; cursor: pointer;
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
    @keyframes dmCrossPulse {
      0% { transform: scale(0.94); box-shadow: 0 0 0 0 rgba(255, 0, 127, 0.65); }
      70% { transform: scale(1.05); box-shadow: 0 0 0 10px rgba(255, 0, 127, 0); }
      100% { transform: scale(0.94); box-shadow: 0 0 0 0 rgba(255, 0, 127, 0); }
    }
    /* Kök MapLibre marker div'ine ASLA transform animasyonu koymuyoruz;
       yoksa MapLibre'nin translate(x,y) konumlandırmasını ezip sol üst köşeye (0,0) sabitler! */
    .dm-cross-root {
      width: 42px; height: 42px; cursor: pointer;
      display: flex; align-items: center; justify-content: center;
    }
    .dm-cross-inner {
      position: relative; width: 42px; height: 42px; border-radius: 14px;
      background: linear-gradient(135deg, #FF007F 0%, #f97316 100%);
      border: 2px solid #fff;
      display: flex; align-items: center; justify-content: center;
      box-shadow: 0 4px 16px rgba(255,0,127,0.55);
      animation: dmCrossPulse 2.4s infinite ease-in-out;
      box-sizing: border-box;
    }
    .dm-cross-count {
      position: absolute; top: -7px; left: -7px;
      min-width: 19px; height: 19px; padding: 0 4px; border-radius: 999px;
      background: #09090b; border: 1.5px solid #fbbf24; color: #fde68a;
      font-family: system-ui, -apple-system, sans-serif;
      font-size: 9px; font-weight: 900;
      display: flex; align-items: center; justify-content: center; pointer-events: none;
    }
    .dm-cross-av {
      position: absolute; bottom: -4px; right: -4px;
      width: 20px; height: 20px; border-radius: 50%; object-fit: cover;
      border: 1.5px solid #09090b; pointer-events: none;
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
    /* Kök MapLibre marker div'i transform animasyonu içermez; tüm animasyon iç sarmalayıcıdadır */
    .dm-landing-root {
      width: 72px; height: 72px; pointer-events: none;
      display: flex; align-items: center; justify-content: center;
    }
    .dm-landing-inner {
      position: relative; width: 72px; height: 72px;
      display: flex; align-items: center; justify-content: center;
    }
    .dm-radar-ring {
      position: absolute; width: 34px; height: 34px; border-radius: 50%;
      border: 2.5px solid #FF007F; background: rgba(255, 0, 127, 0.14);
      animation: dmRadarExpand 1.35s cubic-bezier(0.16, 1, 0.3, 1) infinite;
    }
    .dm-radar-ring-2 {
      border-color: #38bdf8; background: rgba(56, 189, 248, 0.1);
      animation-delay: 0.42s;
    }
    .dm-radar-ring-3 {
      border-color: #c084fc; background: transparent;
      animation-delay: 0.84s;
    }
    .dm-radar-core {
      position: relative; z-index: 3; width: 16px; height: 16px;
      border-radius: 50%; background: #FF007F; border: 3px solid #ffffff;
      animation: dmCoreBeat 1.1s ease-in-out infinite;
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
      var flightTimers = [];
      var flightSeq = 0;
      var landingMarker = null;

      function clearFlight(keepLanding) {
        for (var i = 0; i < flightTimers.length; i++) clearTimeout(flightTimers[i]);
        flightTimers = [];
        if (!keepLanding && landingMarker) {
          landingMarker.remove();
          landingMarker = null;
        }
      }

      function haversineKm(lat1, lng1, lat2, lng2) {
        var R = 6371;
        var toRad = function(d) { return (d * Math.PI) / 180; };
        var dLat = toRad(lat2 - lat1);
        var dLng = toRad(lng2 - lng1);
        var a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
          Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
        return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
      }

      function computeBearing(fromLat, fromLng, toLat, toLng) {
        if (Math.abs(toLat - fromLat) < 1e-6 && Math.abs(toLng - fromLng) < 1e-6) return 35;
        var toRad = function(d) { return (d * Math.PI) / 180; };
        var toDeg = function(r) { return (r * 180) / Math.PI; };
        var phi1 = toRad(fromLat), phi2 = toRad(toLat), lam = toRad(toLng - fromLng);
        var y = Math.sin(lam) * Math.cos(phi2);
        var x = Math.cos(phi1) * Math.sin(phi2) - Math.sin(phi1) * Math.cos(phi2) * Math.cos(lam);
        return (toDeg(Math.atan2(y, x)) + 360) % 360;
      }

      function runCinematicFlight(lat, lng, targetZoom) {
        if (!map) return;
        clearFlight(false);
        var id = ++flightSeq;
        var finalZoom = Math.max(4, Math.min(17, targetZoom || 13.5));
        var c = map.getCenter();
        var curZoom = map.getZoom();
        var curBearing = map.getBearing();
        var distKm = haversineKm(c.lat, c.lng, lat, lng);
        var bearingDeg = computeBearing(c.lat, c.lng, lat, lng);
        var isShort = distKm < 2.5 && curZoom >= 10.5;

        var zoomOutMs = isShort ? 280 : 840;
        var flightDurationMs = isShort ? 660 : 1650;
        var worldZoom = isShort ? Math.max(9.5, curZoom - 1.6) : (distKm > 150 ? 1.8 : 2.6);
        var spinBearing = curBearing + (isShort ? 14 : 42);
        var spinPitch = isShort ? 22 : 44;

        // 1. Aşama: Uzaklaşma ve Dünya Dönüşü (bearing + pitch)
        postRN({
          type: "flightPhase",
          id: id,
          phase: "zoomout",
          bearingDeg: bearingDeg,
          isShort: isShort,
          flightDurationMs: flightDurationMs
        });
        map.easeTo({
          center: [c.lng, c.lat],
          zoom: worldZoom,
          bearing: spinBearing,
          pitch: spinPitch,
          duration: zoomOutMs,
          essential: true
        });

        // 2. Aşama: Kavisli Uçuş & Yönlü Uçak İkonu
        flightTimers.push(setTimeout(function() {
          if (flightSeq !== id) return;
          postRN({
            type: "flightPhase",
            id: id,
            phase: "flying",
            bearingDeg: bearingDeg,
            isShort: isShort,
            flightDurationMs: flightDurationMs
          });
          map.flyTo({
            center: [lng, lat],
            zoom: finalZoom,
            bearing: 0,
            pitch: 0,
            curve: isShort ? 1.25 : 1.55,
            duration: flightDurationMs,
            essential: true
          });
        }, zoomOutMs));

        // 3. Aşama: İniş — Uçak fade-out + Kullanıcı Pininde Radar/Pulse Halkası
        flightTimers.push(setTimeout(function() {
          if (flightSeq !== id) return;
          postRN({
            type: "flightPhase",
            id: id,
            phase: "landing",
            bearingDeg: bearingDeg,
            isShort: isShort,
            flightDurationMs: flightDurationMs
          });
        }, zoomOutMs + Math.max(250, flightDurationMs - 260)));

        flightTimers.push(setTimeout(function() {
          if (flightSeq !== id) return;
          var root = document.createElement("div");
          root.className = "dm-landing-root";
          root.innerHTML =
            '<div class="dm-landing-inner">' +
            '<span class="dm-radar-ring"></span>' +
            '<span class="dm-radar-ring dm-radar-ring-2"></span>' +
            '<span class="dm-radar-ring dm-radar-ring-3"></span>' +
            '<span class="dm-radar-core"></span>' +
            '</div>';
          landingMarker = new maplibregl.Marker({ element: root, anchor: "center" })
            .setLngLat([lng, lat])
            .addTo(map);
        }, zoomOutMs + flightDurationMs - 80));

        flightTimers.push(setTimeout(function() {
          if (flightSeq !== id) return;
          postRN({ type: "flightPhase", id: id, phase: "idle" });
        }, zoomOutMs + flightDurationMs + 220));

        flightTimers.push(setTimeout(function() {
          if (landingMarker) {
            landingMarker.remove();
            landingMarker = null;
          }
        }, zoomOutMs + flightDurationMs + 2550));
      }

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

        (data.crossings || []).forEach(function(c) {
          var xKey = "x-" + c.id;
          nextKeys.add(xKey);
          var xSig = "x:" + c.id + ":" + c.count + ":" + (c.thumb || "");
          upsert(xKey, c.lng, c.lat, xSig, function() {
            var root = document.createElement("div");
            root.className = "dm-cross-root";
            var av = c.thumb ? '<img class="dm-cross-av" src="' + esc(c.thumb) + '" />' : "";
            root.innerHTML =
              '<div class="dm-cross-inner">' +
              '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" style="pointer-events:none;"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>' +
              '<span class="dm-cross-count">' + c.count + 'x</span>' + av +
              '</div>';
            root.addEventListener("click", function(ev) {
              ev.stopPropagation();
              postRN({ type: "crossingPress", id: c.id });
            });
            return root;
          });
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
            clearFlight(true);
            postRN({ type: "flightPhase", id: ++flightSeq, phase: "idle" });
            map.easeTo({
              center: [msg.lng, msg.lat],
              zoom: Math.max(2, Math.min(18, msg.zoom || 13)),
              bearing: 0,
              pitch: 0,
              duration: 420
            });
          } else if (msg.type === "cinematicFlyTo" && map) {
            runCinematicFlight(msg.lat, msg.lng, msg.zoom);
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
            minZoom: 1.4,
            maxZoom: 18,
            pitchWithRotate: false,
            dragRotate: false,
            touchPitch: false,
            maxPitch: 55,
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
        map.on("dragstart", function() {
          clearFlight(true);
          postRN({ type: "flightPhase", id: ++flightSeq, phase: "idle" });
          if (map.getPitch() > 0 || map.getBearing() !== 0) {
            map.easeTo({ pitch: 0, bearing: 0, duration: 240 });
          }
        });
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
    const webViewRef = useRef<any>(null);
    const readyRef = useRef(false);
    const [mapReady, setMapReady] = useState(false);
    const [bounds, setBounds] = useState<MapBounds | null>(null);
    const [flightState, setFlightState] = useState<FlightOverlayState | null>(null);

    const onUserPressRef = useRef(onUserPress);
    const onVibePressRef = useRef(onVibePress);
    const onCrossingPressRef = useRef(onCrossingPress);
    const onBoundsChangeRef = useRef(onBoundsChange);
    const onMapPressRef = useRef(onMapPress);
    const crossingsRef = useRef(crossings);
    onUserPressRef.current = onUserPress;
    onVibePressRef.current = onVibePress;
    onCrossingPressRef.current = onCrossingPress;
    onBoundsChangeRef.current = onBoundsChange;
    onMapPressRef.current = onMapPress;
    crossingsRef.current = crossings;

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
        crossings: visibleCrossings.map((c) => ({
          id: c.id,
          lat: c.last_lat,
          lng: c.last_lng,
          count: c.crossing_count,
          thumb: optimizeImageUrl(c.user.avatar_url, "pin"),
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
    }, [clusteredUsers, visibleVibes, visibleCrossings, destinationMarker, pickedSpot]);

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
        cinematicFlyToLocation(lat, lng, targetZoom = 13.5) {
          webViewRef.current?.postMessage(
            JSON.stringify({ type: "cinematicFlyTo", lat, lng, zoom: targetZoom })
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
            setMapReady(true);
            pushSyncToWebView();
          } else if (msg.type === "bounds" && msg.bounds) {
            setBounds(msg.bounds);
            onBoundsChangeRef.current?.(msg.bounds);
          } else if (msg.type === "userPress" && msg.id) {
            onUserPressRef.current(msg.id);
          } else if (msg.type === "vibePress" && msg.id) {
            onVibePressRef.current(msg.id);
          } else if (msg.type === "crossingPress" && msg.id) {
            const found = crossingsRef.current.find((c) => c.id === msg.id);
            if (found) onCrossingPressRef.current?.(found);
          } else if (msg.type === "mapPress") {
            onMapPressRef.current?.({ lat: msg.lat, lng: msg.lng });
          } else if (msg.type === "flightPhase") {
            if (msg.phase === "idle") {
              setFlightState(null);
            } else {
              if (msg.phase === "landing") {
                void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
              }
              setFlightState({
                id: Number(msg.id) || Date.now(),
                phase: msg.phase,
                bearingDeg: Number(msg.bearingDeg) || 35,
                isShort: Boolean(msg.isShort),
                flightDurationMs: Number(msg.flightDurationMs) || 1500,
              });
            }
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
        <MapFlightOverlay flight={flightState} />
        {!mapReady ? <AppLoader overlay size="lg" /> : null}
      </View>
    );
  }
);
