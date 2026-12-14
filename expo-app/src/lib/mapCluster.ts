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

/** Sadece görünür viewport (ve %35 tampon) içindeki noktaları döndürür */
export function filterByBounds<T extends GeoPoint>(items: T[], bounds: MapBounds | null): T[] {
  if (!bounds) return items;
  const padLat = Math.max(bounds.latitudeDelta * 0.35, 0.02);
  const padLng = Math.max(bounds.longitudeDelta * 0.35, 0.02);
  const minLat = bounds.minLat - padLat;
  const maxLat = bounds.maxLat + padLat;
  const minLng = bounds.minLng - padLng;
  const maxLng = bounds.maxLng + padLng;

  return items.filter(
    (item) => item.lat >= minLat && item.lat <= maxLat && item.lng >= minLng && item.lng <= maxLng
  );
}

/**
 * Sabit dünya koordinatlı, kaydırmada (pan) ASLA kaymayan kümeleme.
 * - Hücre boyutu yalnızca tam sayı zoom seviyesine bağlıdır (pan yaparken değişmez).
 * - Şehir içi yakınlaştırmada (zoom >= 12) kullanıcılar gerçek koordinatlarında tekil pin olarak sabit kalır.
 * - Küme oluşsa bile tüm liste üzerinden hesaplandığı için kenardan yeni pin girince merkez zıplamaz.
 */
export function clusterPoints<T extends GeoPoint>(
  items: T[],
  bounds: MapBounds | null
): ClusterItem<T>[] {
  const visible = filterByBounds(items, bounds);
  if (!bounds) {
    return visible.map((item) => ({ kind: "single", item }));
  }

  const zoomInt = Math.floor(deltaToZoom(bounds.latitudeDelta));
  // Yakın zoom seviyelerinde (mahalle / ilçe görünümü) kullanıcılar tam koordinatında sabit durur
  if (zoomInt >= 12 || bounds.latitudeDelta <= 0.08) {
    return visible.map((item) => ({ kind: "single", item }));
  }

  // Sabit, dünya koordinatlarına kilitli ızgara (pan sırasında değişmez!)
  const fixedCell = 360 / Math.pow(2, zoomInt + 3);
  const buckets = new Map<string, T[]>();

  // Tüm items üzerinden kova oluştur ki viewport kenarında pan yaparken küme merkezleri kaymasın
  for (const item of items) {
    const gx = Math.floor((item.lat + 90) / fixedCell);
    const gy = Math.floor((item.lng + 180) / fixedCell);
    const key = `${zoomInt}:${gx}:${gy}`;
    const list = buckets.get(key);
    if (list) list.push(item);
    else buckets.set(key, [item]);
  }

  const padLat = Math.max(bounds.latitudeDelta * 0.35, 0.02);
  const padLng = Math.max(bounds.longitudeDelta * 0.35, 0.02);
  const minLat = bounds.minLat - padLat;
  const maxLat = bounds.maxLat + padLat;
  const minLng = bounds.minLng - padLng;
  const maxLng = bounds.maxLng + padLng;

  const output: ClusterItem<T>[] = [];
  for (const [key, list] of buckets.entries()) {
    if (list.length === 1) {
      const p = list[0];
      if (p.lat >= minLat && p.lat <= maxLat && p.lng >= minLng && p.lng <= maxLng) {
        output.push({ kind: "single", item: p });
      }
    } else {
      let sumLat = 0;
      let sumLng = 0;
      for (const p of list) {
        sumLat += p.lat;
        sumLng += p.lng;
      }
      const cLat = sumLat / list.length;
      const cLng = sumLng / list.length;
      if (cLat >= minLat && cLat <= maxLat && cLng >= minLng && cLng <= maxLng) {
        output.push({
          kind: "cluster",
          id: `cluster-${key}`,
          lat: cLat,
          lng: cLng,
          count: list.length,
          items: list,
        });
      }
    }
  }
  return output;
}
