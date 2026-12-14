import type { FlightTrack, TrackFix } from '../types/flyxc';
import { fetchElevations } from './elevation';
import { haversineKm } from './geo';
import { TRACK_COLORS } from './units';

let trackSeq = 1;

function nextTrackId(): string {
  return `trk_${Date.now().toString(36)}_${trackSeq++}`;
}

export async function parseTrackFile(file: File, colorIndex = 0): Promise<FlightTrack> {
  const text = await file.text();
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (ext === 'igc' || text.includes('\nB') || text.startsWith('A')) {
    return parseIgcText(text, file.name, colorIndex);
  }
  if (ext === 'gpx' || text.includes('<gpx')) {
    return parseGpxText(text, file.name, colorIndex);
  }
  if (ext === 'kml' || text.includes('<kml')) {
    return parseKmlText(text, file.name, colorIndex);
  }
  // Fallback auto-detect
  if (text.includes('<trkpt') || text.includes('<rtept')) {
    return parseGpxText(text, file.name, colorIndex);
  }
  if (text.includes('<coordinates>')) {
    return parseKmlText(text, file.name, colorIndex);
  }
  throw new Error(`Unsupported track format for "${file.name}". Supported: IGC, GPX, KML.`);
}

export function parseIgcText(text: string, fileName = 'flight.igc', colorIndex = 0): FlightTrack {
  const lines = text.split(/\r?\n/);
  let pilot = '';
  let glider = '';
  let baseDateSec = Math.floor(new Date('2026-06-15T00:00:00Z').getTime() / 1000);
  let dateStr = '2026-06-15';

  const rawFixes: Array<{ timeSec: number; lat: number; lon: number; alt: number }> = [];
  let dayOffsetSec = 0;
  let prevTodSec = -1;

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;

    if (line.startsWith('HFDTE') || line.startsWith('HFDTEDATE:')) {
      const m = line.match(/(\d{2})(\d{2})(\d{2})/);
      if (m) {
        const dd = Number(m[1]);
        const mm = Number(m[2]);
        const yy = Number(m[3]);
        const year = yy >= 80 ? 1900 + yy : 2000 + yy;
        const d = new Date(Date.UTC(year, mm - 1, dd, 0, 0, 0));
        if (!Number.isNaN(d.getTime())) {
          baseDateSec = Math.floor(d.getTime() / 1000);
          dateStr = `${year}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
        }
      }
    } else if (line.startsWith('HFPLT')) {
      const idx = line.indexOf(':');
      if (idx !== -1) pilot = line.slice(idx + 1).trim();
    } else if (line.startsWith('HFGTY')) {
      const idx = line.indexOf(':');
      if (idx !== -1) glider = line.slice(idx + 1).trim();
    } else if (line.startsWith('B') && line.length >= 35) {
      const hh = Number(line.slice(1, 3));
      const mm = Number(line.slice(3, 5));
      const ss = Number(line.slice(5, 7));
      const latDeg = Number(line.slice(7, 9));
      const latMin = Number(line.slice(9, 14)) / 1000;
      const latHem = line[14];
      const lonDeg = Number(line.slice(15, 18));
      const lonMin = Number(line.slice(18, 23)) / 1000;
      const lonHem = line[23];
      const baroAlt = Number(line.slice(25, 30));
      const gpsAlt = Number(line.slice(30, 35));

      if (
        Number.isNaN(hh) ||
        Number.isNaN(latDeg) ||
        Number.isNaN(lonDeg) ||
        (latHem !== 'N' && latHem !== 'S') ||
        (lonHem !== 'E' && lonHem !== 'W')
      ) {
        continue;
      }

      const todSec = hh * 3600 + mm * 60 + ss;
      if (prevTodSec >= 0 && todSec < prevTodSec - 3600) {
        dayOffsetSec += 86400;
      }
      prevTodSec = todSec;

      const lat = (latDeg + latMin / 60) * (latHem === 'S' ? -1 : 1);
      const lon = (lonDeg + lonMin / 60) * (lonHem === 'W' ? -1 : 1);
      const alt = gpsAlt > 0 ? gpsAlt : baroAlt;

      rawFixes.push({
        timeSec: baseDateSec + dayOffsetSec + todSec,
        lat,
        lon,
        alt,
      });
    }
  }

  if (rawFixes.length < 2) {
    throw new Error(`No valid GPS B-records found in "${fileName}".`);
  }

  return buildFlightTrack({
    rawFixes,
    name: pilot || fileName.replace(/\.[^.]+$/, ''),
    pilot: pilot || fileName.replace(/\.[^.]+$/, ''),
    glider: glider || undefined,
    dateStr,
    sourceFormat: 'igc',
    colorIndex,
  });
}

export function parseGpxText(text: string, fileName = 'track.gpx', colorIndex = 0): FlightTrack {
  const parser = new DOMParser();
  const doc = parser.parseFromString(text, 'application/xml');
  const nameEl = doc.querySelector('trk > name, rte > name, metadata > name');
  const name = nameEl?.textContent?.trim() || fileName.replace(/\.[^.]+$/, '');

  let pts = Array.from(doc.querySelectorAll('trkpt'));
  if (pts.length < 2) {
    pts = Array.from(doc.querySelectorAll('rtept'));
  }
  if (pts.length < 2) {
    pts = Array.from(doc.querySelectorAll('wpt'));
  }
  if (pts.length < 2) {
    throw new Error(`No track or route points found in "${fileName}".`);
  }

  const baseSec = Math.floor(Date.now() / 1000) - pts.length * 10;
  const rawFixes: Array<{ timeSec: number; lat: number; lon: number; alt: number }> = [];

  pts.forEach((pt, idx) => {
    const lat = Number(pt.getAttribute('lat'));
    const lon = Number(pt.getAttribute('lon'));
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
    const eleEl = pt.querySelector('ele');
    const timeEl = pt.querySelector('time');
    const alt = eleEl && Number.isFinite(Number(eleEl.textContent)) ? Number(eleEl.textContent) : 0;
    const parsedTime = timeEl?.textContent ? Date.parse(timeEl.textContent) : Number.NaN;
    const timeSec = Number.isFinite(parsedTime) ? Math.floor(parsedTime / 1000) : baseSec + idx * 10;
    rawFixes.push({ timeSec, lat, lon, alt });
  });

  if (rawFixes.length < 2) {
    throw new Error(`Unable to read coordinates from "${fileName}".`);
  }

  const dateStr = new Date(rawFixes[0].timeSec * 1000).toISOString().slice(0, 10);
  return buildFlightTrack({
    rawFixes,
    name,
    pilot: name,
    dateStr,
    sourceFormat: 'gpx',
    colorIndex,
  });
}

export function parseKmlText(text: string, fileName = 'track.kml', colorIndex = 0): FlightTrack {
  const parser = new DOMParser();
  const doc = parser.parseFromString(text, 'application/xml');
  const name =
    doc.querySelector('Placemark > name, Document > name')?.textContent?.trim() ||
    fileName.replace(/\.[^.]+$/, '');

  const rawFixes: Array<{ timeSec: number; lat: number; lon: number; alt: number }> = [];
  const baseSec = Math.floor(Date.now() / 1000) - 3600;

  // Try gx:Track first
  const whenNodes = Array.from(doc.getElementsByTagName('when'));
  const gxCoordNodes = Array.from(doc.getElementsByTagName('gx:coord'));
  if (gxCoordNodes.length >= 2) {
    gxCoordNodes.forEach((node, i) => {
      const parts = (node.textContent ?? '').trim().split(/\s+/).map(Number);
      if (parts.length >= 2 && Number.isFinite(parts[0]) && Number.isFinite(parts[1])) {
        const parsedTime = whenNodes[i]?.textContent ? Date.parse(whenNodes[i].textContent!) : Number.NaN;
        rawFixes.push({
          timeSec: Number.isFinite(parsedTime) ? Math.floor(parsedTime / 1000) : baseSec + i * 5,
          lon: parts[0],
          lat: parts[1],
          alt: Number.isFinite(parts[2]) ? parts[2] : 0,
        });
      }
    });
  } else {
    const coordEls = Array.from(doc.getElementsByTagName('coordinates'));
    for (const el of coordEls) {
      const tuples = (el.textContent ?? '').trim().split(/\s+/);
      tuples.forEach((tuple, i) => {
        const [lonStr, latStr, altStr] = tuple.split(',');
        const lon = Number(lonStr);
        const lat = Number(latStr);
        const alt = Number(altStr);
        if (Number.isFinite(lat) && Number.isFinite(lon)) {
          rawFixes.push({
            timeSec: baseSec + i * 10,
            lat,
            lon,
            alt: Number.isFinite(alt) && alt > 0 ? alt : 0,
          });
        }
      });
      if (rawFixes.length >= 2) break;
    }
  }

  if (rawFixes.length < 2) {
    throw new Error(`No coordinates found in KML "${fileName}".`);
  }

  const dateStr = new Date(rawFixes[0].timeSec * 1000).toISOString().slice(0, 10);
  return buildFlightTrack({
    rawFixes,
    name,
    pilot: name,
    dateStr,
    sourceFormat: 'kml',
    colorIndex,
  });
}

function buildFlightTrack(opts: {
  rawFixes: Array<{ timeSec: number; lat: number; lon: number; alt: number }>;
  name: string;
  pilot: string;
  glider?: string;
  dateStr: string;
  sourceFormat: 'igc' | 'gpx' | 'kml';
  colorIndex: number;
}): FlightTrack {
  // Ensure strictly non-decreasing time
  const sorted = [...opts.rawFixes].sort((a, b) => a.timeSec - b.timeSec);
  const fixes: TrackFix[] = [];
  let totalDistanceKm = 0;

  for (let i = 0; i < sorted.length; i++) {
    const cur = sorted[i];

    // Smooth vario & groundspeed over ~4s window
    const lookback = Math.max(0, i - 3);
    const prev = sorted[lookback];
    const dt = Math.max(1, cur.timeSec - prev.timeSec);
    const vz = i === 0 ? 0 : Math.max(-15, Math.min(15, (cur.alt - prev.alt) / dt));
    const segKm = i === 0 ? 0 : haversineKm(sorted[i - 1], cur);
    totalDistanceKm += segKm;
    const winKm = i === 0 ? 0 : haversineKm(prev, cur);
    const vx = i === 0 ? 0 : Math.min(180, (winKm / dt) * 3600);

    fixes.push({
      timeSec: cur.timeSec,
      lat: cur.lat,
      lon: cur.lon,
      alt: Math.round(cur.alt),
      gndAlt: null,
      vz: Number(vz.toFixed(2)),
      vx: Number(vx.toFixed(1)),
    });
  }

  let minAlt = Infinity;
  let maxAlt = -Infinity;
  let minVario = Infinity;
  let maxVario = -Infinity;
  let maxSpeed = 0;

  for (const f of fixes) {
    if (f.alt < minAlt) minAlt = f.alt;
    if (f.alt > maxAlt) maxAlt = f.alt;
    if (f.vz < minVario) minVario = f.vz;
    if (f.vz > maxVario) maxVario = f.vz;
    if (f.vx > maxSpeed) maxSpeed = f.vx;
  }

  return {
    id: nextTrackId(),
    name: opts.name,
    pilot: opts.pilot,
    glider: opts.glider,
    dateStr: opts.dateStr,
    sourceFormat: opts.sourceFormat,
    color: TRACK_COLORS[opts.colorIndex % TRACK_COLORS.length],
    fixes,
    minTimeSec: fixes[0].timeSec,
    maxTimeSec: fixes[fixes.length - 1].timeSec,
    minAlt,
    maxAlt,
    minVario,
    maxVario,
    maxSpeed,
    totalDistanceKm: Number(totalDistanceKm.toFixed(2)),
  };
}

export function interpolateFixAtTime(track: FlightTrack, timeSec: number): TrackFix {
  const fixes = track.fixes;
  if (timeSec <= fixes[0].timeSec) return fixes[0];
  if (timeSec >= fixes[fixes.length - 1].timeSec) return fixes[fixes.length - 1];

  let lo = 0;
  let hi = fixes.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (fixes[mid].timeSec <= timeSec) lo = mid;
    else hi = mid;
  }

  const a = fixes[lo];
  const b = fixes[hi];
  const span = Math.max(1e-6, b.timeSec - a.timeSec);
  const t = Math.max(0, Math.min(1, (timeSec - a.timeSec) / span));
  return {
    timeSec,
    lat: a.lat + (b.lat - a.lat) * t,
    lon: a.lon + (b.lon - a.lon) * t,
    alt: a.alt + (b.alt - a.alt) * t,
    gndAlt: a.gndAlt !== null && b.gndAlt !== null ? a.gndAlt + (b.gndAlt - a.gndAlt) * t : a.gndAlt ?? b.gndAlt,
    vz: a.vz + (b.vz - a.vz) * t,
    vx: a.vx + (b.vx - a.vx) * t,
  };
}

/**
 * Enriches a parsed flight track with real Copernicus DEM ground elevations from Open-Meteo
 * (sampled along the flight path and linearly interpolated between samples).
 */
export async function enrichTrackGroundElevations(track: FlightTrack): Promise<FlightTrack> {
  const n = track.fixes.length;
  if (n < 2) return track;
  const maxSamples = Math.min(n, 80);
  const indices: number[] = [];
  for (let i = 0; i < maxSamples; i++) {
    indices.push(Math.round((i * (n - 1)) / (maxSamples - 1)));
  }
  const samplePts = indices.map((idx) => ({ lat: track.fixes[idx].lat, lon: track.fixes[idx].lon }));
  const elevs = await fetchElevations(samplePts);
  if (elevs.every((e) => e === null)) return track;

  const updatedFixes = track.fixes.map((fix, fixIdx) => {
    // Find bracketing sampled indices
    let seg = 0;
    while (seg < indices.length - 2 && indices[seg + 1] < fixIdx) seg++;
    const i0 = indices[seg];
    const i1 = indices[seg + 1];
    const e0 = elevs[seg];
    const e1 = elevs[seg + 1];
    let gnd: number | null = null;
    if (e0 !== null && e1 !== null) {
      const t = i1 === i0 ? 0 : (fixIdx - i0) / (i1 - i0);
      gnd = Math.round(e0 + (e1 - e0) * t);
    } else {
      gnd = e0 ?? e1;
    }
    return { ...fix, gndAlt: gnd };
  });

  return { ...track, fixes: updatedFixes };
}
