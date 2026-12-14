import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AirspaceConfig,
  AirspaceZone,
  FlightTrack,
  LatLon,
  LivePilot,
  MapStyleId,
  SkywaysConfig,
  Units,
  XCScore,
} from '../types/flyxc';
import { AIRSPACE_CATEGORY_COLORS } from '../data/airspaces';
import { createCirclePolygon, haversineKm, pointInPolygon } from '../lib/geo';
import { buildSkywaysTileTemplate, getSkywaysMaxZoom } from '../lib/mapStyles';
import { interpolateFixAtTime } from '../lib/trackParser';
import { formatAltitude, formatMinutesAgo, formatSpeed } from '../lib/units';
import {
  buildFaiSectorsForTriangle,
  CIRCUIT_COLORS,
  CLOSING_CIRCLE_COLOR,
  simplifyRouteDouglasPeucker,
} from '../lib/xcScorer';
import type { FlyToRequest, ViewportBounds } from './MapView';

interface CanvasMapFallbackProps {
  center: LatLon;
  zoom: number;
  mapStyle: MapStyleId;
  view3d: boolean;
  skyways: SkywaysConfig;
  airspace: AirspaceConfig;
  filteredAirspaces: AirspaceZone[];
  livePilots: LivePilot[];
  liveDisplayLabels: boolean;
  selectedLivePilotId: string | null;
  onSelectLivePilot: (id: string | null) => void;
  tracks: FlightTrack[];
  activeTrackId: string | null;
  currentTimeSec: number;
  trackDisplayLabels: boolean;
  plannerEnabled: boolean;
  routePoints: LatLon[];
  routeScore: XCScore | null;
  isFreeDrawing: boolean;
  onChangeRoutePoints: (pts: LatLon[]) => void;
  onCancelFreeDraw: () => void;
  units: Units;
  flyToRequest: FlyToRequest | null;
  onViewportChange: (center: LatLon, zoom: number, bounds: ViewportBounds) => void;
  zoomControlRef: React.MutableRefObject<{ zoomIn: () => void; zoomOut: () => void; reset3d: () => void }>;
}

const TILE_SIZE = 256;

function project(lat: number, lon: number, zoom: number): { x: number; y: number } {
  const scale = TILE_SIZE * Math.pow(2, zoom);
  const x = ((lon + 180) / 360) * scale;
  const sinLat = Math.sin((Math.max(-85.05, Math.min(85.05, lat)) * Math.PI) / 180);
  const y = (0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI)) * scale;
  return { x, y };
}

function unproject(x: number, y: number, zoom: number): LatLon {
  const scale = TILE_SIZE * Math.pow(2, zoom);
  const lon = (x / scale) * 360 - 180;
  const n = Math.PI - (2 * Math.PI * y) / scale;
  const lat = (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
  return { lat, lon };
}

function getBaseTileUrl(styleId: MapStyleId, z: number, x: number, y: number): string {
  const sub = ['a', 'b', 'c'][(x + y) % 3];
  switch (styleId) {
    case 'satellite':
    case 'hybrid':
      return `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`;
    case 'roadmap':
      return `https://tile.openstreetmap.org/${z}/${x}/${y}.png`;
    case 'topo.fr':
      return `https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2&STYLE=normal&FORMAT=image/png&TILEMATRIXSET=PM&TILEMATRIX=${z}&TILEROW=${y}&TILECOL=${x}`;
    case 'topo.fr.oaci':
      return `https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=GEOGRAPHICALGRIDSYSTEMS.MAPS.SCAN-OACI&STYLE=normal&FORMAT=image/jpeg&TILEMATRIXSET=PM&TILEMATRIX=${z}&TILEROW=${y}&TILECOL=${x}`;
    case 'topo.es':
      return `https://www.ign.es/wmts/mapa-raster?layer=MTN&style=default&tilematrixset=GoogleMapsCompatible&Service=WMTS&Request=GetTile&Version=1.0.0&Format=image/jpeg&TileMatrix=${z}&TileCol=${x}&TileRow=${y}`;
    case 'topo.otm':
      return `https://${sub}.tile.opentopomap.org/${z}/${x}/${y}.png`;
    case 'terrain':
    default:
      return `https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/${z}/${y}/${x}`;
  }
}

export const CanvasMapFallback: React.FC<CanvasMapFallbackProps> = ({
  center: initialCenter,
  zoom: initialZoom,
  mapStyle,
  view3d,
  skyways,
  airspace,
  filteredAirspaces,
  livePilots,
  liveDisplayLabels,
  selectedLivePilotId,
  onSelectLivePilot,
  tracks,
  activeTrackId,
  currentTimeSec,
  trackDisplayLabels,
  plannerEnabled,
  routePoints,
  routeScore,
  isFreeDrawing,
  onChangeRoutePoints,
  onCancelFreeDraw,
  units,
  flyToRequest,
  onViewportChange,
  zoomControlRef,
}) => {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const tileCacheRef = useRef<Map<string, HTMLImageElement | 'loading' | 'error'>>(new Map());
  const [size, setSize] = useState({ w: 1000, h: 700 });
  const [viewCenter, setViewCenter] = useState<LatLon>(initialCenter);
  const [viewZoom, setViewZoom] = useState<number>(initialZoom);
  const [renderTick, setRenderTick] = useState(0);
  const [popup, setPopup] = useState<{ lat: number; lon: number; title: string; lines: string[] } | null>(null);

  const suppressContextUntilRef = useRef(0);

  const dragStateRef = useRef<{
    mode: 'none' | 'pan' | 'wpt' | 'mid' | 'draw';
    startX: number;
    startY: number;
    startCenter: LatLon;
    moved: boolean;
    wptIdx: number;
    drawPts: LatLon[];
  }>({ mode: 'none', startX: 0, startY: 0, startCenter: initialCenter, moved: false, wptIdx: -1, drawPts: [] });

  useEffect(() => {
    zoomControlRef.current = {
      zoomIn: () => setViewZoom((z) => Math.min(17, Number((z + 1).toFixed(2)))),
      zoomOut: () => setViewZoom((z) => Math.max(3, Number((z - 1).toFixed(2)))),
      reset3d: () => {},
    };
  }, [zoomControlRef]);

  // Attach non-passive wheel zoom listener cleanly
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      setViewZoom((z) => Math.max(3, Math.min(17, Number((z + (e.deltaY < 0 ? 0.6 : -0.6)).toFixed(2)))));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  useEffect(() => {
    const c = project(viewCenter.lat, viewCenter.lon, viewZoom);
    const nw = unproject(c.x - size.w / 2, c.y - size.h / 2, viewZoom);
    const se = unproject(c.x + size.w / 2, c.y + size.h / 2, viewZoom);
    onViewportChange(viewCenter, viewZoom, [nw.lon, se.lat, se.lon, nw.lat]);
  }, [viewCenter, viewZoom, size, onViewportChange]);

  useEffect(() => {
    if (!flyToRequest) return;
    if (flyToRequest.bounds) {
      const [minLon, minLat, maxLon, maxLat] = flyToRequest.bounds;
      const lat = (minLat + maxLat) / 2;
      const lon = (minLon + maxLon) / 2;
      const span = Math.max(0.02, Math.max(maxLat - minLat, maxLon - minLon));
      const z = Math.max(4, Math.min(13.5, Math.log2(360 / span) - 1.2));
      setViewCenter({ lat, lon });
      setViewZoom(z);
    } else {
      setViewCenter({ lat: flyToRequest.lat, lon: flyToRequest.lon });
      if (flyToRequest.zoom) setViewZoom(flyToRequest.zoom);
    }
  }, [flyToRequest]);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const update = () => {
      const r = el.getBoundingClientRect();
      setSize({ w: Math.max(200, Math.floor(r.width)), h: Math.max(200, Math.floor(r.height)) });
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const latLonToScreen = useCallback(
    (lat: number, lon: number) => {
      const c = project(viewCenter.lat, viewCenter.lon, viewZoom);
      const p = project(lat, lon, viewZoom);
      return { x: p.x - c.x + size.w / 2, y: p.y - c.y + size.h / 2 };
    },
    [viewCenter, viewZoom, size],
  );

  const screenToLatLon = useCallback(
    (sx: number, sy: number): LatLon => {
      const c = project(viewCenter.lat, viewCenter.lon, viewZoom);
      return unproject(c.x + (sx - size.w / 2), c.y + (sy - size.h / 2), viewZoom);
    },
    [viewCenter, viewZoom, size],
  );

  const loadTile = useCallback((url: string): HTMLImageElement | null => {
    const cache = tileCacheRef.current;
    const existing = cache.get(url);
    if (existing instanceof HTMLImageElement) return existing;
    if (existing === 'loading' || existing === 'error') return null;
    if (cache.size > 500) {
      const oldestKey = cache.keys().next().value;
      if (oldestKey !== undefined) cache.delete(oldestKey);
    }
    cache.set(url, 'loading');
    const img = new Image();
    img.referrerPolicy = 'no-referrer';
    img.onload = () => {
      cache.set(url, img);
      setRenderTick((t) => t + 1);
    };
    img.onerror = () => {
      cache.set(url, 'error');
    };
    img.src = url;
    return null;
  }, []);

  const activeTrack = useMemo(
    () => tracks.find((t) => t.id === activeTrackId) ?? null,
    [tracks, activeTrackId],
  );

  // Render slippy tiles + vector overlays onto Canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = size.w * dpr;
    canvas.height = size.h * dpr;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.fillStyle = '#dce8d5';
    ctx.fillRect(0, 0, size.w, size.h);

    const tileZ = Math.max(2, Math.min(16, Math.round(viewZoom)));
    const scaleFactor = Math.pow(2, viewZoom - tileZ);
    const drawTileSize = TILE_SIZE * scaleFactor;
    const centerWorld = project(viewCenter.lat, viewCenter.lon, tileZ);
    const maxTile = 1 << tileZ;

    const minTx = Math.floor((centerWorld.x - size.w / 2 / scaleFactor) / TILE_SIZE);
    const maxTx = Math.floor((centerWorld.x + size.w / 2 / scaleFactor) / TILE_SIZE);
    const minTy = Math.max(0, Math.floor((centerWorld.y - size.h / 2 / scaleFactor) / TILE_SIZE));
    const maxTy = Math.min(maxTile - 1, Math.floor((centerWorld.y + size.h / 2 / scaleFactor) / TILE_SIZE));

    // 1. Base map tiles
    for (let ty = minTy; ty <= maxTy; ty++) {
      for (let tx = minTx; tx <= maxTx; tx++) {
        const wrappedX = ((tx % maxTile) + maxTile) % maxTile;
        const url = getBaseTileUrl(mapStyle, tileZ, wrappedX, ty);
        const img = loadTile(url);
        const dx = (tx * TILE_SIZE - centerWorld.x) * scaleFactor + size.w / 2;
        const dy = (ty * TILE_SIZE - centerWorld.y) * scaleFactor + size.h / 2;
        if (img) {
          ctx.drawImage(img, dx, dy, drawTileSize + 0.5, drawTileSize + 0.5);
        }
      }
    }

    // 2. Skyways TMS overlay (thermal.kk7.ch)
    if (skyways.show) {
      const skyZ = Math.min(getSkywaysMaxZoom(skyways.layer), tileZ);
      const skyScale = Math.pow(2, viewZoom - skyZ);
      const skyDrawSize = TILE_SIZE * skyScale;
      const skyCenter = project(viewCenter.lat, viewCenter.lon, skyZ);
      const skyMax = 1 << skyZ;
      const sMinX = Math.floor((skyCenter.x - size.w / 2 / skyScale) / TILE_SIZE);
      const sMaxX = Math.floor((skyCenter.x + size.w / 2 / skyScale) / TILE_SIZE);
      const sMinY = Math.max(0, Math.floor((skyCenter.y - size.h / 2 / skyScale) / TILE_SIZE));
      const sMaxY = Math.min(skyMax - 1, Math.floor((skyCenter.y + size.h / 2 / skyScale) / TILE_SIZE));
      const skyTemplate = buildSkywaysTileTemplate(skyways, window.location.hostname);

      ctx.save();
      ctx.globalAlpha = skyways.opacity / 100;
      for (let ty = sMinY; ty <= sMaxY; ty++) {
        for (let tx = sMinX; tx <= sMaxX; tx++) {
          const wx = ((tx % skyMax) + skyMax) % skyMax;
          const tmsY = skyMax - 1 - ty;
          const url = skyTemplate
            .replace('{z}', String(skyZ))
            .replace('{x}', String(wx))
            .replace('{y}', String(tmsY));
          const img = loadTile(url);
          if (img) {
            const dx = (tx * TILE_SIZE - skyCenter.x) * skyScale + size.w / 2;
            const dy = (ty * TILE_SIZE - skyCenter.y) * skyScale + size.h / 2;
            ctx.drawImage(img, dx, dy, skyDrawSize + 0.5, skyDrawSize + 0.5);
          }
        }
      }
      ctx.restore();
    }

    // 3. Airspace polygons
    if (airspace.show) {
      for (const z of filteredAirspaces) {
        if (z.coordinates.length < 3) continue;
        ctx.beginPath();
        z.coordinates.forEach(([lon, lat], i) => {
          const pt = latLonToScreen(lat, lon);
          if (i === 0) ctx.moveTo(pt.x, pt.y);
          else ctx.lineTo(pt.x, pt.y);
        });
        ctx.closePath();
        ctx.fillStyle = AIRSPACE_CATEGORY_COLORS[z.category];
        ctx.globalAlpha = airspace.opacity / 100;
        ctx.fill();
        ctx.globalAlpha = Math.min(0.95, airspace.opacity / 100 + 0.35);
        ctx.strokeStyle = AIRSPACE_CATEGORY_COLORS[z.category];
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }

    // 4. Live track trails
    for (const p of livePilots) {
      if (p.fixes.length < 2) continue;
      ctx.beginPath();
      p.fixes.forEach((f, i) => {
        const pt = latLonToScreen(f.lat, f.lon);
        if (i === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      });
      ctx.strokeStyle = p.color;
      ctx.lineWidth = p.id === selectedLivePilotId ? 3.5 : 2;
      ctx.globalAlpha = p.id === selectedLivePilotId ? 0.95 : 0.65;
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // 5. Loaded flight tracks
    for (const trk of tracks) {
      if (trk.fixes.length < 2) continue;
      const isAct = trk.id === activeTrackId;
      ctx.beginPath();
      trk.fixes.forEach((f, i) => {
        const pt = latLonToScreen(f.lat, f.lon);
        if (i === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      });
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = isAct ? 6 : 4;
      ctx.globalAlpha = isAct ? 0.85 : 0.45;
      ctx.stroke();

      ctx.strokeStyle = trk.color;
      ctx.lineWidth = isAct ? 3.5 : 2.2;
      ctx.globalAlpha = isAct ? 1 : 0.55;
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // 6. XC Planning overlays (or active Free Draw stroke)
    if (plannerEnabled && !view3d) {
      const drawStroke = dragStateRef.current.mode === 'draw' ? dragStateRef.current.drawPts : [];
      if (isFreeDrawing) {
        if (drawStroke.length >= 2) {
          ctx.beginPath();
          drawStroke.forEach((pt, i) => {
            const s = latLonToScreen(pt.lat, pt.lon);
            if (i === 0) ctx.moveTo(s.x, s.y);
            else ctx.lineTo(s.x, s.y);
          });
          ctx.strokeStyle = '#ff6600';
          ctx.lineWidth = 3;
          ctx.stroke();
        }
      } else if (routePoints.length >= 2) {
        if (routeScore?.trianglePoints) {
          const [tp1, tp2, tp3] = routeScore.trianglePoints;
          const polys = buildFaiSectorsForTriangle(tp1, tp2, tp3);
          for (const poly of polys) {
            ctx.beginPath();
            poly.ring.forEach(([lon, lat], i) => {
              const p = latLonToScreen(lat, lon);
              if (i === 0) ctx.moveTo(p.x, p.y);
              else ctx.lineTo(p.x, p.y);
            });
            ctx.closePath();
            ctx.fillStyle = poly.color;
            ctx.globalAlpha = 0.3;
            ctx.fill();
            ctx.globalAlpha = 0.75;
            ctx.strokeStyle = poly.color;
            ctx.lineWidth = 1.5;
            ctx.stroke();
          }
          ctx.globalAlpha = 1;
        }

        if (routeScore?.closing) {
          const ring = createCirclePolygon(routeScore.closing.startPoint, routeScore.closing.radiusKm, 48);
          ctx.beginPath();
          ring.forEach(([lon, lat], i) => {
            const p = latLonToScreen(lat, lon);
            if (i === 0) ctx.moveTo(p.x, p.y);
            else ctx.lineTo(p.x, p.y);
          });
          ctx.closePath();
          ctx.fillStyle = CLOSING_CIRCLE_COLOR;
          ctx.globalAlpha = 0.28;
          ctx.fill();
          ctx.strokeStyle = '#b88600';
          ctx.globalAlpha = 0.85;
          ctx.lineWidth = 1.5;
          ctx.stroke();
          ctx.globalAlpha = 1;
        }

        // Raw black line (visible on unscored legs outside optimized circuit)
        ctx.beginPath();
        routePoints.forEach((pt, i) => {
          const s = latLonToScreen(pt.lat, pt.lon);
          if (i === 0) ctx.moveTo(s.x, s.y);
          else ctx.lineTo(s.x, s.y);
        });
        ctx.strokeStyle = '#111111';
        ctx.lineWidth = 1.25;
        ctx.stroke();

        // Dark casing + 3px colored optimized XC circuit line
        if (routeScore && routeScore.path.length >= 2) {
          ctx.beginPath();
          routeScore.path.forEach((pt, i) => {
            const s = latLonToScreen(pt.lat, pt.lon);
            if (i === 0) ctx.moveTo(s.x, s.y);
            else ctx.lineTo(s.x, s.y);
          });
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.strokeStyle = 'rgba(26, 26, 26, 0.65)';
          ctx.lineWidth = 5;
          ctx.stroke();

          ctx.strokeStyle = CIRCUIT_COLORS[routeScore.circuitType];
          ctx.lineWidth = 3;
          ctx.globalAlpha = 0.95;
          ctx.stroke();
          ctx.globalAlpha = 1;
        }

        // 100px-spaced haloed black chevrons above the route line
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        for (let i = 0; i < routePoints.length - 1; i++) {
          const a = latLonToScreen(routePoints[i].lat, routePoints[i].lon);
          const b = latLonToScreen(routePoints[i + 1].lat, routePoints[i + 1].lon);
          const len = Math.hypot(b.x - a.x, b.y - a.y);
          if (len < 30) continue;
          const ang = Math.atan2(b.y - a.y, b.x - a.x);
          const count = Math.floor(len / 100);
          for (let s = 1; s <= count; s++) {
            const distPx = s * 100;
            if (distPx > len - 12) break;
            const t = distPx / len;
            const ax = a.x + (b.x - a.x) * t;
            const ay = a.y + (b.y - a.y) * t;
            ctx.beginPath();
            ctx.moveTo(ax - Math.cos(ang - 0.58) * 6.5, ay - Math.sin(ang - 0.58) * 6.5);
            ctx.lineTo(ax, ay);
            ctx.lineTo(ax - Math.cos(ang + 0.58) * 6.5, ay - Math.sin(ang + 0.58) * 6.5);
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
            ctx.lineWidth = 3;
            ctx.stroke();
            ctx.strokeStyle = '#000000';
            ctx.lineWidth = 1.6;
            ctx.stroke();
          }
        }
      }
    }
  }, [
    size,
    viewCenter,
    viewZoom,
    mapStyle,
    skyways,
    airspace,
    filteredAirspaces,
    livePilots,
    selectedLivePilotId,
    tracks,
    activeTrackId,
    plannerEnabled,
    view3d,
    isFreeDrawing,
    routePoints,
    routeScore,
    renderTick,
    latLonToScreen,
    loadTile,
  ]);

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const rect = wrapRef.current?.getBoundingClientRect();
    if (!rect) return;
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;

    if (isFreeDrawing) {
      dragStateRef.current = {
        mode: 'draw',
        startX: sx,
        startY: sy,
        startCenter: viewCenter,
        moved: false,
        wptIdx: -1,
        drawPts: [screenToLatLon(sx, sy)],
      };
      setRenderTick((t) => t + 1);
      return;
    }

    dragStateRef.current = {
      mode: 'pan',
      startX: e.clientX,
      startY: e.clientY,
      startCenter: viewCenter,
      moved: false,
      wptIdx: -1,
      drawPts: [],
    };
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const st = dragStateRef.current;
    if (st.mode === 'none') return;
    const rect = wrapRef.current?.getBoundingClientRect();
    if (!rect) return;

    if (st.mode === 'pan') {
      const dx = e.clientX - st.startX;
      const dy = e.clientY - st.startY;
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) st.moved = true;
      const startProj = project(st.startCenter.lat, st.startCenter.lon, viewZoom);
      setViewCenter(unproject(startProj.x - dx, startProj.y - dy, viewZoom));
    } else if (st.mode === 'wpt') {
      st.moved = true;
      const ll = screenToLatLon(e.clientX - rect.left, e.clientY - rect.top);
      const next = [...routePoints];
      if (next[st.wptIdx]) {
        next[st.wptIdx] = ll;
        onChangeRoutePoints(next);
      }
    } else if (st.mode === 'mid') {
      const ll = screenToLatLon(e.clientX - rect.left, e.clientY - rect.top);
      const next = [...routePoints];
      if (!st.moved) {
        st.moved = true;
        next.splice(st.wptIdx + 1, 0, ll);
        st.wptIdx = st.wptIdx + 1;
        st.mode = 'wpt';
        onChangeRoutePoints(next);
      }
    } else if (st.mode === 'draw') {
      st.moved = true;
      const ll = screenToLatLon(e.clientX - rect.left, e.clientY - rect.top);
      const last = st.drawPts[st.drawPts.length - 1];
      if (!last || haversineKm(last, ll) > 0.08) {
        st.drawPts.push(ll);
        setRenderTick((t) => t + 1);
      }
    }
  };

  const handleMouseUp = (e: React.MouseEvent<HTMLDivElement>) => {
    const st = dragStateRef.current;
    const prevMode = st.mode;
    const drawPts = st.drawPts;
    const moved = st.moved;
    const wptIdx = st.wptIdx;
    dragStateRef.current.mode = 'none';

    if (prevMode === 'draw') {
      if (drawPts.length >= 2) {
        onChangeRoutePoints(simplifyRouteDouglasPeucker(drawPts));
      } else {
        onCancelFreeDraw();
      }
      setRenderTick((t) => t + 1);
      return;
    }

    if (prevMode === 'mid' && !moved) {
      const a = routePoints[wptIdx];
      const b = routePoints[wptIdx + 1];
      if (a && b) {
        const next = [...routePoints];
        next.splice(wptIdx + 1, 0, { lat: (a.lat + b.lat) / 2, lon: (a.lon + b.lon) / 2 });
        onChangeRoutePoints(next);
      }
      return;
    }

    if (prevMode === 'pan' && !moved && airspace.show) {
      const rect = wrapRef.current?.getBoundingClientRect();
      if (!rect) return;
      const clickPt = screenToLatLon(e.clientX - rect.left, e.clientY - rect.top);
      const hits = filteredAirspaces.filter((z) => pointInPolygon(clickPt, z.coordinates));
      if (hits.length > 0) {
        setPopup({
          lat: clickPt.lat,
          lon: clickPt.lon,
          title: hits[0].name,
          lines: hits.slice(0, 4).map((h) => `Class ${h.icaoClass} (${h.type}): ${h.floorLabel} – ${h.topLabel}`),
        });
      } else {
        setPopup(null);
      }
    }
  };

  const activeFix = activeTrack ? interpolateFixAtTime(activeTrack, currentTimeSec) : null;
  const nowSec = Math.floor(Date.now() / 1000);

  return (
    <div
      ref={wrapRef}
      className="fxc-map-canvas"
      style={{ position: 'relative', overflow: 'hidden', cursor: isFreeDrawing ? 'crosshair' : 'grab' }}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onContextMenu={(e) => {
        if (performance.now() < suppressContextUntilRef.current) {
          e.preventDefault();
          return;
        }
        if (plannerEnabled && !view3d && !isFreeDrawing) {
          e.preventDefault();
          const rect = wrapRef.current?.getBoundingClientRect();
          if (rect) {
            onChangeRoutePoints([...routePoints, screenToLatLon(e.clientX - rect.left, e.clientY - rect.top)]);
          }
        }
      }}
      aria-label="Map"
      role="region"
    >
      <canvas ref={canvasRef} style={{ width: '100%', height: '100%', display: 'block' }} />

      {view3d && (
        <div
          style={{
            position: 'absolute',
            bottom: 34,
            left: 10,
            background: 'rgba(20,24,31,0.82)',
            color: '#fff',
            fontSize: 12,
            padding: '5px 10px',
            borderRadius: 4,
            pointerEvents: 'none',
          }}
        >
          3D Terrain requires WebGL (showing 2D topographic projection in this browser)
        </div>
      )}

      {/* Live Pilot Markers */}
      {livePilots.map((pilot) => {
        const pt = latLonToScreen(pilot.lat, pilot.lon);
        if (pt.x < -80 || pt.x > size.w + 80 || pt.y < -40 || pt.y > size.h + 40) return null;
        const agl = pilot.gndAlt !== null ? Math.max(0, pilot.alt - pilot.gndAlt) : null;
        const isSelected = pilot.id === selectedLivePilotId;
        return (
          <div
            key={pilot.id}
            className="fxc-pilot-marker"
            style={{ position: 'absolute', left: pt.x, top: pt.y, transform: 'translate(-50%, -7px)', zIndex: isSelected ? 12 : 8 }}
            onClick={(ev) => {
              ev.stopPropagation();
              onSelectLivePilot(pilot.id);
              setPopup({
                lat: pilot.lat,
                lon: pilot.lon,
                title: pilot.name,
                lines: [
                  `Alt: ${formatAltitude(pilot.alt, units.altitude)}${agl !== null ? ` (${formatAltitude(agl, units.altitude)} AGL)` : ''}`,
                  `Speed: ${formatSpeed(pilot.speedKmh, units.speed, 0)} · ${pilot.tracker}`,
                  `Updated -${formatMinutesAgo(nowSec - pilot.timeSec)} ago`,
                  ...(pilot.message ? [`“${pilot.message.text}”`] : []),
                ],
              });
            }}
          >
            <div
              className={`fxc-pilot-dot${pilot.isEmergency ? ' emergency' : ''}`}
              style={{
                backgroundColor: pilot.isEmergency ? '#eb445a' : pilot.color,
                width: isSelected ? 18 : 14,
                height: isSelected ? 18 : 14,
              }}
            />
            {(liveDisplayLabels || isSelected) && (
              <div className="fxc-pilot-label">
                {pilot.name}
                {agl !== null && <span className="agl">{formatAltitude(agl, units.altitude)} AGL</span>}
              </div>
            )}
          </div>
        );
      })}

      {/* Active Loaded Track Glider Marker */}
      {activeTrack && activeFix && (() => {
        const pt = latLonToScreen(activeFix.lat, activeFix.lon);
        const agl = activeFix.gndAlt !== null ? Math.max(0, activeFix.alt - activeFix.gndAlt) : null;
        return (
          <div
            className="fxc-pilot-marker"
            style={{ position: 'absolute', left: pt.x, top: pt.y, transform: 'translate(-50%, -9px)', zIndex: 15, pointerEvents: 'none' }}
          >
            <div className="fxc-pilot-dot" style={{ width: 18, height: 18, backgroundColor: activeTrack.color, borderWidth: 3 }} />
            {trackDisplayLabels && (
              <div className="fxc-pilot-label">
                {activeTrack.name}
                {agl !== null && <span className="agl">{formatAltitude(agl, units.altitude)} AGL</span>}
              </div>
            )}
          </div>
        );
      })()}

      {/* XC Planning Vertex & Draggable Midpoint Handles */}
      {plannerEnabled && !view3d && !isFreeDrawing && routePoints.map((pt, idx) => {
        const pos = latLonToScreen(pt.lat, pt.lon);
        const nextPt = idx < routePoints.length - 1 ? routePoints[idx + 1] : null;
        const midPos = nextPt ? latLonToScreen((pt.lat + nextPt.lat) / 2, (pt.lon + nextPt.lon) / 2) : null;
        const removeVertex = (ev: React.MouseEvent) => {
          ev.preventDefault();
          ev.stopPropagation();
          suppressContextUntilRef.current = performance.now() + 250;
          if (routePoints.length > 2) onChangeRoutePoints(routePoints.filter((_, i) => i !== idx));
        };
        return (
          <React.Fragment key={idx}>
            <div
              className="fxc-wpt-handle"
              style={{ position: 'absolute', left: pos.x, top: pos.y, transform: 'translate(-50%, -50%)', zIndex: 16 }}
              title={`Waypoint ${idx + 1} (drag to move, double-click or right-click to remove)`}
              onMouseDown={(ev) => {
                if (ev.button !== 0) return;
                ev.stopPropagation();
                dragStateRef.current = {
                  mode: 'wpt',
                  startX: ev.clientX,
                  startY: ev.clientY,
                  startCenter: viewCenter,
                  moved: false,
                  wptIdx: idx,
                  drawPts: [],
                };
              }}
              onDoubleClick={removeVertex}
              onContextMenu={removeVertex}
            />
            {midPos && nextPt && (
              <div
                className="fxc-wpt-mid"
                style={{ position: 'absolute', left: midPos.x, top: midPos.y, transform: 'translate(-50%, -50%)', zIndex: 14 }}
                title="Drag or click to insert waypoint"
                onMouseDown={(ev) => {
                  if (ev.button !== 0) return;
                  ev.stopPropagation();
                  dragStateRef.current = {
                    mode: 'mid',
                    startX: ev.clientX,
                    startY: ev.clientY,
                    startCenter: viewCenter,
                    moved: false,
                    wptIdx: idx,
                    drawPts: [],
                  };
                }}
              />
            )}
          </React.Fragment>
        );
      })}

      {/* Info Popup */}
      {popup && (() => {
        const pos = latLonToScreen(popup.lat, popup.lon);
        return (
          <div
            style={{
              position: 'absolute',
              left: Math.max(12, Math.min(size.w - 260, pos.x - 110)),
              top: Math.max(12, pos.y - 115),
              width: 240,
              background: '#fff',
              borderRadius: 4,
              padding: '9px 11px',
              boxShadow: '0 3px 14px rgba(0,0,0,0.28)',
              zIndex: 24,
              fontSize: 12.5,
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
              <strong style={{ color: '#111' }}>{popup.title}</strong>
              <button
                type="button"
                style={{ border: 'none', background: 'transparent', cursor: 'pointer', fontSize: 14 }}
                onClick={() => setPopup(null)}
              >
                ×
              </button>
            </div>
            {popup.lines.map((line, i) => (
              <div key={i} style={{ color: '#444', lineHeight: 1.4 }}>
                {line}
              </div>
            ))}
          </div>
        );
      })()}
    </div>
  );
};
