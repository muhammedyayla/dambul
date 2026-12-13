export type GeoPoint = {
  id: string;
  lat: number;
  lng: number;
};

export type MapBounds = {
  minLat: number;
  maxLat: number;
  minLng: number;
  maxLng: number;
  latitudeDelta: number;
  longitudeDelta: number;
};

export type ClusterItem<T extends GeoPoint> =
  | { kind: "single"; item: T }
  | { kind: "cluster"; id: string; lat: number; lng: number; count: number; items: T[] };

/** Zoom (8..17) -> latitudeDelta/longitudeDelta */
export function zoomToDelta(zoom: number): number {
  const clamped = Math.max(8, Math.min(17, Number.isFinite(zoom) ? zoom : 11));
  return Number((360 / Math.pow(2, clamped)).toFixed(4));
}

/** Delta -> yaklaşık Web Mercator zoom seviyesi */
export function deltaToZoom(delta: number): number {
  if (!Number.isFinite(delta) || delta <= 0) return 11;
  return Math.max(4, Math.min(18, Math.log2(360 / delta)));
}

/** Sadece görünür viewport (ve %25 tampon) içindeki noktaları döndürür */
export function filterByBounds<T extends GeoPoint>(items: T[], bounds: MapBounds | null): T[] {
  if (!bounds) return items;
  const padLat = Math.max(bounds.latitudeDelta * 0.25, 0.01);
  const padLng = Math.max(bounds.longitudeDelta * 0.25, 0.01);
  const minLat = bounds.minLat - padLat;
  const maxLat = bounds.maxLat + padLat;
  const minLng = bounds.minLng - padLng;
  const maxLng = bounds.maxLng + padLng;

  return items.filter(
    (item) => item.lat >= minLat && item.lat <= maxLat && item.lng >= minLng && item.lng <= maxLng
  );
}

/** Hızlı O(N) grid tabanlı mekansal kümeleme */
export function clusterPoints<T extends GeoPoint>(
  items: T[],
  bounds: MapBounds | null
): ClusterItem<T>[] {
  const visible = filterByBounds(items, bounds);
  if (!bounds || bounds.latitudeDelta <= 0.045) {
    return visible.map((item) => ({ kind: "single", item }));
  }

  // Zoom seviyesine göre dinamik hücre boyutu
  const cellLat = Math.max(bounds.latitudeDelta / 5.5, 0.012);
  const cellLng = Math.max(bounds.longitudeDelta / 5.5, 0.012);
  const buckets = new Map<string, T[]>();

  for (const item of visible) {
    const gx = Math.floor(item.lat / cellLat);
    const gy = Math.floor(item.lng / cellLng);
    const key = `${gx}:${gy}`;
    const list = buckets.get(key);
    if (list) list.push(item);
    else buckets.set(key, [item]);
  }

  const output: ClusterItem<T>[] = [];
  for (const [key, list] of buckets.entries()) {
    if (list.length === 1) {
      output.push({ kind: "single", item: list[0] });
    } else {
      let sumLat = 0;
      let sumLng = 0;
      for (const p of list) {
        sumLat += p.lat;
        sumLng += p.lng;
      }
      output.push({
        kind: "cluster",
        id: `cluster-${key}`,
        lat: sumLat / list.length,
        lng: sumLng / list.length,
        count: list.length,
        items: list,
      });
    }
  }
  return output;
}
