import type {
  AirspaceFilter,
  AltitudeUnit,
  DistanceUnit,
  LatLon,
  LeagueCode,
  SpeedUnit,
  Units,
  VarioUnit,
} from '../types/flyxc';
import { DEFAULT_UNITS, LEAGUES } from './units';

export const FREE_FLIGHT_FILTER: AirspaceFilter = {
  classes: ['A', 'B', 'C', 'D', 'E', 'SUA'],
  types: ['Prohibited', 'Restricted', 'Danger', 'CTR', 'TMA', 'TMZ', 'RMZ', 'ATZ', 'Protected'],
  showOpenClassE: false,
};

export const FULL_VFR_FILTER: AirspaceFilter = {
  classes: ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'SUA'],
  types: [
    'Prohibited',
    'Restricted',
    'Danger',
    'CTR',
    'TMA',
    'TMZ',
    'RMZ',
    'ATZ',
    'Gliding',
    'Protected',
    'Warning',
    'Other',
  ],
  showOpenClassE: true,
};

function safeGet(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(key: string, val: string): void {
  try {
    window.localStorage.setItem(key, val);
  } catch {
    // ignore quota / private mode
  }
}

export function loadUnits(): Units {
  const distance = safeGet('unit.distance');
  const speed = safeGet('unit.speed');
  const altitude = safeGet('unit.altitude');
  const vario = safeGet('unit.vario');
  return {
    distance: (distance === 'mi' ? 'mi' : 'km') as DistanceUnit,
    speed: (speed === 'mi/h' ? 'mi/h' : 'km/h') as SpeedUnit,
    altitude: (altitude === 'ft' ? 'ft' : 'm') as AltitudeUnit,
    vario: (vario === 'ft/min' ? 'ft/min' : 'm/s') as VarioUnit,
  };
}

export function saveUnits(units: Units): void {
  safeSet('unit.distance', units.distance);
  safeSet('unit.speed', units.speed);
  safeSet('unit.altitude', units.altitude);
  safeSet('unit.vario', units.vario);
}

export function loadLeague(): LeagueCode {
  const urlLeague = new URLSearchParams(window.location.search).get('l');
  const raw = urlLeague || safeGet('league') || 'xc';
  return (LEAGUES.some((l) => l.code === raw) ? raw : 'xc') as LeagueCode;
}

export function saveLeague(league: LeagueCode): void {
  safeSet('league', league);
}

export function loadLockPilot(): boolean {
  const raw = safeGet('track.lock-pilot');
  return raw === null ? true : raw === 'true';
}

export function saveLockPilot(lock: boolean): void {
  safeSet('track.lock-pilot', String(lock));
}

export function loadAirspaceUse3d(): boolean {
  const raw = safeGet('airspaceUse3d');
  return raw === null ? true : raw === 'true';
}

export function saveAirspaceUse3d(use3d: boolean): void {
  safeSet('airspaceUse3d', String(use3d));
}

export function loadAirspaceFilter(): AirspaceFilter {
  const raw = safeGet('airspaceFilter');
  if (!raw) return { ...FREE_FLIGHT_FILTER, classes: [...FREE_FLIGHT_FILTER.classes], types: [...FREE_FLIGHT_FILTER.types] };
  try {
    const parsed = JSON.parse(raw) as Partial<AirspaceFilter>;
    if (Array.isArray(parsed.classes) && Array.isArray(parsed.types)) {
      return {
        classes: parsed.classes,
        types: parsed.types,
        showOpenClassE: Boolean(parsed.showOpenClassE),
      };
    }
  } catch {
    // ignore malformed json
  }
  return { ...FREE_FLIGHT_FILTER, classes: [...FREE_FLIGHT_FILTER.classes], types: [...FREE_FLIGHT_FILTER.types] };
}

export function saveAirspaceFilter(filter: AirspaceFilter): void {
  safeSet('airspaceFilter', JSON.stringify(filter));
}

export function loadSavedLocation(): LatLon | null {
  const latStr = safeGet('init.lat');
  const lonStr = safeGet('init.lon');
  if (!latStr || !lonStr) return null;
  const lat = Number(latStr);
  const lon = Number(lonStr);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  return { lat, lon };
}

export function saveLocation(pos: LatLon): void {
  safeSet('init.lat', pos.lat.toFixed(5));
  safeSet('init.lon', pos.lon.toFixed(5));
}

export function parseInitialUrlState(): {
  view3d: boolean;
  encodedRoute: string;
  speedKmh: number;
  lat: number | null;
  lon: number | null;
  zoom: number | null;
} {
  const params = new URLSearchParams(window.location.search);
  const view3d = params.has('3d') || window.location.pathname === '/3d';
  const encodedRoute = params.get('p') ?? '';
  const speedRaw = Number(params.get('s'));
  const speedKmh = Number.isFinite(speedRaw) && speedRaw >= 5 && speedRaw <= 150 ? speedRaw : 20;
  const latRaw = params.get('lat');
  const lonRaw = params.get('lon');
  const zRaw = params.get('z');
  const lat = latRaw !== null && Number.isFinite(Number(latRaw)) ? Number(latRaw) : null;
  const lon = lonRaw !== null && Number.isFinite(Number(lonRaw)) ? Number(lonRaw) : null;
  const zoom = zRaw !== null && Number.isFinite(Number(zRaw)) ? Number(zRaw) : null;
  return { view3d, encodedRoute, speedKmh, lat, lon, zoom };
}

export function syncUrlParams(updates: Record<string, string | boolean | null>): void {
  try {
    const url = new URL(window.location.href);
    for (const [k, v] of Object.entries(updates)) {
      if (v === null || v === false || v === '') {
        url.searchParams.delete(k);
      } else if (v === true) {
        url.searchParams.set(k, '');
      } else {
        url.searchParams.set(k, v);
      }
    }
    const qs = url.searchParams.toString().replace(/=(&|$)/g, '$1');
    const nextHref = `${url.pathname}${qs ? `?${qs}` : ''}${url.hash}`;
    window.history.replaceState({}, '', nextHref);
  } catch {
    // ignore history errors
  }
}

export { DEFAULT_UNITS };
