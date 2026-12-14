import type { LatLon } from '../types/flyxc';

/**
 * Fetches real terrain elevation (meters MSL, Copernicus DEM) from Open-Meteo's free keyless API.
 * Returns null entries if offline or if the API is unreachable — never fabricates synthetic elevations.
 */
export async function fetchElevations(points: LatLon[]): Promise<Array<number | null>> {
  if (points.length === 0) return [];

  // Open-Meteo elevation API accepts up to 100 coordinates per request.
  const MAX_BATCH = 80;
  const results: Array<number | null> = new Array(points.length).fill(null);

  for (let start = 0; start < points.length; start += MAX_BATCH) {
    const slice = points.slice(start, start + MAX_BATCH);
    const lats = slice.map((p) => p.lat.toFixed(5)).join(',');
    const lons = slice.map((p) => p.lon.toFixed(5)).join(',');
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 6000);
      const resp = await fetch(
        `https://api.open-meteo.com/v1/elevation?latitude=${lats}&longitude=${lons}`,
        { signal: controller.signal },
      );
      clearTimeout(timer);
      if (!resp.ok) continue;
      const json = (await resp.json()) as { elevation?: number[] };
      if (Array.isArray(json.elevation)) {
        json.elevation.forEach((val, idx) => {
          if (Number.isFinite(val)) {
            results[start + idx] = Math.round(val);
          }
        });
      }
    } catch {
      // Leave null on network failure; never synthesize elevation
    }
  }

  return results;
}
