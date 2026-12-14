import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import type {
  AirspaceConfig,
  AirspaceZone,
  FlightTrack,
  LatLon,
  LeagueCode,
  LivePilot,
  MapStyleId,
  SkywaysConfig,
  TrackFix,
  Units,
  XCScore,
} from '../types/flyxc';
import {
  AIRSPACE_CATEGORY_COLORS,
  matchesAirspaceFilter,
} from '../data/airspaces';
import { createCirclePolygon, haversineKm, pointInPolygon } from '../lib/geo';
import {
  buildMapStyle,
  buildSkywaysTileTemplate,
  getSkywaysLayerKey,
  getSkywaysMaxZoom,
  MAP_STYLE_OPTIONS,
} from '../lib/mapStyles';
import { interpolateFixAtTime } from '../lib/trackParser';
import { formatAltitude, formatMinutesAgo, formatSpeed, formatVario } from '../lib/units';
import {
  buildFaiSectorsForTriangle,
  CIRCUIT_COLORS,
  CLOSING_CIRCLE_COLOR,
  scorePoints,
  simplifyRouteDouglasPeucker,
} from '../lib/xcScorer';
import { CanvasMapFallback } from './CanvasMapFallback';
import { PlannerCard } from './PlannerCard';

export type ViewportBounds = [number, number, number, number]; // [west, south, east, north]

function isWebGLSupported(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl =
      canvas.getContext('webgl2', { failIfMajorPerformanceCaveat: false }) ||
      canvas.getContext('webgl', { failIfMajorPerformanceCaveat: false });
    return Boolean(gl);
  } catch {
    return false;
  }
}

export interface FlyToRequest {
  lat: number;
  lon: number;
  zoom?: number;
  bounds?: ViewportBounds;
  nonce: number;
}

interface MapViewProps {
  initialCenter: LatLon;
  initialZoom: number;
  mapStyle: MapStyleId;
  onChangeMapStyle: (style: MapStyleId) => void;
  view3d: boolean;
  exaggeration: number;
  sunEnabled: boolean;
  sidebarOpen: boolean;
  onOpenSidebar: () => void;
  units: Units;
  league: LeagueCode;
  // Overlays
  skyways: SkywaysConfig;
  airspace: AirspaceConfig;
  airspaceZones: AirspaceZone[];
  // Live tracking
  livePilots: LivePilot[];
  liveDisplayLabels: boolean;
  selectedLivePilotId: string | null;
  onSelectLivePilot: (pilotId: string | null) => void;
  // Loaded tracks
  tracks: FlightTrack[];
  activeTrackId: string | null;
  currentTimeSec: number;
  trackDisplayLabels: boolean;
  lockOnPilot: boolean;
  onOpenTrackOrLiveModal: () => void;
  onOpenPreferences: () => void;
  // XC planning
  plannerEnabled: boolean;
  routePoints: LatLon[];
  routeScore: XCScore | null;
  routeTotalKm: number;
  plannerSpeedKmh: number;
  isFreeDrawing: boolean;
  scoringTrack: boolean;
  onChangeRoutePoints: (pts: LatLon[]) => void;
  onPreviewRoutePoints: (pts: LatLon[] | null) => void;
  onCancelFreeDraw: () => void;
  onClosePlanner: () => void;
  onChangePlannerSpeed: (kmh: number) => void;
  onToggleFreeDraw: () => void;
  onCloseFlight: () => void;
  onShareRoute: () => void;
  onDownloadWaypoints: () => void;
  onResetRoute: () => void;
  onScoreTrack: () => void;
  // Navigation & file drop
  flyToRequest: FlyToRequest | null;
  onCenterChange: (center: LatLon, zoom: number, bounds?: ViewportBounds) => void;
  onDropFiles: (files: File[]) => void;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function computeScaleBar(lat: number, zoom: number, distanceUnit: Units['distance']): { label: string; widthPx: number } {
  const metersPerPx = (156543.03392 * Math.cos((lat * Math.PI) / 180)) / Math.pow(2, zoom);
  const targetMaxMeters = metersPerPx * 100;
  if (distanceUnit === 'mi') {
    const miles = targetMaxMeters / 1609.344;
    const niceSteps = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500];
    const chosen = niceSteps.reduce((acc, s) => (s <= miles ? s : acc), 0.1);
    const widthPx = Math.max(28, Math.min(120, Math.round((chosen * 1609.344) / metersPerPx)));
    return { label: `${chosen} mi`, widthPx };
  }
  const niceMeters = [100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000, 100000, 200000, 500000];
  const chosen = niceMeters.reduce((acc, s) => (s <= targetMaxMeters ? s : acc), 100);
  const widthPx = Math.max(28, Math.min(120, Math.round(chosen / metersPerPx)));
  const label = chosen >= 1000 ? `${chosen / 1000} km` : `${chosen} m`;
  return { label, widthPx };
}

type XcHandleRef = { kind: 'vertex' | 'mid'; idx: number };

/**
 * Generates a crisp 2x HiDPI directional open-arrow chevron pointing right (+X)
 * with a subtle white halo for high contrast over terrain contours and route casings.
 */
function createXcArrowImageData(): ImageData {
  const size = 32; // 16x16 CSS px at pixelRatio: 2
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Subtle white halo so black chevron never blends into dark contour lines
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.lineWidth = 6; // 3 CSS px
  ctx.beginPath();
  ctx.moveTo(10, 8);
  ctx.lineTo(22, 16);
  ctx.lineTo(10, 24);
  ctx.stroke();

  // Crisp black open-arrow chevron
  ctx.strokeStyle = '#000000';
  ctx.lineWidth = 3.2; // 1.6 CSS px
  ctx.beginPath();
  ctx.moveTo(10, 8);
  ctx.lineTo(22, 16);
  ctx.lineTo(10, 24);
  ctx.stroke();

  return ctx.getImageData(0, 0, size, size);
}

const EMPTY_FC: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };

function buildXcGeoJsonPayloads(
  showPlanner: boolean,
  routePoints: LatLon[],
  routeScore: XCScore | null,
  freeDrawStroke: LatLon[] | null,
  hoveredHandle: XcHandleRef | null = null,
) {
  if (!showPlanner) {
    return {
      raw: EMPTY_FC,
      opt: EMPTY_FC,
      closing: EMPTY_FC,
      fai: EMPTY_FC,
      vertices: EMPTY_FC,
      midpoints: EMPTY_FC,
    };
  }

  if (freeDrawStroke) {
    return {
      raw:
        freeDrawStroke.length >= 2
          ? ({
              type: 'FeatureCollection',
              features: [
                {
                  type: 'Feature',
                  properties: {},
                  geometry: {
                    type: 'LineString',
                    coordinates: freeDrawStroke.map((p) => [p.lon, p.lat]),
                  },
                },
              ],
            } as GeoJSON.FeatureCollection)
          : EMPTY_FC,
      opt:
        freeDrawStroke.length >= 2
          ? ({
              type: 'FeatureCollection',
              features: [
                {
                  type: 'Feature',
                  properties: { color: '#ff6600' },
                  geometry: {
                    type: 'LineString',
                    coordinates: freeDrawStroke.map((p) => [p.lon, p.lat]),
                  },
                },
              ],
            } as GeoJSON.FeatureCollection)
          : EMPTY_FC,
      closing: EMPTY_FC,
      fai: EMPTY_FC,
      vertices: EMPTY_FC,
      midpoints: EMPTY_FC,
    };
  }

  const raw: GeoJSON.FeatureCollection =
    routePoints.length >= 2
      ? {
          type: 'FeatureCollection',
          features: [
            {
              type: 'Feature',
              properties: {},
              geometry: {
                type: 'LineString',
                coordinates: routePoints.map((p) => [p.lon, p.lat]),
              },
            },
          ],
        }
      : EMPTY_FC;

  const opt: GeoJSON.FeatureCollection =
    routeScore && routeScore.path.length >= 2
      ? {
          type: 'FeatureCollection',
          features: [
            {
              type: 'Feature',
              properties: { color: CIRCUIT_COLORS[routeScore.circuitType] },
              geometry: {
                type: 'LineString',
                coordinates: routeScore.path.map((p) => [p.lon, p.lat]),
              },
            },
          ],
        }
      : EMPTY_FC;

  const closing: GeoJSON.FeatureCollection = routeScore?.closing
    ? {
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            properties: {},
            geometry: {
              type: 'Polygon',
              coordinates: [createCirclePolygon(routeScore.closing.startPoint, routeScore.closing.radiusKm, 48)],
            },
          },
        ],
      }
    : EMPTY_FC;

  const fai: GeoJSON.FeatureCollection = routeScore?.trianglePoints
    ? {
        type: 'FeatureCollection',
        features: buildFaiSectorsForTriangle(
          routeScore.trianglePoints[0],
          routeScore.trianglePoints[1],
          routeScore.trianglePoints[2],
        ).map((poly) => ({
          type: 'Feature' as const,
          properties: { color: poly.color },
          geometry: { type: 'Polygon' as const, coordinates: [poly.ring] },
        })),
      }
    : EMPTY_FC;

  const vertices: GeoJSON.FeatureCollection =
    routePoints.length >= 2
      ? {
          type: 'FeatureCollection',
          features: routePoints.map((pt, idx) => ({
            type: 'Feature',
            properties: {
              idx,
              hovered: hoveredHandle?.kind === 'vertex' && hoveredHandle.idx === idx ? 1 : 0,
            },
            geometry: {
              type: 'Point',
              coordinates: [pt.lon, pt.lat],
            },
          })),
        }
      : EMPTY_FC;

  const midpoints: GeoJSON.FeatureCollection =
    routePoints.length >= 2
      ? {
          type: 'FeatureCollection',
          features: routePoints.slice(0, -1).map((pt, idx) => {
            const next = routePoints[idx + 1];
            return {
              type: 'Feature',
              properties: {
                idx,
                hovered: hoveredHandle?.kind === 'mid' && hoveredHandle.idx === idx ? 1 : 0,
              },
              geometry: {
                type: 'Point',
                coordinates: [(pt.lon + next.lon) / 2, (pt.lat + next.lat) / 2],
              },
            };
          }),
        }
      : EMPTY_FC;

  return { raw, opt, closing, fai, vertices, midpoints };
}

export const MapView: React.FC<MapViewProps> = ({
  initialCenter,
  initialZoom,
  mapStyle,
  onChangeMapStyle,
  view3d,
  exaggeration,
  sunEnabled,
  sidebarOpen,
  onOpenSidebar,
  units,
  league,
  skyways,
  airspace,
  airspaceZones,
  livePilots,
  liveDisplayLabels,
  selectedLivePilotId,
  onSelectLivePilot,
  tracks,
  activeTrackId,
  currentTimeSec,
  trackDisplayLabels,
  lockOnPilot,
  onOpenTrackOrLiveModal,
  onOpenPreferences,
  plannerEnabled,
  routePoints,
  routeScore,
  routeTotalKm,
  plannerSpeedKmh,
  isFreeDrawing,
  scoringTrack,
  onChangeRoutePoints,
  onPreviewRoutePoints,
  onCancelFreeDraw,
  onClosePlanner,
  onChangePlannerSpeed,
  onToggleFreeDraw,
  onCloseFlight,
  onShareRoute,
  onDownloadWaypoints,
  onResetRoute,
  onScoreTrack,
  flyToRequest,
  onCenterChange,
  onDropFiles,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const styleLoadedRef = useRef(false);
  const mountedSkywaysKeyRef = useRef<string | null>(null);
  const popupRef = useRef<maplibregl.Popup | null>(null);

  const liveMarkersRef = useRef<maplibregl.Marker[]>([]);
  const trackMarkerRef = useRef<maplibregl.Marker | null>(null);
  const activeDragRef = useRef(false);
  const hoveredHandleRef = useRef<XcHandleRef | null>(null);
  const xcDragRef = useRef<{
    kind: 'vertex' | 'mid';
    idx: number;
    startX: number;
    startY: number;
    moved: boolean;
    livePts: LatLon[] | null;
  } | null>(null);

  const [styleMenuOpen, setStyleMenuOpen] = useState(false);
  const [draggingFiles, setDraggingFiles] = useState(false);
  const [useCanvasFallback, setUseCanvasFallback] = useState<boolean>(() => !isWebGLSupported());
  const [scaleInfo, setScaleInfo] = useState(() => computeScaleBar(initialCenter.lat, initialZoom, units.distance));
  const fallbackZoomRef = useRef({ zoomIn: () => {}, zoomOut: () => {}, reset3d: () => {} });

  // Keep latest props accessible inside MapLibre event handlers
  const latestRef = useRef({
    airspace,
    airspaceZones,
    plannerEnabled,
    view3d,
    league,
    isFreeDrawing,
    routePoints,
    routeScore,
    units,
    onChangeRoutePoints,
    onPreviewRoutePoints,
    onCancelFreeDraw,
    onCenterChange,
  });
  latestRef.current = {
    airspace,
    airspaceZones,
    plannerEnabled,
    view3d,
    league,
    isFreeDrawing,
    routePoints,
    routeScore,
    units,
    onChangeRoutePoints,
    onPreviewRoutePoints,
    onCancelFreeDraw,
    onCenterChange,
  };

  // Free draw tracking refs
  const drawingActiveRef = useRef(false);
  const drawingPtsRef = useRef<LatLon[]>([]);

  const activeTrack = useMemo(
    () => tracks.find((t) => t.id === activeTrackId) ?? null,
    [tracks, activeTrackId],
  );
  const selectedLivePilot = useMemo(
    () => livePilots.find((p) => p.id === selectedLivePilotId) ?? null,
    [livePilots, selectedLivePilotId],
  );

  const activeFix: TrackFix | null = useMemo(() => {
    if (activeTrack) {
      return interpolateFixAtTime(activeTrack, currentTimeSec);
    }
    if (selectedLivePilot) {
      return {
        timeSec: selectedLivePilot.timeSec,
        lat: selectedLivePilot.lat,
        lon: selectedLivePilot.lon,
        alt: selectedLivePilot.alt,
        gndAlt: selectedLivePilot.gndAlt,
        vz: 0,
        vx: selectedLivePilot.speedKmh,
      };
    }
    return null;
  }, [activeTrack, selectedLivePilot, currentTimeSec]);

  const filteredAirspaces = useMemo<AirspaceZone[]>(() => {
    if (!airspace.show) return [];
    return airspaceZones.filter((z) =>
      matchesAirspaceFilter(z, airspace.filter, airspace.maxAltitudeM),
    );
  }, [airspace, airspaceZones]);

  // Direct fast updater for XC GeoJSON sources (used both in syncMapOverlays and at 60fps during drag/free-draw)
  const updateXcSourcesDirect = useCallback(
    (
      map: maplibregl.Map,
      showPlanner: boolean,
      pts: LatLon[],
      score: XCScore | null,
      stroke: LatLon[] | null,
      hovered: XcHandleRef | null = hoveredHandleRef.current,
    ) => {
      if (!styleLoadedRef.current) return;
      const payloads = buildXcGeoJsonPayloads(showPlanner, pts, score, stroke, hovered);
      const setSrc = (id: string, data: GeoJSON.FeatureCollection) => {
        const s = map.getSource(id) as maplibregl.GeoJSONSource | undefined;
        if (s) s.setData(data);
      };
      setSrc('xc-fai-src', payloads.fai);
      setSrc('xc-closing-src', payloads.closing);
      setSrc('xc-raw-src', payloads.raw);
      setSrc('xc-opt-src', payloads.opt);
      setSrc('xc-midpoints-src', payloads.midpoints);
      setSrc('xc-vertices-src', payloads.vertices);
    },
    [],
  );

  // Sync all dynamic MapLibre sources & layers safely — NEVER gated on map.isStyleLoaded() (which stays false while remote tiles stream!)
  const syncMapOverlays = useCallback(() => {
    const map = mapRef.current;
    if (!map || !styleLoadedRef.current) return;

    try {
      const setOrAdd = (id: string, data: GeoJSON.FeatureCollection) => {
        const s = map.getSource(id) as maplibregl.GeoJSONSource | undefined;
        if (s) s.setData(data);
        else map.addSource(id, { type: 'geojson', data });
      };

      // 0. SKYWAYS / THERMALS (native MapLibre GL JS TMS raster layer from thermal.kk7.ch)
      // Rendered above base/hillshade and beneath hybrid labels, airspaces, flight tracks, and XC planning,
      // and natively draped onto 3D Terrarium terrain when 3D view is active.
      const skySourceId = 'skyways-src';
      const skyLayerId = 'skyways-layer';
      if (skyways.show) {
        const skyKey = getSkywaysLayerKey(skyways);
        const hasMounted =
          mountedSkywaysKeyRef.current === skyKey &&
          Boolean(map.getSource(skySourceId)) &&
          Boolean(map.getLayer(skyLayerId));
        if (!hasMounted) {
          if (map.getLayer(skyLayerId)) map.removeLayer(skyLayerId);
          if (map.getSource(skySourceId)) map.removeSource(skySourceId);
          const skyUrl = buildSkywaysTileTemplate(skyways, window.location.hostname);
          map.addSource(skySourceId, {
            type: 'raster',
            scheme: 'tms',
            tiles: [skyUrl],
            tileSize: 256,
            minzoom: 0,
            maxzoom: getSkywaysMaxZoom(skyways.layer),
            attribution: '<a href="https://thermal.kk7.ch" target="_blank" rel="noreferrer">thermal.kk7.ch</a>',
          });
          const beforeId = map.getLayer('hybrid-labels-layer')
            ? 'hybrid-labels-layer'
            : map.getLayer('airspaces-fill')
              ? 'airspaces-fill'
              : undefined;
          map.addLayer(
            {
              id: skyLayerId,
              type: 'raster',
              source: skySourceId,
              paint: {
                'raster-opacity': skyways.opacity / 100,
                'raster-fade-duration': 150,
              },
            },
            beforeId,
          );
          mountedSkywaysKeyRef.current = skyKey;
          map.triggerRepaint();
        } else {
          map.setPaintProperty(skyLayerId, 'raster-opacity', skyways.opacity / 100);
          map.triggerRepaint();
        }
      } else if (mountedSkywaysKeyRef.current !== null || map.getLayer(skyLayerId) || map.getSource(skySourceId)) {
        if (map.getLayer(skyLayerId)) map.removeLayer(skyLayerId);
        if (map.getSource(skySourceId)) map.removeSource(skySourceId);
        mountedSkywaysKeyRef.current = null;
        map.triggerRepaint();
      }

      // 1. AIRSPACES (2D fill + outline, plus 3D fill-extrusion in 3D mode)
      const aspSourceId = 'airspaces-src';
      const aspGeoJson: GeoJSON.FeatureCollection = {
        type: 'FeatureCollection',
        features: filteredAirspaces.map((z) => ({
          type: 'Feature',
          properties: {
            id: z.id,
            name: z.name,
            color: AIRSPACE_CATEGORY_COLORS[z.category],
            floorM: z.floorM,
            topM: z.topM,
            icaoClass: z.icaoClass,
            type: z.type,
          },
          geometry: {
            type: 'Polygon',
            coordinates: [z.coordinates],
          },
        })),
      };
      setOrAdd(aspSourceId, aspGeoJson);

      const use3dAirspace = view3d && airspace.use3d;
      if (!map.getLayer('airspaces-fill')) {
        map.addLayer({
          id: 'airspaces-fill',
          type: 'fill',
          source: aspSourceId,
          paint: {
            'fill-color': ['get', 'color'],
            'fill-opacity': use3dAirspace ? 0 : airspace.opacity / 100,
          },
        });
      } else {
        map.setPaintProperty('airspaces-fill', 'fill-opacity', use3dAirspace ? 0 : airspace.opacity / 100);
      }

      if (!map.getLayer('airspaces-line')) {
        map.addLayer({
          id: 'airspaces-line',
          type: 'line',
          source: aspSourceId,
          paint: {
            'line-color': ['get', 'color'],
            'line-width': 1.6,
            'line-opacity': airspace.show ? Math.min(0.95, airspace.opacity / 100 + 0.35) : 0,
          },
        });
      } else {
        map.setPaintProperty(
          'airspaces-line',
          'line-opacity',
          airspace.show ? Math.min(0.95, airspace.opacity / 100 + 0.35) : 0,
        );
      }

      if (!map.getLayer('airspaces-3d')) {
        map.addLayer({
          id: 'airspaces-3d',
          type: 'fill-extrusion',
          source: aspSourceId,
          paint: {
            'fill-extrusion-color': ['get', 'color'],
            'fill-extrusion-base': ['*', ['get', 'floorM'], exaggeration],
            'fill-extrusion-height': ['*', ['get', 'topM'], exaggeration],
            'fill-extrusion-opacity': use3dAirspace && airspace.show ? Math.min(0.5, airspace.opacity / 100) : 0,
          },
        });
      } else {
        map.setPaintProperty('airspaces-3d', 'fill-extrusion-base', ['*', ['get', 'floorM'], exaggeration]);
        map.setPaintProperty('airspaces-3d', 'fill-extrusion-height', ['*', ['get', 'topM'], exaggeration]);
        map.setPaintProperty(
          'airspaces-3d',
          'fill-extrusion-opacity',
          use3dAirspace && airspace.show ? Math.min(0.5, airspace.opacity / 100) : 0,
        );
      }

      // 2. LIVE TRACKS TRAILS
      const liveSrcId = 'live-trails-src';
      const liveGeoJson: GeoJSON.FeatureCollection = {
        type: 'FeatureCollection',
        features: livePilots
          .filter((p) => p.fixes.length >= 2)
          .map((p) => ({
            type: 'Feature',
            properties: {
              id: p.id,
              color: p.color,
              selected: p.id === selectedLivePilotId ? 1 : 0,
            },
            geometry: {
              type: 'LineString',
              coordinates: p.fixes.map((f) => [f.lon, f.lat]),
            },
          })),
      };
      setOrAdd(liveSrcId, liveGeoJson);

      if (!map.getLayer('live-trails-line')) {
        map.addLayer({
          id: 'live-trails-line',
          type: 'line',
          source: liveSrcId,
          paint: {
            'line-color': ['get', 'color'],
            'line-width': ['case', ['==', ['get', 'selected'], 1], 3.5, 2],
            'line-opacity': ['case', ['==', ['get', 'selected'], 1], 0.95, 0.65],
          },
        });
      }

      // 3. LOADED FLIGHT TRACKS
      const tracksSrcId = 'flight-tracks-src';
      const tracksGeoJson: GeoJSON.FeatureCollection = {
        type: 'FeatureCollection',
        features: tracks.map((t) => ({
          type: 'Feature',
          properties: {
            id: t.id,
            color: t.color,
            active: t.id === activeTrackId ? 1 : 0,
          },
          geometry: {
            type: 'LineString',
            coordinates: t.fixes.map((f) => [f.lon, f.lat, f.alt]),
          },
        })),
      };
      setOrAdd(tracksSrcId, tracksGeoJson);

      if (!map.getLayer('flight-tracks-casing')) {
        map.addLayer({
          id: 'flight-tracks-casing',
          type: 'line',
          source: tracksSrcId,
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: {
            'line-color': '#ffffff',
            'line-width': ['case', ['==', ['get', 'active'], 1], 6, 4],
            'line-opacity': ['case', ['==', ['get', 'active'], 1], 0.85, 0.45],
          },
        });
      }

      if (!map.getLayer('flight-tracks-line')) {
        map.addLayer({
          id: 'flight-tracks-line',
          type: 'line',
          source: tracksSrcId,
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: {
            'line-color': ['get', 'color'],
            'line-width': ['case', ['==', ['get', 'active'], 1], 3.5, 2.2],
            'line-opacity': ['case', ['==', ['get', 'active'], 1], 1, 0.55],
          },
        });
      }

      // 4. XC PLANNING LAYERS (all native WebGL layers in exact flyxc.app z-order so circles, arrows, and lines stay 100% locked during map pan/zoom)
      const showPlanner = plannerEnabled && !view3d;
      const freeStroke = isFreeDrawing ? drawingPtsRef.current : null;
      const xcPayloads = buildXcGeoJsonPayloads(showPlanner, routePoints, routeScore, freeStroke, hoveredHandleRef.current);

      setOrAdd('xc-fai-src', xcPayloads.fai);
      setOrAdd('xc-closing-src', xcPayloads.closing);
      setOrAdd('xc-raw-src', xcPayloads.raw);
      setOrAdd('xc-opt-src', xcPayloads.opt);
      setOrAdd('xc-midpoints-src', xcPayloads.midpoints);
      setOrAdd('xc-vertices-src', xcPayloads.vertices);

      if (!map.hasImage('xc-arrow')) {
        map.addImage('xc-arrow', createXcArrowImageData(), { pixelRatio: 2 });
      }

      if (!map.getLayer('xc-fai-fill')) {
        map.addLayer({
          id: 'xc-fai-fill',
          type: 'fill',
          source: 'xc-fai-src',
          paint: {
            'fill-color': ['get', 'color'],
            'fill-opacity': 0.3,
          },
        });
      }
      if (!map.getLayer('xc-fai-line')) {
        map.addLayer({
          id: 'xc-fai-line',
          type: 'line',
          source: 'xc-fai-src',
          paint: {
            'line-color': ['get', 'color'],
            'line-width': 1.5,
            'line-opacity': 0.75,
          },
        });
      }
      if (!map.getLayer('xc-closing-fill')) {
        map.addLayer({
          id: 'xc-closing-fill',
          type: 'fill',
          source: 'xc-closing-src',
          paint: {
            'fill-color': CLOSING_CIRCLE_COLOR,
            'fill-opacity': 0.28,
          },
        });
      }
      if (!map.getLayer('xc-closing-line')) {
        map.addLayer({
          id: 'xc-closing-line',
          type: 'line',
          source: 'xc-closing-src',
          paint: {
            'line-color': '#b88600',
            'line-width': 1.5,
            'line-opacity': 0.85,
          },
        });
      }
      // Raw black route line (visible on any unscored legs outside the optimized circuit)
      if (!map.getLayer('xc-raw-line')) {
        map.addLayer({
          id: 'xc-raw-line',
          type: 'line',
          source: 'xc-raw-src',
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: {
            'line-color': '#111111',
            'line-width': 1.25,
            'line-opacity': 0.95,
          },
        });
      }
      // Subtle dark casing underneath the 3px colored XC route line for crisp legibility on bright terrain
      if (!map.getLayer('xc-opt-casing')) {
        map.addLayer({
          id: 'xc-opt-casing',
          type: 'line',
          source: 'xc-opt-src',
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: {
            'line-color': '#1a1a1a',
            'line-width': 5,
            'line-opacity': 0.65,
          },
        });
      }
      // 3px colored optimized XC circuit line
      if (!map.getLayer('xc-opt-line')) {
        map.addLayer({
          id: 'xc-opt-line',
          type: 'line',
          source: 'xc-opt-src',
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: {
            'line-color': ['get', 'color'],
            'line-width': 3,
            'line-opacity': 0.95,
          },
        });
      }
      // 100px screen-spaced haloed open-arrow chevrons above the route line so they stay sharp at every zoom
      if (!map.getLayer('xc-arrows-symbol')) {
        map.addLayer({
          id: 'xc-arrows-symbol',
          type: 'symbol',
          source: 'xc-raw-src',
          layout: {
            'symbol-placement': 'line',
            'symbol-spacing': 100,
            'icon-image': 'xc-arrow',
            'icon-size': 1,
            'icon-rotation-alignment': 'map',
            'icon-pitch-alignment': 'map',
            'icon-allow-overlap': true,
            'icon-ignore-placement': true,
            'icon-keep-upright': false,
          },
        });
      }
      // Midpoint & Vertex circles rendered natively in WebGL so they NEVER detach or lag behind lines during map drag!
      if (!map.getLayer('xc-midpoints-circle')) {
        map.addLayer({
          id: 'xc-midpoints-circle',
          type: 'circle',
          source: 'xc-midpoints-src',
          paint: {
            'circle-radius': ['case', ['==', ['get', 'hovered'], 1], 4.8, 4],
            'circle-color': ['case', ['==', ['get', 'hovered'], 1], '#ffffff', 'rgba(255, 255, 255, 0.72)'],
            'circle-stroke-color': ['case', ['==', ['get', 'hovered'], 1], '#000000', 'rgba(0, 0, 0, 0.78)'],
            'circle-stroke-width': 1.25,
            'circle-pitch-alignment': 'viewport',
          },
        });
      }
      if (!map.getLayer('xc-vertices-circle')) {
        map.addLayer({
          id: 'xc-vertices-circle',
          type: 'circle',
          source: 'xc-vertices-src',
          paint: {
            'circle-radius': ['case', ['==', ['get', 'hovered'], 1], 5.4, 4.5],
            'circle-color': '#ffffff',
            'circle-stroke-color': '#000000',
            'circle-stroke-width': 1.5,
            'circle-pitch-alignment': 'viewport',
          },
        });
      }
    } catch {
      // Style may be mid-swap; style.load will re-invoke syncMapOverlays immediately
    }
  }, [
    skyways,
    airspace,
    filteredAirspaces,
    view3d,
    exaggeration,
    livePilots,
    selectedLivePilotId,
    tracks,
    activeTrackId,
    plannerEnabled,
    isFreeDrawing,
    routePoints,
    routeScore,
  ]);

  const syncOverlaysRef = useRef(syncMapOverlays);
  syncOverlaysRef.current = syncMapOverlays;

  // Initialize MapLibre GL JS once (or seamlessly fall back to CanvasMapFallback if WebGL unavailable)
  useEffect(() => {
    if (useCanvasFallback || !containerRef.current || mapRef.current) return;

    let map: maplibregl.Map;
    try {
      map = new maplibregl.Map({
        container: containerRef.current,
        style: buildMapStyle(mapStyle, view3d, exaggeration, sunEnabled),
        center: [initialCenter.lon, initialCenter.lat],
        zoom: initialZoom,
        pitch: view3d ? 58 : 0,
        bearing: 0,
        maxPitch: 78,
        attributionControl: { compact: true },
      });
    } catch {
      setUseCanvasFallback(true);
      return;
    }

    mapRef.current = map;

    const getBoundsTuple = (): ViewportBounds => {
      const b = map.getBounds();
      return [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()];
    };

    map.on('style.load', () => {
      styleLoadedRef.current = true;
      mountedSkywaysKeyRef.current = null;
      syncOverlaysRef.current();
    });

    map.on('load', () => {
      styleLoadedRef.current = true;
      const c = map.getCenter();
      latestRef.current.onCenterChange({ lat: c.lat, lon: c.lng }, map.getZoom(), getBoundsTuple());
      syncOverlaysRef.current();
    });

    map.on('moveend', () => {
      const c = map.getCenter();
      const z = map.getZoom();
      setScaleInfo(computeScaleBar(c.lat, z, latestRef.current.units.distance));
      latestRef.current.onCenterChange({ lat: c.lat, lon: c.lng }, z, getBoundsTuple());
    });

    map.on('zoom', () => {
      const c = map.getCenter();
      setScaleInfo(computeScaleBar(c.lat, map.getZoom(), latestRef.current.units.distance));
    });

    // Hit-test WebGL XC vertex and midpoint circles in screen coordinates
    const hitTestXcHandle = (point: { x: number; y: number }, isTouch: boolean): XcHandleRef | null => {
      const cur = latestRef.current;
      if (!cur.plannerEnabled || cur.view3d || cur.isFreeDrawing || cur.routePoints.length < 2) return null;
      const vRadius = isTouch ? 18 : 11;
      const mRadius = isTouch ? 16 : 10;
      const pts = cur.routePoints;
      // Check vertices top-down (last vertex wins when start & end overlap)
      for (let i = pts.length - 1; i >= 0; i--) {
        const sp = map.project([pts[i].lon, pts[i].lat]);
        if (Math.hypot(sp.x - point.x, sp.y - point.y) <= vRadius) {
          return { kind: 'vertex', idx: i };
        }
      }
      // Check midpoints
      for (let i = pts.length - 2; i >= 0; i--) {
        const midLon = (pts[i].lon + pts[i + 1].lon) / 2;
        const midLat = (pts[i].lat + pts[i + 1].lat) / 2;
        const sp = map.project([midLon, midLat]);
        if (Math.hypot(sp.x - point.x, sp.y - point.y) <= mRadius) {
          return { kind: 'mid', idx: i };
        }
      }
      return null;
    };

    // Right-click on vertex deletes it; right-click on map appends waypoint when XC planner is active
    map.on('contextmenu', (e) => {
      const cur = latestRef.current;
      if (cur.plannerEnabled && !cur.view3d && !cur.isFreeDrawing) {
        e.preventDefault();
        const hit = hitTestXcHandle(e.point, false);
        if (hit?.kind === 'vertex') {
          if (cur.routePoints.length > 2) {
            hoveredHandleRef.current = null;
            cur.onChangeRoutePoints(cur.routePoints.filter((_, i) => i !== hit.idx));
          }
          return;
        }
        cur.onChangeRoutePoints([...cur.routePoints, { lat: e.lngLat.lat, lon: e.lngLat.lng }]);
      }
    });

    // Double-click on vertex deletes it (without zooming the map)
    map.on('dblclick', (e) => {
      const cur = latestRef.current;
      if (!cur.plannerEnabled || cur.view3d || cur.isFreeDrawing) return;
      const hit = hitTestXcHandle(e.point, false);
      if (hit?.kind === 'vertex') {
        e.preventDefault();
        if (cur.routePoints.length > 2) {
          hoveredHandleRef.current = null;
          cur.onChangeRoutePoints(cur.routePoints.filter((_, i) => i !== hit.idx));
        }
      }
    });

    // Click on map inspects intersecting airspaces (when Airspaces enabled & not clicking an XC handle or free-drawing)
    map.on('click', (e) => {
      const cur = latestRef.current;
      if (cur.isFreeDrawing) return;
      if (hitTestXcHandle(e.point, false)) return;
      if (!cur.airspace.show) return;

      const clickPt: LatLon = { lat: e.lngLat.lat, lon: e.lngLat.lng };
      const hits = cur.airspaceZones.filter(
        (z) =>
          matchesAirspaceFilter(z, cur.airspace.filter, cur.airspace.maxAltitudeM) &&
          pointInPolygon(clickPt, z.coordinates),
      );
      if (hits.length === 0) return;

      const html = hits
        .slice(0, 5)
        .map(
          (z) =>
            `<div style="margin-bottom:6px;padding-bottom:6px;border-bottom:1px solid #eee;">
              <div class="fxc-popup-title">${escapeHtml(z.name)}</div>
              <div class="fxc-popup-meta">
                <span class="fxc-popup-badge" style="background:${AIRSPACE_CATEGORY_COLORS[z.category]}">Class ${escapeHtml(z.icaoClass)}</span>
                <span class="fxc-popup-badge" style="background:#555">${escapeHtml(z.type)}</span>
                <div style="margin-top:3px;">${escapeHtml(z.floorLabel)} – ${escapeHtml(z.topLabel)}</div>
              </div>
            </div>`,
        )
        .join('');

      popupRef.current?.remove();
      popupRef.current = new maplibregl.Popup({ closeButton: true, maxWidth: '280px' })
        .setLngLat(e.lngLat)
        .setHTML(html)
        .addTo(map);
    });

    // Free draw + WebGL XC handle drag pointer & touch handlers
    const startDraw = (lngLat: { lat: number; lng: number }) => {
      if (!latestRef.current.isFreeDrawing) return;
      drawingActiveRef.current = true;
      drawingPtsRef.current = [{ lat: lngLat.lat, lon: lngLat.lng }];
      updateXcSourcesDirect(map, true, [], null, drawingPtsRef.current, null);
    };

    const moveDraw = (lngLat: { lat: number; lng: number }) => {
      if (!drawingActiveRef.current || !latestRef.current.isFreeDrawing) return;
      const pt = { lat: lngLat.lat, lon: lngLat.lng };
      const arr = drawingPtsRef.current;
      if (arr.length === 0 || haversineKm(arr[arr.length - 1], pt) > 0.05) {
        arr.push(pt);
        updateXcSourcesDirect(map, true, [], null, arr, null);
      }
    };

    const finishFreeDraw = () => {
      if (!drawingActiveRef.current) return;
      drawingActiveRef.current = false;
      const rawStroke = drawingPtsRef.current;
      drawingPtsRef.current = [];
      if (rawStroke.length >= 2 && haversineKm(rawStroke[0], rawStroke[rawStroke.length - 1]) + rawStroke.length * 0.01 > 0.05) {
        const simplified = simplifyRouteDouglasPeucker(rawStroke);
        if (simplified.length >= 2) {
          latestRef.current.onChangeRoutePoints(simplified);
          return;
        }
      }
      // User clicked without drawing a stroke -> cleanly exit free draw and keep existing route
      latestRef.current.onCancelFreeDraw();
      syncOverlaysRef.current();
    };

    const startXcHandleDrag = (point: { x: number; y: number }, isTouch: boolean): boolean => {
      const hit = hitTestXcHandle(point, isTouch);
      if (!hit) return false;
      map.dragPan.disable();
      activeDragRef.current = true;
      hoveredHandleRef.current = hit;
      xcDragRef.current = {
        kind: hit.kind,
        idx: hit.idx,
        startX: point.x,
        startY: point.y,
        moved: false,
        livePts: null,
      };
      map.getCanvas().style.cursor = 'grabbing';
      return true;
    };

    const moveXcHandleDrag = (point: { x: number; y: number }, lngLat: { lat: number; lng: number }) => {
      const d = xcDragRef.current;
      if (!d) return;
      if (!d.moved && Math.hypot(point.x - d.startX, point.y - d.startY) > 2) {
        d.moved = true;
      }
      if (!d.moved) return;
      const cur = latestRef.current;
      const livePts = [...cur.routePoints];
      const nextPt = { lat: lngLat.lat, lon: lngLat.lng };
      if (d.kind === 'vertex') {
        if (!livePts[d.idx]) return;
        livePts[d.idx] = nextPt;
      } else {
        livePts.splice(d.idx + 1, 0, nextPt);
      }
      d.livePts = livePts;
      const draggedHover: XcHandleRef = { kind: 'vertex', idx: d.kind === 'mid' ? d.idx + 1 : d.idx };
      hoveredHandleRef.current = draggedHover;
      const liveScore = scorePoints(livePts, cur.league);
      updateXcSourcesDirect(map, true, livePts, liveScore, null, draggedHover);
      cur.onPreviewRoutePoints(livePts);
    };

    const finishXcHandleDrag = () => {
      const d = xcDragRef.current;
      if (!d) return;
      xcDragRef.current = null;
      activeDragRef.current = false;
      const cur = latestRef.current;
      if (!cur.isFreeDrawing) map.dragPan.enable();
      map.getCanvas().style.cursor = cur.isFreeDrawing ? 'crosshair' : '';
      cur.onPreviewRoutePoints(null);
      if (d.moved && d.livePts) {
        cur.onChangeRoutePoints(d.livePts);
      } else if (!d.moved && d.kind === 'mid') {
        const a = cur.routePoints[d.idx];
        const b = cur.routePoints[d.idx + 1];
        if (a && b) {
          const next = [...cur.routePoints];
          next.splice(d.idx + 1, 0, { lat: (a.lat + b.lat) / 2, lon: (a.lon + b.lon) / 2 });
          cur.onChangeRoutePoints(next);
        }
      }
    };

    map.on('mousedown', (e) => {
      if (e.originalEvent.button !== 0) return;
      if (latestRef.current.isFreeDrawing) {
        startDraw(e.lngLat);
        return;
      }
      if (startXcHandleDrag(e.point, false)) {
        e.preventDefault();
      }
    });

    map.on('mousemove', (e) => {
      if (drawingActiveRef.current) {
        moveDraw(e.lngLat);
        return;
      }
      if (xcDragRef.current) {
        moveXcHandleDrag(e.point, e.lngLat);
        return;
      }
      const cur = latestRef.current;
      if (cur.isFreeDrawing) return;
      const hit = hitTestXcHandle(e.point, false);
      const prev = hoveredHandleRef.current;
      const changed = prev?.kind !== hit?.kind || prev?.idx !== hit?.idx;
      if (changed) {
        hoveredHandleRef.current = hit;
        map.getCanvas().style.cursor = hit ? 'pointer' : '';
        if (cur.plannerEnabled && !cur.view3d) {
          updateXcSourcesDirect(map, true, cur.routePoints, cur.routeScore, null, hit);
        }
      }
    });

    map.on('mouseup', () => {
      finishXcHandleDrag();
      finishFreeDraw();
    });

    map.on('touchstart', (e) => {
      if (e.points.length !== 1) return;
      if (latestRef.current.isFreeDrawing) {
        e.preventDefault();
        startDraw(e.lngLat);
        return;
      }
      if (startXcHandleDrag(e.point, true)) {
        e.preventDefault();
      }
    });

    map.on('touchmove', (e) => {
      if (drawingActiveRef.current) {
        e.preventDefault();
        moveDraw(e.lngLat);
        return;
      }
      if (xcDragRef.current) {
        e.preventDefault();
        moveXcHandleDrag(e.point, e.lngLat);
      }
    });

    map.on('touchend', () => {
      finishXcHandleDrag();
      finishFreeDraw();
    });

    const onWindowPointerUp = () => {
      finishXcHandleDrag();
      finishFreeDraw();
    };
    window.addEventListener('mouseup', onWindowPointerUp);
    window.addEventListener('touchend', onWindowPointerUp);

    return () => {
      window.removeEventListener('mouseup', onWindowPointerUp);
      window.removeEventListener('touchend', onWindowPointerUp);
      popupRef.current?.remove();
      liveMarkersRef.current.forEach((m) => m.remove());
      trackMarkerRef.current?.remove();
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Re-apply style when mapStyle / view3d / exaggeration / sunEnabled changes
  const firstStyleRenderRef = useRef(true);
  useEffect(() => {
    if (firstStyleRenderRef.current) {
      firstStyleRenderRef.current = false;
      return;
    }
    const map = mapRef.current;
    if (!map) return;
    styleLoadedRef.current = false;
    mountedSkywaysKeyRef.current = null;
    map.setStyle(buildMapStyle(mapStyle, view3d, exaggeration, sunEnabled), { diff: false });
    map.easeTo({
      pitch: view3d ? 58 : 0,
      bearing: view3d ? map.getBearing() : 0,
      duration: 500,
    });
  }, [mapStyle, view3d, exaggeration, sunEnabled]);

  // Sync dynamic overlays whenever data changes (skip during active vertex/midpoint drag so 60fps direct updater owns sources)
  useEffect(() => {
    if (activeDragRef.current) return;
    syncMapOverlays();
  }, [syncMapOverlays]);

  // Update scale bar unit immediately when units.distance changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const c = map.getCenter();
    setScaleInfo(computeScaleBar(c.lat, map.getZoom(), units.distance));
  }, [units.distance]);

  // Resize map smoothly when sidebar or chart dock opens/closes
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const t = setTimeout(() => map.resize(), 220);
    return () => clearTimeout(t);
  }, [sidebarOpen, tracks.length, selectedLivePilotId]);

  // CRITICAL Free Draw fix: disable dragPan & doubleClickZoom IMMEDIATELY when isFreeDrawing turns on!
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.getCanvas().style.cursor = isFreeDrawing ? 'crosshair' : '';
    if (isFreeDrawing) {
      map.dragPan.disable();
      map.doubleClickZoom.disable();
      drawingPtsRef.current = [];
      updateXcSourcesDirect(map, true, [], null, []);
    } else {
      map.dragPan.enable();
      map.doubleClickZoom.enable();
      drawingActiveRef.current = false;
      drawingPtsRef.current = [];
      syncOverlaysRef.current();
    }
  }, [isFreeDrawing, updateXcSourcesDirect]);

  // Allow Escape key to cancel Free Draw cleanly
  useEffect(() => {
    if (!isFreeDrawing) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancelFreeDraw();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isFreeDrawing, onCancelFreeDraw]);

  // Handle imperative flyTo / fitBounds requests
  const handledInitialFlyRef = useRef(false);
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !flyToRequest) return;
    const isInitial = !handledInitialFlyRef.current && flyToRequest.nonce === 0;
    handledInitialFlyRef.current = true;
    const duration = isInitial ? 0 : 700;
    if (flyToRequest.bounds) {
      map.fitBounds(
        [
          [flyToRequest.bounds[0], flyToRequest.bounds[1]],
          [flyToRequest.bounds[2], flyToRequest.bounds[3]],
        ],
        { padding: { top: 60, bottom: 60, left: 60, right: 160 }, maxZoom: 14.5, duration },
      );
    } else {
      map.flyTo({
        center: [flyToRequest.lon, flyToRequest.lat],
        zoom: flyToRequest.zoom ?? Math.max(map.getZoom(), 11.5),
        duration,
      });
    }
  }, [flyToRequest]);

  // Render Live Pilot DOM Markers
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    liveMarkersRef.current.forEach((m) => m.remove());
    liveMarkersRef.current = [];

    const nowSec = Math.floor(Date.now() / 1000);

    for (const pilot of livePilots) {
      const el = document.createElement('div');
      el.className = 'fxc-pilot-marker';
      const agl = pilot.gndAlt !== null ? Math.max(0, pilot.alt - pilot.gndAlt) : null;
      const isSelected = pilot.id === selectedLivePilotId;

      const dot = document.createElement('div');
      dot.className = `fxc-pilot-dot${pilot.isEmergency ? ' emergency' : ''}`;
      dot.style.backgroundColor = pilot.isEmergency ? '#eb445a' : pilot.color;
      if (isSelected) {
        dot.style.width = '18px';
        dot.style.height = '18px';
      }
      el.appendChild(dot);

      if (liveDisplayLabels || isSelected) {
        const lbl = document.createElement('div');
        lbl.className = 'fxc-pilot-label';
        const aglSpan = agl !== null ? `<span class="agl">${formatAltitude(agl, units.altitude)} AGL</span>` : '';
        lbl.innerHTML = `${escapeHtml(pilot.name)}${aglSpan}`;
        el.appendChild(lbl);
      }

      el.addEventListener('click', (ev) => {
        ev.stopPropagation();
        onSelectLivePilot(pilot.id);
        const ageText = formatMinutesAgo(nowSec - pilot.timeSec);
        const warnings: string[] = [];
        if (pilot.isEmergency) {
          warnings.push(`<div style="color:#c62828;font-weight:700;"><i class="las la-first-aid"></i> Emergency</div>`);
        }
        if (pilot.isLowBattery) {
          warnings.push(`<div style="color:#d97706;"><i class="las la-battery-empty"></i> Low Battery</div>`);
        }
        const msgHtml = pilot.message
          ? `<div style="margin-top:4px;font-style:italic;color:#222;"><i class="las la-sms"></i> “${escapeHtml(pilot.message.text)}”</div>`
          : '';
        const aglParen = agl !== null ? ` (${formatAltitude(agl, units.altitude)} AGL)` : '';
        const html = `
          <div class="fxc-popup-title" style="color:${pilot.color}">${escapeHtml(pilot.name)}</div>
          ${warnings.join('')}
          <div class="fxc-popup-meta">
            <div><strong>Alt:</strong> ${formatAltitude(pilot.alt, units.altitude)}${aglParen}</div>
            <div><strong>Speed:</strong> ${formatSpeed(pilot.speedKmh, units.speed, 0)} · <strong>${escapeHtml(pilot.tracker)}</strong></div>
            <div><strong>Updated:</strong> -${ageText} ago</div>
            ${msgHtml}
          </div>
        `;
        popupRef.current?.remove();
        popupRef.current = new maplibregl.Popup({ closeButton: true, offset: 14 })
          .setLngLat([pilot.lon, pilot.lat])
          .setHTML(html)
          .addTo(map);
      });

      const marker = new maplibregl.Marker({ element: el, anchor: 'top' })
        .setLngLat([pilot.lon, pilot.lat])
        .addTo(map);
      liveMarkersRef.current.push(marker);
    }
  }, [livePilots, liveDisplayLabels, selectedLivePilotId, units, onSelectLivePilot]);

  // Render Active Loaded Track Glider Marker & Lock-on-Pilot panning
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (!activeTrack) {
      trackMarkerRef.current?.remove();
      trackMarkerRef.current = null;
      return;
    }

    const fix = interpolateFixAtTime(activeTrack, currentTimeSec);
    if (!trackMarkerRef.current) {
      const el = document.createElement('div');
      el.className = 'fxc-pilot-marker';
      trackMarkerRef.current = new maplibregl.Marker({ element: el, anchor: 'center' })
        .setLngLat([fix.lon, fix.lat])
        .addTo(map);
    } else {
      trackMarkerRef.current.setLngLat([fix.lon, fix.lat]);
    }

    const el = trackMarkerRef.current.getElement();
    const agl = fix.gndAlt !== null ? Math.max(0, fix.alt - fix.gndAlt) : null;
    const aglSpan = agl !== null ? `<span class="agl">${formatAltitude(agl, units.altitude)} AGL</span>` : '';
    el.innerHTML = `
      <div class="fxc-pilot-dot" style="width:18px;height:18px;background:${activeTrack.color};border-width:3px;"></div>
      ${
        trackDisplayLabels
          ? `<div class="fxc-pilot-label">${escapeHtml(activeTrack.name)}${aglSpan}</div>`
          : ''
      }
    `;

    if (lockOnPilot) {
      const bounds = map.getBounds();
      if (!bounds.contains([fix.lon, fix.lat])) {
        map.panTo([fix.lon, fix.lat], { duration: 250 });
      }
    }
  }, [activeTrack, currentTimeSec, trackDisplayLabels, lockOnPilot, units.altitude]);

  const currentStyleOption = MAP_STYLE_OPTIONS.find((s) => s.id === mapStyle) ?? MAP_STYLE_OPTIONS[0];
  const activeName = activeTrack?.name ?? selectedLivePilot?.name ?? null;
  const activeColor = activeTrack?.color ?? selectedLivePilot?.color ?? '#111';

  return (
    <div
      className="fxc-map-container"
      onDragOver={(e) => {
        e.preventDefault();
        setDraggingFiles(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDraggingFiles(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDraggingFiles(false);
        const files = Array.from(e.dataTransfer.files);
        if (files.length > 0) onDropFiles(files);
      }}
    >
      {useCanvasFallback ? (
        <CanvasMapFallback
          center={initialCenter}
          zoom={initialZoom}
          mapStyle={mapStyle}
          view3d={view3d}
          skyways={skyways}
          airspace={airspace}
          filteredAirspaces={filteredAirspaces}
          livePilots={livePilots}
          liveDisplayLabels={liveDisplayLabels}
          selectedLivePilotId={selectedLivePilotId}
          onSelectLivePilot={onSelectLivePilot}
          tracks={tracks}
          activeTrackId={activeTrackId}
          currentTimeSec={currentTimeSec}
          trackDisplayLabels={trackDisplayLabels}
          plannerEnabled={plannerEnabled}
          routePoints={routePoints}
          routeScore={routeScore}
          isFreeDrawing={isFreeDrawing}
          onChangeRoutePoints={onChangeRoutePoints}
          onCancelFreeDraw={onCancelFreeDraw}
          units={units}
          flyToRequest={flyToRequest}
          onViewportChange={(c, z, bounds) => {
            setScaleInfo(computeScaleBar(c.lat, z, units.distance));
            onCenterChange(c, z, bounds);
          }}
          zoomControlRef={fallbackZoomRef}
        />
      ) : (
        <div ref={containerRef} className="fxc-map-canvas" aria-label="Map" role="region" />
      )}

      {/* Free Draw instruction pill */}
      {plannerEnabled && !view3d && isFreeDrawing && (
        <div className="fxc-freedraw-banner" role="status">
          Drag on the map to draw your XC route — Esc to cancel
        </div>
      )}

      {/* Top-Left Floating Neon-Green Controls (exact FlyXC style) */}
      <div className="fxc-top-left-stack">
        {!sidebarOpen && (
          <button
            type="button"
            className="fxc-neon-box fxc-menu-trigger"
            aria-label="Open menu"
            onClick={onOpenSidebar}
          >
            <i aria-hidden="true" className="la la-bars" />
          </button>
        )}

        {activeName && (
          <div
            className="fxc-neon-box fxc-name-pill"
            role="button"
            tabIndex={0}
            onClick={onOpenTrackOrLiveModal}
            title="Select or close track"
          >
            <i aria-hidden="true" className="las la-user-astronaut la-lg" style={{ color: activeColor }} />
            <span>{activeName}</span>
          </div>
        )}

        {activeFix && (
          <div
            className="fxc-neon-box fxc-hud-box"
            role="button"
            tabIndex={0}
            onClick={onOpenPreferences}
            title="Click to change units"
            data-testid="telemetry-hud"
          >
            <ul>
              <li>{formatAltitude(activeFix.alt, units.altitude)} [Alt]</li>
              {activeFix.gndAlt !== null && (
                <li>{formatAltitude(Math.max(0, activeFix.alt - activeFix.gndAlt), units.altitude)} [AGL]</li>
              )}
              {activeTrack && <li>{formatVario(activeFix.vz, units.vario)} [Vz]</li>}
              <li>{formatSpeed(activeFix.vx, units.speed, 1)} [Vx]</li>
              <li>{new Date(activeFix.timeSec * 1000).toLocaleTimeString()}</li>
              <li>{new Date(activeFix.timeSec * 1000).toLocaleDateString()}</li>
            </ul>
          </div>
        )}
      </div>

      {/* Top-Right Map Style Selector + Docked XC Planner Card */}
      <div className="fxc-top-right-stack">
        <div className="fxc-style-dropdown-wrap">
          <button
            type="button"
            className="fxc-style-btn"
            aria-label="Change map style"
            aria-expanded={styleMenuOpen}
            onClick={() => setStyleMenuOpen((o) => !o)}
          >
            <span>{currentStyleOption.shortLabel}</span>
            <span className="fxc-style-caret">▼</span>
          </button>

          {styleMenuOpen && (
            <div className="fxc-style-menu" role="menu">
              {MAP_STYLE_OPTIONS.filter((o) => o.group === 'base').map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  role="menuitem"
                  className={`fxc-style-option${opt.id === mapStyle ? ' active' : ''}`}
                  onClick={() => {
                    onChangeMapStyle(opt.id);
                    setStyleMenuOpen(false);
                  }}
                >
                  <span>{opt.label}</span>
                  {opt.id === mapStyle && <i aria-hidden="true" className="las la-check" />}
                </button>
              ))}
              <div className="fxc-style-menu-divider" />
              {MAP_STYLE_OPTIONS.filter((o) => o.group === 'topo').map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  role="menuitem"
                  className={`fxc-style-option${opt.id === mapStyle ? ' active' : ''}`}
                  onClick={() => {
                    onChangeMapStyle(opt.id);
                    setStyleMenuOpen(false);
                  }}
                >
                  <span>{opt.label}</span>
                  {opt.id === mapStyle && <i aria-hidden="true" className="las la-check" />}
                </button>
              ))}
            </div>
          )}
        </div>

        {plannerEnabled && !view3d && (
          <PlannerCard
            score={routeScore}
            totalDistanceKm={routeTotalKm}
            speedKmh={plannerSpeedKmh}
            units={units}
            league={league}
            isFreeDrawing={isFreeDrawing}
            hasCurrentTrack={Boolean(activeTrack)}
            scoringTrack={scoringTrack}
            onClose={onClosePlanner}
            onChangeSpeed={onChangePlannerSpeed}
            onToggleFreeDraw={onToggleFreeDraw}
            onCloseFlight={onCloseFlight}
            onShare={onShareRoute}
            onDownload={onDownloadWaypoints}
            onReset={onResetRoute}
            onScoreTrack={onScoreTrack}
          />
        )}
      </div>

      {/* Bottom-Right Custom Zoom + 3D Reset Controls */}
      <div className="fxc-bottom-right-controls">
        {view3d && (
          <div className="fxc-3d-compass-bar">
            <button
              type="button"
              className="fxc-zoom-btn"
              title="Reset North & 3D tilt"
              aria-label="Reset compass"
              onClick={() => {
                if (useCanvasFallback) fallbackZoomRef.current.reset3d();
                else mapRef.current?.easeTo({ bearing: 0, pitch: 58, duration: 400 });
              }}
            >
              <i aria-hidden="true" className="las la-compass" style={{ fontSize: 20 }} />
            </button>
          </div>
        )}
        <div className="fxc-zoom-stack">
          <button
            type="button"
            className="fxc-zoom-btn"
            aria-label="Zoom in"
            title="Zoom in"
            onClick={() => {
              if (useCanvasFallback) fallbackZoomRef.current.zoomIn();
              else mapRef.current?.zoomIn({ duration: 250 });
            }}
          >
            +
          </button>
          <button
            type="button"
            className="fxc-zoom-btn"
            aria-label="Zoom out"
            title="Zoom out"
            onClick={() => {
              if (useCanvasFallback) fallbackZoomRef.current.zoomOut();
              else mapRef.current?.zoomOut({ duration: 250 });
            }}
          >
            −
          </button>
        </div>
      </div>

      {/* Dynamic Scale Bar */}
      <div className="fxc-scale-bar" aria-label={`Map scale ${scaleInfo.label}`}>
        <span>{scaleInfo.label}</span>
        <div className="fxc-scale-line" style={{ width: `${scaleInfo.widthPx}px` }} />
      </div>

      {/* Drag & Drop File Overlay */}
      {draggingFiles && (
        <div className="fxc-drop-overlay">
          <div className="fxc-drop-card">
            <i aria-hidden="true" className="las la-cloud-upload-alt la-2x" />
            <span>Drop IGC/GPX/KML tracks or OpenAir/GeoJSON airspaces here</span>
          </div>
        </div>
      )}
    </div>
  );
};
