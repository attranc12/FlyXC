import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { DA_TEH_FALLBACK, decodePolyline, encodePolyline, haversineKm } from '../lib/geo';
import { parseIgcText } from '../lib/trackParser';
import { parseOpenAirText } from '../lib/airspaceParser';
import {
  buildFaiSectorsForTriangle,
  scorePoints,
  simplifyRouteDouglasPeucker,
} from '../lib/xcScorer';
import { generateWaypointFile } from '../lib/waypointExport';
import { detectAirspacePreset, matchesAirspaceFilter } from '../data/airspaces';
import { FREE_FLIGHT_FILTER, FULL_VFR_FILTER } from '../lib/storage';
import {
  buildSkywaysTileTemplate,
  getSkywaysMaxZoom,
  getSkywaysSrcHost,
} from '../lib/mapStyles';
import type { WaypointExportFormat } from '../types/flyxc';

describe('FlyXC Core Engine', () => {
  it('encodes and decodes polylines accurately', () => {
    const pts = [
      DA_TEH_FALLBACK,
      { lat: 11.682, lon: 107.622 },
      { lat: 11.552, lon: 107.635 },
    ];
    const encoded = encodePolyline(pts);
    expect(encoded.length).toBeGreaterThan(5);
    const decoded = decodePolyline(encoded);
    expect(decoded.length).toBe(pts.length);
    for (let i = 0; i < pts.length; i++) {
      expect(decoded[i].lat).toBeCloseTo(pts[i].lat, 4);
      expect(decoded[i].lon).toBeCloseTo(pts[i].lon, 4);
    }
  });

  it('parses IGC records without fabricating ground elevation', () => {
    const igc = [
      'AXXXTEST',
      'HFDTE140326',
      'HFPLTPILOTINCHARGE:Test Pilot',
      'HFGTYGLIDERTYPE:Ozone Rush 6',
      'B0430001136114N10733138EA0062000625',
      'B0431001136500N10733500EA0078000785',
      'B0432001137000N10734000EA0092000925',
    ].join('\r\n');
    const track = parseIgcText(igc, 'flight.igc');
    expect(track.pilot).toBe('Test Pilot');
    expect(track.glider).toBe('Ozone Rush 6');
    expect(track.fixes).toHaveLength(3);
    expect(track.fixes[0].gndAlt).toBeNull();
    expect(track.maxAlt).toBe(925);
  });

  it('scores Open Distance and FAI Triangles accurately', () => {
    const openScore = scorePoints(
      [
        { lat: 11.6, lon: 107.55 },
        { lat: 11.6, lon: 107.83 },
      ],
      'xc',
    );
    expect(openScore).not.toBeNull();
    expect(openScore!.circuitType).toBe('OpenDistance');
    expect(openScore!.lengthKm).toBeGreaterThan(28);
    expect(openScore!.score).toBeCloseTo(openScore!.lengthKm, 1);

    const faiPts = [
      { lat: 11.6, lon: 107.55 },
      { lat: 11.73, lon: 107.62 },
      { lat: 11.6, lon: 107.7 },
      { lat: 11.6, lon: 107.55 },
    ];
    const faiScore = scorePoints(faiPts, 'xc');
    expect(faiScore).not.toBeNull();
    expect(faiScore!.circuitType).toBe('FaiTriangle');
    // XContest <= 5% closing earns 1.6x and 5% closing radius (matching flyxc.app)
    expect(faiScore!.multiplier).toBe(1.6);
    expect(faiScore!.score).toBeCloseTo(faiScore!.lengthKm * 1.6, 1);
    expect(faiScore!.closing!.radiusKm).toBeCloseTo(faiScore!.lengthKm * 0.05, 1);

    // XContest 5% < gap <= 20% drops to 1.4x FAI / 1.2x Flat with 20% closing radius
    const faiOpen10 = [
      { lat: 11.6, lon: 107.55 },
      { lat: 11.73, lon: 107.62 },
      { lat: 11.6, lon: 107.7 },
      { lat: 11.6, lon: 107.59 },
    ];
    const fai10Score = scorePoints(faiOpen10, 'xc');
    expect(fai10Score).not.toBeNull();
    expect(fai10Score!.circuitType).toBe('FaiTriangle');
    expect(fai10Score!.multiplier).toBe(1.4);
    expect(fai10Score!.closing!.radiusKm).toBeGreaterThan(faiScore!.closing!.radiusKm * 3);

    // 3-point closed route [A, B, A] (right after clicking "Close flight") activates triangle assistant!
    const aba = [
      { lat: 11.6, lon: 107.55 },
      { lat: 11.73, lon: 107.62 },
      { lat: 11.6, lon: 107.55 },
    ];
    const abaScore = scorePoints(aba, 'xc');
    expect(abaScore).not.toBeNull();
    expect(abaScore!.circuitType).toBe('FlatTriangle');
    expect(abaScore!.multiplier).toBe(1.4);
    expect(abaScore!.trianglePoints).toBeDefined();
    const abaSectors = buildFaiSectorsForTriangle(...abaScore!.trianglePoints!);
    expect(abaSectors).toHaveLength(2);

    // Exact 3-arc WGS-84 Vincenty 28% FAI sectors: every boundary vertex lies on a 28% ratio arc
    const sectors = buildFaiSectorsForTriangle(faiPts[0], faiPts[1], faiPts[2]);
    expect(sectors).toHaveLength(3);
    expect(sectors.map((s) => s.color)).toEqual(['#ff0000', '#00ff00', '#0000ff']);
    const sectorBases: Array<[typeof faiPts[0], typeof faiPts[0]]> = [
      [faiPts[0], faiPts[1]],
      [faiPts[1], faiPts[2]],
      [faiPts[2], faiPts[0]],
    ];
    for (let idx = 0; idx < 3; idx++) {
      const s = sectors[idx];
      expect(s.ring.length).toBe(46); // 3 * 15 arc vertices + closing vertex
      expect(s.ring[0]).toEqual(s.ring[s.ring.length - 1]);
      const [p1, p2] = sectorBases[idx];
      const baseKm = haversineKm(p1, p2);
      for (const [lon, lat] of s.ring.slice(0, -1)) {
        const pt = { lat, lon };
        const a = haversineKm(p1, pt);
        const b = haversineKm(p2, pt);
        const perim = baseKm + a + b;
        const minRatio = Math.min(baseKm, a, b) / perim;
        expect(minRatio).toBeCloseTo(0.28, 2);
      }
    }

    // Short non-closed straight route should stay OpenDistance, not falsely trigger a circuit
    const shortOpen = scorePoints(
      [
        { lat: 11.6, lon: 107.55 },
        { lat: 11.602, lon: 107.552 },
        { lat: 11.604, lon: 107.554 },
      ],
      'xc',
    );
    expect(shortOpen?.circuitType).toBe('OpenDistance');

    // UK Club Out & Return rule (800m closing, 15km+ -> 1.5x)
    const ukOar = scorePoints(
      [
        { lat: 51.5, lon: -1.5 },
        { lat: 51.6, lon: -1.5 },
        { lat: 51.5, lon: -1.5 },
      ],
      'ukc',
    );
    expect(ukOar?.circuitType).toBe('OutAndReturn');
    expect(ukOar?.multiplier).toBe(1.5);

    // Douglas-Peucker preserves sharp triangle corners from dense Free Draw stroke
    const denseStroke: Array<{ lat: number; lon: number }> = [];
    for (let i = 0; i <= 20; i++) denseStroke.push({ lat: 11.6 + (i / 20) * 0.1, lon: 107.55 + (i / 20) * 0.05 });
    for (let i = 1; i <= 20; i++) denseStroke.push({ lat: 11.7 - (i / 20) * 0.1, lon: 107.6 + (i / 20) * 0.05 });
    const simplified = simplifyRouteDouglasPeucker(denseStroke);
    expect(simplified.length).toBe(3);
    expect(simplified[1].lat).toBeCloseTo(11.7, 3);
  });

  it('exports all 7 FlyXC waypoint formats cleanly', () => {
    const pts = [
      DA_TEH_FALLBACK,
      { lat: 11.682, lon: 107.622 },
      { lat: 11.552, lon: 107.635 },
    ];
    const formats: WaypointExportFormat[] = ['cup', 'gpx', 'gpxRoute', 'kml', 'tsk', 'wpt', 'xctsk'];
    for (const fmt of formats) {
      const out = generateWaypointFile(pts, fmt, 'DTX', [595, 720, 410]);
      expect(out.content.length).toBeGreaterThan(40);
      expect(out.content).toContain('DTX01');
      if (fmt === 'xctsk') {
        const parsed = JSON.parse(out.content);
        expect(parsed.turnpoints).toHaveLength(3);
        expect(parsed.turnpoints[0].waypoint.altSmoothed).toBe(595);
      }
    }
  });

  it('parses OpenAir airspace files and applies Free-flight vs Full-VFR filters', () => {
    const openAir = [
      'AC CTR',
      'AN TEST CTR',
      'AL GND',
      'AH 2000m MSL',
      'V X=11:36:00 N 107:33:00 E',
      'DC 5',
      '',
      'AC W',
      'AN TEST GLIDING',
      'AL GND',
      'AH 2500m MSL',
      'DP 11:30:00 N 107:30:00 E',
      'DP 11:30:00 N 107:40:00 E',
      'DP 11:40:00 N 107:40:00 E',
    ].join('\n');

    const zones = parseOpenAirText(openAir);
    expect(zones).toHaveLength(2);
    expect(detectAirspacePreset(FREE_FLIGHT_FILTER)).toBe('free-flight');
    expect(detectAirspacePreset(FULL_VFR_FILTER)).toBe('full-vfr');

    const freeFlightZones = zones.filter((z) => matchesAirspaceFilter(z, FREE_FLIGHT_FILTER, 3000));
    const fullVfrZones = zones.filter((z) => matchesAirspaceFilter(z, FULL_VFR_FILTER, 3000));
    expect(freeFlightZones).toHaveLength(1);
    expect(fullVfrZones).toHaveLength(2);
    expect(haversineKm(DA_TEH_FALLBACK, { lat: 11.6019, lon: 107.5523 })).toBe(0);
  });

  it('builds valid thermal.kk7.ch TMS skyways/thermals tile URLs and max zoom', () => {
    expect(getSkywaysMaxZoom('skyways')).toBe(13);
    expect(getSkywaysMaxZoom('thermals')).toBe(12);
    expect(getSkywaysSrcHost('flyxc.1793555.xyz')).toBe('flyxc.1793555.xyz');
    expect(getSkywaysSrcHost('localhost')).toBe('localhost');
    expect(getSkywaysSrcHost('127.0.0.1')).toBe('localhost');
    expect(getSkywaysSrcHost('')).toBe('localhost');

    expect(
      buildSkywaysTileTemplate({ layer: 'skyways', month: 'all', timeOfDay: 'all' }, 'flyxc.1793555.xyz'),
    ).toBe('https://thermal.kk7.ch/tiles/skyways_all_all/{z}/{x}/{y}.png?src=flyxc.1793555.xyz');

    expect(
      buildSkywaysTileTemplate({ layer: 'thermals', month: 'jul', timeOfDay: '07' }, '127.0.0.1'),
    ).toBe('https://thermal.kk7.ch/tiles/thermals_jul_07/{z}/{x}/{y}.png?src=localhost');
  });

  it('parses airspace/PBT_airspace.txt cleanly with all 3 AC G zones', () => {
    const raw = fs.readFileSync(path.resolve(__dirname, '../../airspace/PBT_airspace.txt'), 'utf-8');
    const zones = parseOpenAirText(raw);
    expect(zones).toHaveLength(3);
    expect(zones.map((z) => z.name)).toEqual(['PBT Zone B', 'PBT Zone C', 'PBT Zone D']);
    expect(zones.every((z) => z.icaoClass === 'G' && z.floorM === 0 && z.floorLabel === 'GND')).toBe(true);
    expect(zones.map((z) => z.topLabel)).toEqual(['10000FT AGL', '8000FT AGL', '7000FT AGL']);
    expect(zones.map((z) => z.topM)).toEqual([3048, 2438, 2134]);
    // Vertex counts including closing point
    expect(zones.map((z) => z.coordinates.length)).toEqual([5, 9, 6]);
    for (const z of zones) {
      expect(z.coordinates[0]).toEqual(z.coordinates[z.coordinates.length - 1]);
    }
  });
});
