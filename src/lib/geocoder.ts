export interface PlaceSuggestion {
  name: string;
  region: string;
  lat: number;
  lon: number;
  zoom?: number;
  source: 'site' | 'nominatim';
}

export const BUILTIN_FLYING_SITES: PlaceSuggestion[] = [
  { name: 'Đạ Tẻh (Đèo Con Ó)', region: 'Lâm Đồng, Viet Nam', lat: 11.6019, lon: 107.5523, zoom: 12, source: 'site' },
  { name: 'Langbiang / Đà Lạt', region: 'Lâm Đồng, Viet Nam', lat: 12.045, lon: 108.438, zoom: 12, source: 'site' },
  { name: 'Sơn Trà', region: 'Đà Nẵng, Viet Nam', lat: 16.118, lon: 108.277, zoom: 13, source: 'site' },
  { name: 'Khau Phạ / Mù Cang Chải', region: 'Yên Bái, Viet Nam', lat: 21.758, lon: 104.249, zoom: 12, source: 'site' },
  { name: 'Đồi Bù (Chương Mỹ)', region: 'Hà Nội, Viet Nam', lat: 20.848, lon: 105.552, zoom: 13, source: 'site' },
  { name: 'Annecy (Col de la Forclaz)', region: 'Haute-Savoie, France', lat: 45.808, lon: 6.245, zoom: 11.5, source: 'site' },
  { name: 'Chamonix / Mont Blanc', region: 'Haute-Savoie, France', lat: 45.9237, lon: 6.8694, zoom: 11.5, source: 'site' },
  { name: 'Saint-Hilaire-du-Touvet', region: 'Isère, France', lat: 45.308, lon: 5.887, zoom: 12, source: 'site' },
  { name: 'Argentat-sur-Dordogne', region: 'Corrèze, France', lat: 45.093, lon: 1.938, zoom: 11, source: 'site' },
  { name: 'Bassano del Grappa', region: 'Veneto, Italy', lat: 45.833, lon: 11.787, zoom: 12, source: 'site' },
  { name: 'Kössen', region: 'Tyrol, Austria', lat: 47.669, lon: 12.404, zoom: 12, source: 'site' },
  { name: 'Interlaken', region: 'Bern, Switzerland', lat: 46.686, lon: 7.863, zoom: 12, source: 'site' },
  { name: 'Piedrahíta', region: 'Ávila, Spain', lat: 40.463, lon: -5.327, zoom: 11.5, source: 'site' },
  { name: 'Ölüdeniz (Babadağ)', region: 'Muğla, Turkey', lat: 36.53, lon: 29.18, zoom: 12, source: 'site' },
  { name: 'Bir Billing', region: 'Himachal Pradesh, India', lat: 32.054, lon: 76.744, zoom: 12, source: 'site' },
  { name: 'Valle de Bravo', region: 'México, Mexico', lat: 19.195, lon: -100.131, zoom: 12, source: 'site' },
  { name: 'Torrey Pines Gliderport', region: 'California, USA', lat: 32.89, lon: -117.251, zoom: 13, source: 'site' },
];

function stripDiacritics(str: string): string {
  return str.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase();
}

export function searchLocalSites(query: string): PlaceSuggestion[] {
  const q = stripDiacritics(query.trim());
  if (!q) return [];
  return BUILTIN_FLYING_SITES.filter(
    (s) => stripDiacritics(s.name).includes(q) || stripDiacritics(s.region).includes(q),
  ).slice(0, 6);
}

export async function searchPlaces(query: string): Promise<PlaceSuggestion[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];

  // Allow direct "lat, lon" coordinate jump
  const coordMatch = trimmed.match(/^(-?\d+(?:\.\d+)?)\s*[, ]\s*(-?\d+(?:\.\d+)?)$/);
  if (coordMatch) {
    const lat = Number(coordMatch[1]);
    const lon = Number(coordMatch[2]);
    if (lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180) {
      return [
        {
          name: `${lat.toFixed(4)}, ${lon.toFixed(4)}`,
          region: 'Coordinates',
          lat,
          lon,
          zoom: 12,
          source: 'site',
        },
      ];
    }
  }

  const local = searchLocalSites(trimmed);

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    const resp = await fetch(
      `https://nominatim.openstreetmap.org/search?format=json&limit=5&q=${encodeURIComponent(trimmed)}`,
      {
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      },
    );
    clearTimeout(timer);
    if (!resp.ok) return local;
    const items = (await resp.json()) as Array<{ display_name: string; lat: string; lon: string }>;
    const remote: PlaceSuggestion[] = items.map((it) => {
      const parts = it.display_name.split(',').map((s) => s.trim());
      return {
        name: parts[0] || it.display_name,
        region: parts.slice(1, 3).join(', '),
        lat: Number(it.lat),
        lon: Number(it.lon),
        zoom: 11.5,
        source: 'nominatim',
      };
    });

    // Deduplicate local + remote
    const merged = [...local];
    for (const r of remote) {
      if (!merged.some((m) => Math.abs(m.lat - r.lat) < 0.05 && Math.abs(m.lon - r.lon) < 0.05)) {
        merged.push(r);
      }
    }
    return merged.slice(0, 7);
  } catch {
    return local;
  }
}
