import type {
  AirspaceCategory,
  AirspaceIcaoClass,
  AirspaceType,
  AirspaceZone,
} from '../types/flyxc';
import { createCirclePolygon } from './geo';

function classifyOpenAir(rawClass: string): {
  icaoClass: AirspaceIcaoClass;
  type: AirspaceType;
  category: AirspaceCategory;
} {
  const c = rawClass.trim().toUpperCase();
  if (c === 'P') return { icaoClass: 'SUA', type: 'Prohibited', category: 'prohibited' };
  if (c === 'R') return { icaoClass: 'SUA', type: 'Restricted', category: 'restricted' };
  if (c === 'Q' || c === 'DANGER') return { icaoClass: 'SUA', type: 'Danger', category: 'danger' };
  if (c === 'CTR') return { icaoClass: 'D', type: 'CTR', category: 'restricted' };
  if (c === 'TMA') return { icaoClass: 'C', type: 'TMA', category: 'restricted' };
  if (c === 'TMZ') return { icaoClass: 'SUA', type: 'TMZ', category: 'other' };
  if (c === 'RMZ') return { icaoClass: 'SUA', type: 'RMZ', category: 'other' };
  if (c === 'W' || c === 'GLIDING') return { icaoClass: 'G', type: 'Gliding', category: 'other' };
  if (c === 'A' || c === 'B' || c === 'C' || c === 'D' || c === 'E' || c === 'F' || c === 'G') {
    const category: AirspaceCategory =
      c === 'A' || c === 'B' ? 'prohibited' : c === 'C' || c === 'D' ? 'restricted' : 'other';
    const type: AirspaceType = c === 'C' || c === 'D' ? 'CTR' : 'Other';
    return { icaoClass: c, type, category };
  }
  return { icaoClass: 'SUA', type: 'Other', category: 'other' };
}

function parseAltitudeM(raw: string): { meters: number; label: string; refGnd: boolean } {
  const s = raw.trim().toUpperCase();
  if (!s || s === 'GND' || s === 'SFC' || s === '0') {
    return { meters: 0, label: 'GND', refGnd: true };
  }
  if (s === 'UNL' || s === 'UNLIMITED') {
    return { meters: 15000, label: 'UNL', refGnd: false };
  }
  const fl = s.match(/FL\s*(\d+)/);
  if (fl) {
    const meters = Math.round(Number(fl[1]) * 100 * 0.3048);
    return { meters, label: `FL${fl[1]}`, refGnd: false };
  }
  const num = s.match(/(\d+(?:\.\d+)?)/);
  const val = num ? Number(num[1]) : 0;
  const isMeters = /\bM\b|M\s*(MSL|AGL|AMSL|GND)/.test(s) && !s.includes('FT');
  const meters = Math.round(isMeters ? val : val * 0.3048);
  const refGnd = s.includes('AGL') || s.includes('GND') || s.includes('SFC');
  return { meters, label: raw.trim(), refGnd };
}

function parseOpenAirCoord(raw: string): [number, number] | null {
  // Format: DD:MM:SS N DDD:MM:SS E (or decimal minutes)
  const m = raw.match(
    /(\d{1,2})\s*:\s*(\d{1,2}(?:\.\d+)?)(?:\s*:\s*(\d{1,2}(?:\.\d+)?))?\s*([NS])\s+(\d{1,3})\s*:\s*(\d{1,2}(?:\.\d+)?)(?:\s*:\s*(\d{1,2}(?:\.\d+)?))?\s*([EW])/i,
  );
  if (!m) return null;
  const latDeg = Number(m[1]) + Number(m[2]) / 60 + (m[3] ? Number(m[3]) / 3600 : 0);
  const lat = m[4].toUpperCase() === 'S' ? -latDeg : latDeg;
  const lonDeg = Number(m[5]) + Number(m[6]) / 60 + (m[7] ? Number(m[7]) / 3600 : 0);
  const lon = m[8].toUpperCase() === 'W' ? -lonDeg : lonDeg;
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  return [lon, lat];
}

export function parseOpenAirText(text: string): AirspaceZone[] {
  const lines = text.split(/\r?\n/);
  const zones: AirspaceZone[] = [];

  let curClass = '';
  let curName = '';
  let curFloor = { meters: 0, label: 'GND', refGnd: true };
  let curTop = { meters: 3000, label: '3000m', refGnd: false };
  let coords: [number, number][] = [];
  let center: [number, number] | null = null;

  const flush = () => {
    if (!curName || coords.length < 3) {
      coords = [];
      center = null;
      return;
    }
    const first = coords[0];
    const last = coords[coords.length - 1];
    if (first[0] !== last[0] || first[1] !== last[1]) {
      coords.push([...first]);
    }
    const meta = classifyOpenAir(curClass);
    zones.push({
      id: `oa_${zones.length}_${curName.replace(/[^a-z0-9]/gi, '_').slice(0, 24)}`,
      name: curName,
      icaoClass: meta.icaoClass,
      type: meta.type,
      category: meta.category,
      floorM: curFloor.meters,
      topM: curTop.meters,
      floorLabel: curFloor.label,
      topLabel: curTop.label,
      floorRefGnd: curFloor.refGnd,
      country: '',
      coordinates: coords,
    });
    coords = [];
    center = null;
  };

  for (const rawLine of lines) {
    const line = rawLine.replace(/\*.*$/, '').trim();
    if (!line) continue;

    if (line.startsWith('AC ')) {
      flush();
      curClass = line.slice(3).trim();
      curName = '';
      curFloor = { meters: 0, label: 'GND', refGnd: true };
      curTop = { meters: 3000, label: '3000m', refGnd: false };
    } else if (line.startsWith('AN ')) {
      curName = line.slice(3).trim();
    } else if (line.startsWith('AL ')) {
      curFloor = parseAltitudeM(line.slice(3));
    } else if (line.startsWith('AH ')) {
      curTop = parseAltitudeM(line.slice(3));
    } else if (line.startsWith('DP ')) {
      const pt = parseOpenAirCoord(line.slice(3));
      if (pt) coords.push(pt);
    } else if (/^V\s+X\s*=/i.test(line)) {
      center = parseOpenAirCoord(line.replace(/^V\s+X\s*=/i, ''));
    } else if (line.startsWith('DC ') && center) {
      const nm = Number(line.slice(3).trim());
      if (Number.isFinite(nm) && nm > 0) {
        coords = createCirclePolygon({ lat: center[1], lon: center[0] }, nm * 1.852, 48);
      }
    }
  }
  flush();
  return zones;
}

export function parseAirspaceGeoJson(text: string): AirspaceZone[] {
  const parsed = JSON.parse(text) as {
    type?: string;
    features?: Array<{
      properties?: Record<string, unknown>;
      geometry?: { type?: string; coordinates?: unknown };
    }>;
  };
  if (parsed.type !== 'FeatureCollection' || !Array.isArray(parsed.features)) {
    throw new Error('Expected a GeoJSON FeatureCollection.');
  }

  const zones: AirspaceZone[] = [];
  parsed.features.forEach((feat, idx) => {
    const geom = feat.geometry;
    if (!geom || (geom.type !== 'Polygon' && geom.type !== 'MultiPolygon')) return;
    const rings: [number, number][][] =
      geom.type === 'Polygon'
        ? [(geom.coordinates as [number, number][][])[0]]
        : (geom.coordinates as [number, number][][][]).map((p) => p[0]);

    const props = feat.properties ?? {};
    const name = String(props.name ?? props.NAME ?? `Airspace ${idx + 1}`);
    const rawClass = String(props.icaoClass ?? props.class ?? props.CLASS ?? 'SUA');
    const meta = classifyOpenAir(rawClass);
    const floorM = Number(props.floorM ?? props.lowerLimit ?? 0) || 0;
    const topM = Number(props.topM ?? props.upperLimit ?? 3000) || 3000;

    rings.forEach((ring, rIdx) => {
      if (!Array.isArray(ring) || ring.length < 3) return;
      zones.push({
        id: `gj_${idx}_${rIdx}`,
        name,
        icaoClass: meta.icaoClass,
        type: (typeof props.type === 'string' ? props.type : meta.type) as AirspaceType,
        category: meta.category,
        floorM,
        topM,
        floorLabel: String(props.floorLabel ?? (floorM === 0 ? 'GND' : `${floorM}m`)),
        topLabel: String(props.topLabel ?? `${topM}m`),
        floorRefGnd: Boolean(props.floorRefGnd ?? floorM === 0),
        openClassE: Boolean(props.openClassE),
        country: String(props.country ?? ''),
        coordinates: ring,
      });
    });
  });

  return zones;
}

export async function parseAirspaceFile(file: File): Promise<AirspaceZone[]> {
  const text = await file.text();
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (ext === 'geojson' || ext === 'json' || text.trimStart().startsWith('{')) {
    return parseAirspaceGeoJson(text);
  }
  return parseOpenAirText(text);
}
