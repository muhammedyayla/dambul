import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";
import { View } from "react-native";
import * as Haptics from "expo-haptics";
import { WebView, type WebViewMessageEvent } from "react-native-webview";

const NativeWebView = WebView as unknown as React.ComponentType<any>;
import { API_BASE } from "../api";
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

function getDevAllowedApiOrigin(): string {
  if (!__DEV__ || !API_BASE) return "";
  try {
    const parsed = new URL(API_BASE);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.origin;
    }
  } catch {
    /* ignore invalid API_BASE */
  }
  return "";
}

function safeImageUrl(raw: string | null | undefined): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || /[\u0000-\u001f\u007f\\]/.test(trimmed)) return null;

  let candidate = trimmed;
  if (candidate.startsWith("/uploads/")) {
    if (candidate.startsWith("//") || candidate.includes("..")) return null;
    if (!API_BASE) return null;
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
      const devOrigin = getDevAllowedApiOrigin();
      if (devOrigin && parsed.origin === devOrigin && parsed.pathname.startsWith("/uploads/")) {
        return parsed.href;
      }
    }
  } catch {
    return null;
  }
  return null;
}

function isFiniteCoord(lat: unknown, lng: unknown): boolean {
  return (
    typeof lat === "number" &&
    typeof lng === "number" &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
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

function buildMapHtml(initialLat: number, initialLng: number, initialZoom: number): string {
  const safeLat = Number.isFinite(initialLat) ? initialLat : 41.018;
  const safeLng = Number.isFinite(initialLng) ? initialLng : 29.005;
  const safeZoom = Math.max(3, Math.min(18, Number.isFinite(initialZoom) ? initialZoom : 11));
  const isDevLiteral = __DEV__ ? "true" : "false";
  const devApiOriginLiteral = JSON.stringify(getDevAllowedApiOrigin());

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
          var inner = document.createElement("div");
          inner.className = "dm-landing-inner";
          var r1 = document.createElement("span");
          r1.className = "dm-radar-ring";
          var r2 = document.createElement("span");
          r2.className = "dm-radar-ring dm-radar-ring-2";
          var r3 = document.createElement("span");
          r3.className = "dm-radar-ring dm-radar-ring-3";
          var core = document.createElement("span");
          core.className = "dm-radar-core";
          inner.appendChild(r1);
          inner.appendChild(r2);
          inner.appendChild(r3);
          inner.appendChild(core);
          root.appendChild(inner);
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

      var IS_DEV = ${isDevLiteral};
      var DEV_API_ORIGIN = ${devApiOriginLiteral};

      function esc(str) {
        return String(str || "")
          .replace(/&/g, "&amp;")
          .replace(/</g, "&lt;")
          .replace(/>/g, "&gt;")
          .replace(/"/g, "&quot;")
          .replace(/'/g, "&#39;");
      }

      function safeImgUrl(url) {
        if (typeof url !== "string") return "";
        var trimmed = url.trim();
        if (!trimmed || /[\u0000-\u001f\u007f\\]/.test(trimmed)) return "";
        try {
          var parsed = new URL(trimmed);
          if (parsed.protocol === "https:") return parsed.href;
          if (IS_DEV && parsed.protocol === "http:") {
            var host = parsed.hostname.toLowerCase();
            if (host === "localhost" || host === "127.0.0.1") return parsed.href;
            if (DEV_API_ORIGIN && parsed.origin === DEV_API_ORIGIN && parsed.pathname.indexOf("/uploads/") === 0) {
              return parsed.href;
            }
          }
        } catch (e) {}
        return "";
      }

      function isValidCoord(lat, lng) {
        return (
          typeof lat === "number" &&
          typeof lng === "number" &&
          isFinite(lat) &&
          isFinite(lng) &&
          lat >= -90 &&
          lat <= 90 &&
          lng >= -180 &&
          lng <= 180
        );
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
        if (!data || typeof data !== "object" || Array.isArray(data)) return;
        if (!map) { pendingSync = data; return; }
        var nextKeys = new Set();

        var clusters = Array.isArray(data.clusters) ? data.clusters : [];
        clusters.forEach(function(entry) {
          if (!entry || typeof entry !== "object") return;
          if (entry.kind === "single" && entry.item && typeof entry.item === "object") {
            var u = entry.item;
            if (typeof u.id !== "string" || !u.id || !isValidCoord(u.lat, u.lng)) return;
            var key = "u-" + u.id;
            nextKeys.add(key);
            var thumbUrl = safeImgUrl(u.thumb);
            var verified = Boolean(u.verified);
            var initialChar = String(u.name || "?").slice(0, 1).toUpperCase();
            var sig = "u:" + u.id + ":" + thumbUrl + ":" + (verified ? 1 : 0) + ":" + initialChar;
            upsert(key, u.lng, u.lat, sig, function() {
              var div = document.createElement("div");
              div.className = "dm-pin dm-user" + (verified ? " verified" : "");
              if (thumbUrl) {
                var img = document.createElement("img");
                img.src = thumbUrl;
                img.alt = "";
                img.width = 44;
                img.height = 44;
                img.decoding = "async";
                div.appendChild(img);
              } else {
                var sp = document.createElement("span");
                sp.textContent = initialChar;
                div.appendChild(sp);
              }
              div.addEventListener("click", function(ev) {
                ev.stopPropagation();
                postRN({ type: "userPress", id: u.id });
              });
              return div;
            });
          } else if (entry.kind === "cluster" && typeof entry.id === "string" && entry.id && isValidCoord(entry.lat, entry.lng)) {
            var cKey = entry.id;
            nextKeys.add(cKey);
            var cThumb = safeImgUrl(entry.thumb);
            var cCount = Math.max(0, Math.floor(Number(entry.count) || 0));
            var cSig = "c:" + cCount + ":" + cThumb;
            upsert(cKey, entry.lng, entry.lat, cSig, function() {
              var div = document.createElement("div");
              div.className = "dm-pin dm-cluster";
              if (cThumb) {
                var bgImg = document.createElement("img");
                bgImg.src = cThumb;
                bgImg.alt = "";
                bgImg.width = 44;
                bgImg.height = 44;
                bgImg.decoding = "async";
                div.appendChild(bgImg);
              }
              var countEl = document.createElement("span");
              countEl.textContent = "+" + cCount;
              div.appendChild(countEl);
              div.addEventListener("click", function(ev) {
                ev.stopPropagation();
                map.easeTo({ center: [entry.lng, entry.lat], zoom: Math.min(15.5, map.getZoom() + 2), duration: 350 });
              });
              return div;
            });
          }
        });

        var crossingsList = Array.isArray(data.crossings) ? data.crossings : [];
        crossingsList.forEach(function(c) {
          if (!c || typeof c !== "object" || typeof c.id !== "string" || !c.id || !isValidCoord(c.lat, c.lng)) return;
          var xKey = "x-" + c.id;
          nextKeys.add(xKey);
          var xThumb = safeImgUrl(c.thumb);
          var xCount = Math.max(0, Math.floor(Number(c.count) || 0));
          var xSig = "x:" + c.id + ":" + xCount + ":" + xThumb;
          upsert(xKey, c.lng, c.lat, xSig, function() {
            var root = document.createElement("div");
            root.className = "dm-cross-root";
            var inner = document.createElement("div");
            inner.className = "dm-cross-inner";

            var svgNS = "http://www.w3.org/2000/svg";
            var svg = document.createElementNS(svgNS, "svg");
            svg.setAttribute("width", "20");
            svg.setAttribute("height", "20");
            svg.setAttribute("viewBox", "0 0 24 24");
            svg.setAttribute("fill", "none");
            svg.setAttribute("stroke", "#ffffff");
            svg.setAttribute("stroke-width", "3.2");
            svg.setAttribute("stroke-linecap", "round");
            svg.setAttribute("stroke-linejoin", "round");
            svg.style.pointerEvents = "none";

            var l1 = document.createElementNS(svgNS, "line");
            l1.setAttribute("x1", "18");
            l1.setAttribute("y1", "6");
            l1.setAttribute("x2", "6");
            l1.setAttribute("y2", "18");
            svg.appendChild(l1);

            var l2 = document.createElementNS(svgNS, "line");
            l2.setAttribute("x1", "6");
            l2.setAttribute("y1", "6");
            l2.setAttribute("x2", "18");
            l2.setAttribute("y2", "18");
            svg.appendChild(l2);

            inner.appendChild(svg);

            var countBadge = document.createElement("span");
            countBadge.className = "dm-cross-count";
            countBadge.textContent = xCount + "x";
            inner.appendChild(countBadge);

            if (xThumb) {
              var avImg = document.createElement("img");
              avImg.className = "dm-cross-av";
              avImg.src = xThumb;
              avImg.alt = "";
              avImg.decoding = "async";
              inner.appendChild(avImg);
            }

            root.appendChild(inner);
            root.addEventListener("click", function(ev) {
              ev.stopPropagation();
              postRN({ type: "crossingPress", id: c.id });
            });
            return root;
          });
        });

        var vibesList = Array.isArray(data.vibes) ? data.vibes : [];
        vibesList.forEach(function(v) {
          if (!v || typeof v !== "object" || typeof v.id !== "string" || !v.id || !isValidCoord(v.lat, v.lng)) return;
          var vKey = "v-" + v.id;
          nextKeys.add(vKey);
          var count = Math.max(0, Math.floor(Number(v.count) || 0));
          var emojiText = String(v.emoji || "🔥").slice(0, 12);
          var vSig = "v:" + v.id + ":" + emojiText + ":" + count;
          upsert(vKey, v.lng, v.lat, vSig, function() {
            var div = document.createElement("div");
            div.className = "dm-pin dm-emoji";
            var emojiEl = document.createElement("span");
            emojiEl.className = "dm-emoji-char";
            emojiEl.textContent = emojiText;
            div.appendChild(emojiEl);
            if (count > 0) {
              var badgeEl = document.createElement("span");
              badgeEl.className = "dm-emoji-badge";
              badgeEl.textContent = count > 99 ? "99+" : String(count);
              div.appendChild(badgeEl);
            }
            div.addEventListener("click", function(ev) {
              ev.stopPropagation();
              postRN({ type: "vibePress", id: v.id });
            });
            return div;
          });
        });

        if (data.dest && typeof data.dest === "object" && isValidCoord(data.dest.lat, data.dest.lng)) {
          nextKeys.add("dest");
          var destTitle = String(data.dest.title || "").slice(0, 80);
          var dSig = "d:" + destTitle;
          upsert("dest", data.dest.lng, data.dest.lat, dSig, function() {
            var div = document.createElement("div");
            div.className = "dm-dest";
            div.textContent = "📍 " + destTitle;
            return div;
          });
        }

        if (data.spot && typeof data.spot === "object" && isValidCoord(data.spot.lat, data.spot.lng)) {
          nextKeys.add("spot");
          var sEmoji = String(data.spot.emoji || "📍").slice(0, 12);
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

      function handleMsg(event) {
        try {
          if (!event) return;
          if (
            typeof event.origin === "string" &&
            event.origin !== "" &&
            event.origin !== "null" &&
            event.origin !== "about:blank"
          ) {
            return;
          }
          var raw = event.data;
          if (typeof raw !== "string" || raw.length === 0 || raw.length > 500000) return;
          var msg = JSON.parse(raw);
          if (!msg || typeof msg !== "object" || Array.isArray(msg) || typeof msg.type !== "string") {
            return;
          }
          if (msg.type === "sync") {
            if (!msg.payload || typeof msg.payload !== "object" || Array.isArray(msg.payload)) return;
            syncData(msg.payload);
          } else if (msg.type === "flyTo" && map) {
            if (!isValidCoord(msg.lat, msg.lng)) return;
            var flyZoom = msg.zoom == null ? 13 : Number(msg.zoom);
            if (!isFinite(flyZoom)) return;
            clearFlight(true);
            postRN({ type: "flightPhase", id: ++flightSeq, phase: "idle" });
            map.easeTo({
              center: [msg.lng, msg.lat],
              zoom: Math.max(2, Math.min(18, flyZoom)),
              bearing: 0,
              pitch: 0,
              duration: 420
            });
          } else if (msg.type === "cinematicFlyTo" && map) {
            if (!isValidCoord(msg.lat, msg.lng)) return;
            var cinZoom = msg.zoom == null ? 13.5 : Number(msg.zoom);
            if (!isFinite(cinZoom)) return;
            runCinematicFlight(msg.lat, msg.lng, cinZoom);
          }
        } catch (e) {}
      }

      window.addEventListener("message", handleMsg);
      document.addEventListener("message", handleMsg);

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
                  thumb: safeImageUrl(optimizeImageUrl(entry.item.avatar_url, "pin")),
                },
              }
            : {
                kind: "cluster",
                id: entry.id,
                lat: entry.lat,
                lng: entry.lng,
                count: Math.max(0, Math.floor(Number(entry.count) || 0)),
                thumb: safeImageUrl(optimizeImageUrl(entry.items[0]?.avatar_url, "pin")),
              }
        ),
        vibes: visibleVibes.map((v) => ({
          id: v.id,
          lat: v.lat,
          lng: v.lng,
          emoji: getEmojiForVibe(v),
          count: Math.max(0, Math.floor(Number(v.message_count) || 0)),
        })),
        crossings: visibleCrossings.map((c) => ({
          id: c.id,
          lat: c.last_lat,
          lng: c.last_lng,
          count: Math.max(0, Math.floor(Number(c.crossing_count) || 0)),
          thumb: safeImageUrl(optimizeImageUrl(c.user.avatar_url, "pin")),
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
          const raw = event?.nativeEvent?.data;
          if (typeof raw !== "string" || raw.length === 0 || raw.length > 100000) return;
          const msg = JSON.parse(raw);
          if (!msg || typeof msg !== "object" || Array.isArray(msg) || typeof msg.type !== "string") {
            return;
          }
          if (msg.type === "ready") {
            readyRef.current = true;
            setMapReady(true);
            pushSyncToWebView();
          } else if (msg.type === "bounds" && msg.bounds && typeof msg.bounds === "object") {
            const b = msg.bounds;
            if (
              typeof b.minLat === "number" &&
              typeof b.maxLat === "number" &&
              typeof b.minLng === "number" &&
              typeof b.maxLng === "number" &&
              typeof b.latitudeDelta === "number" &&
              typeof b.longitudeDelta === "number" &&
              Number.isFinite(b.minLat) &&
              Number.isFinite(b.maxLat) &&
              Number.isFinite(b.minLng) &&
              Number.isFinite(b.maxLng) &&
              Number.isFinite(b.latitudeDelta) &&
              Number.isFinite(b.longitudeDelta)
            ) {
              const cleanBounds: MapBounds = {
                minLat: b.minLat,
                maxLat: b.maxLat,
                minLng: b.minLng,
                maxLng: b.maxLng,
                latitudeDelta: b.latitudeDelta,
                longitudeDelta: b.longitudeDelta,
              };
              setBounds(cleanBounds);
              onBoundsChangeRef.current?.(cleanBounds);
            }
          } else if (msg.type === "userPress" && typeof msg.id === "string" && msg.id.length > 0 && msg.id.length <= 128) {
            onUserPressRef.current(msg.id);
          } else if (msg.type === "vibePress" && typeof msg.id === "string" && msg.id.length > 0 && msg.id.length <= 128) {
            onVibePressRef.current(msg.id);
          } else if (msg.type === "crossingPress" && typeof msg.id === "string" && msg.id.length > 0 && msg.id.length <= 128) {
            const found = crossingsRef.current.find((c) => c.id === msg.id);
            if (found) onCrossingPressRef.current?.(found);
          } else if (msg.type === "mapPress" && isFiniteCoord(msg.lat, msg.lng)) {
            onMapPressRef.current?.({ lat: msg.lat, lng: msg.lng });
          } else if (msg.type === "flightPhase") {
            if (msg.phase === "idle") {
              setFlightState(null);
            } else if (msg.phase === "zoomout" || msg.phase === "flying" || msg.phase === "landing") {
              if (msg.phase === "landing") {
                void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
              }
              setFlightState({
                id: Number(msg.id) || Date.now(),
                phase: msg.phase,
                bearingDeg: Number.isFinite(Number(msg.bearingDeg)) ? Number(msg.bearingDeg) : 35,
                isShort: Boolean(msg.isShort),
                flightDurationMs: Number.isFinite(Number(msg.flightDurationMs)) ? Number(msg.flightDurationMs) : 1500,
              });
            }
          }
        } catch {
          /* ignore malformed message */
        }
      },
      [pushSyncToWebView]
    );

    const handleShouldStartLoadWithRequest = useCallback((req: { url?: string }) => {
      const url = typeof req?.url === "string" ? req.url : "";
      return url === "about:blank" || url.startsWith("data:text/html");
    }, []);

    return (
      <View
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: "#09090b",
        }}
      >
        <NativeWebView
          ref={webViewRef}
          source={htmlSource}
          originWhitelist={["about:blank", "https://*", "http://localhost*", "http://127.0.0.1*"]}
          allowFileAccess={false}
          allowFileAccessFromFileURLs={false}
          allowUniversalAccessFromFileURLs={false}
          onShouldStartLoadWithRequest={handleShouldStartLoadWithRequest}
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
