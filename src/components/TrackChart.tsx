import React, { useEffect, useMemo, useRef } from 'react';
import type { AirspaceConfig, AirspaceZone, ChartYAxis, FlightTrack, LivePilot, Units } from '../types/flyxc';
import { AIRSPACE_CATEGORY_COLORS, matchesAirspaceFilter } from '../data/airspaces';
import { pointInPolygon } from '../lib/geo';
import { interpolateFixAtTime } from '../lib/trackParser';
import { formatAltitude, formatSpeed, formatVario } from '../lib/units';

interface TrackChartProps {
  tracks: FlightTrack[];
  activeTrackId: string | null;
  selectedLivePilot: LivePilot | null;
  currentTimeSec: number;
  yAxis: ChartYAxis;
  onChangeYAxis: (axis: ChartYAxis) => void;
  onChangeTimeSec: (sec: number) => void;
  playing: boolean;
  onTogglePlay: () => void;
  playSpeed: number;
  onChangePlaySpeed: (speed: number) => void;
  units: Units;
  airspace: AirspaceConfig;
  airspaceZones: AirspaceZone[];
  onCloseLiveChart?: () => void;
}

export const TrackChart: React.FC<TrackChartProps> = ({
  tracks,
  activeTrackId,
  selectedLivePilot,
  currentTimeSec,
  yAxis,
  onChangeYAxis,
  onChangeTimeSec,
  playing,
  onTogglePlay,
  playSpeed,
  onChangePlaySpeed,
  units,
  airspace,
  airspaceZones,
  onCloseLiveChart,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);

  const activeTrack = useMemo(
    () => tracks.find((t) => t.id === activeTrackId) ?? tracks[0] ?? null,
    [tracks, activeTrackId],
  );

  // Build chart series from selected live pilot fixes when no uploaded track is active
  const displayTracks: FlightTrack[] = useMemo(() => {
    if (tracks.length > 0) return tracks;
    if (!selectedLivePilot || selectedLivePilot.fixes.length < 2) return [];
    const fixes = selectedLivePilot.fixes.map((f, i, arr) => {
      const prev = arr[Math.max(0, i - 1)];
      const dt = Math.max(1, f.timeSec - prev.timeSec);
      return {
        timeSec: f.timeSec,
        lat: f.lat,
        lon: f.lon,
        alt: f.alt,
        gndAlt: f.gndAlt,
        vz: i === 0 ? 0 : (f.alt - prev.alt) / dt,
        vx: f.speedKmh,
      };
    });
    const alts = fixes.map((f) => f.alt);
    return [
      {
        id: selectedLivePilot.id,
        name: selectedLivePilot.name,
        pilot: selectedLivePilot.name,
        dateStr: new Date(selectedLivePilot.timeSec * 1000).toISOString().slice(0, 10),
        sourceFormat: 'igc',
        color: selectedLivePilot.color,
        fixes,
        minTimeSec: fixes[0].timeSec,
        maxTimeSec: fixes[fixes.length - 1].timeSec,
        minAlt: Math.min(...alts),
        maxAlt: Math.max(...alts),
        minVario: -3,
        maxVario: 3,
        maxSpeed: Math.max(...fixes.map((f) => f.vx)),
        totalDistanceKm: 0,
      },
    ];
  }, [tracks, selectedLivePilot]);

  const primaryTrack = activeTrack ?? displayTracks[0] ?? null;

  const timeBounds = useMemo(() => {
    if (displayTracks.length === 0) return { minT: 0, maxT: 1 };
    const minT = Math.min(...displayTracks.map((t) => t.minTimeSec));
    const maxT = Math.max(...displayTracks.map((t) => t.maxTimeSec));
    return { minT, maxT: Math.max(minT + 1, maxT) };
  }, [displayTracks]);

  const yBounds = useMemo(() => {
    if (displayTracks.length === 0) return { minY: 0, maxY: 1000 };
    if (yAxis === 'vario') {
      const maxAbs = Math.max(
        3,
        ...displayTracks.map((t) => Math.max(Math.abs(t.minVario), Math.abs(t.maxVario))),
      );
      const bound = Math.min(10, Math.ceil(maxAbs));
      return { minY: -bound, maxY: bound };
    }
    if (yAxis === 'speed') {
      const maxS = Math.max(40, ...displayTracks.map((t) => t.maxSpeed));
      return { minY: 0, maxY: Math.ceil(maxS / 10) * 10 + 10 };
    }
    const maxAlt = Math.max(1000, ...displayTracks.map((t) => t.maxAlt));
    const gndVals = displayTracks.flatMap((t) =>
      t.fixes.map((f) => f.gndAlt).filter((g): g is number => g !== null),
    );
    const minGnd = gndVals.length > 0 ? Math.min(0, ...gndVals) : 0;
    return {
      minY: Math.max(0, Math.floor(minGnd / 200) * 200),
      maxY: Math.ceil((maxAlt + 150) / 250) * 250,
    };
  }, [displayTracks, yAxis]);

  // Draw chart canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap || !primaryTrack) return;

    const draw = () => {
      const rect = wrap.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      const w = Math.max(200, Math.floor(rect.width));
      const h = Math.max(100, Math.floor(rect.height));
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;

      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const padL = 54;
      const padR = 14;
      const padT = 10;
      const padB = 22;
      const plotW = w - padL - padR;
      const plotH = h - padT - padB;

      const xOf = (t: number) =>
        padL + ((t - timeBounds.minT) / (timeBounds.maxT - timeBounds.minT)) * plotW;
      const yOf = (val: number) =>
        padT + plotH - ((val - yBounds.minY) / Math.max(1e-6, yBounds.maxY - yBounds.minY)) * plotH;

      // Background
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);

      // Grid lines + Y axis ticks
      ctx.strokeStyle = '#eceef2';
      ctx.lineWidth = 1;
      ctx.fillStyle = '#555';
      ctx.font = "11px 'Roboto', 'Helvetica Neue', sans-serif";
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';

      const ySteps = 4;
      for (let i = 0; i <= ySteps; i++) {
        const val = yBounds.minY + ((yBounds.maxY - yBounds.minY) * i) / ySteps;
        const y = yOf(val);
        ctx.beginPath();
        ctx.moveTo(padL, y);
        ctx.lineTo(w - padR, y);
        ctx.stroke();

        const label =
          yAxis === 'altitude'
            ? formatAltitude(val, units.altitude)
            : yAxis === 'vario'
              ? formatVario(val, units.vario)
              : formatSpeed(val, units.speed, 0);
        ctx.fillText(label, padL - 6, y);
      }

      // X axis time ticks
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      const xTicks = Math.max(3, Math.min(8, Math.floor(plotW / 110)));
      for (let i = 0; i <= xTicks; i++) {
        const t = timeBounds.minT + ((timeBounds.maxT - timeBounds.minT) * i) / xTicks;
        const x = xOf(t);
        ctx.beginPath();
        ctx.moveTo(x, padT);
        ctx.lineTo(x, padT + plotH);
        ctx.stroke();
        const dt = new Date(t * 1000);
        const timeLbl = `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
        ctx.fillText(timeLbl, x, padT + plotH + 5);
      }

      // Airspace altitude warning bands along primary track (altitude mode)
      if (yAxis === 'altitude' && airspace.show && airspaceZones.length > 0 && primaryTrack.fixes.length > 2) {
        const activeZones = airspaceZones.filter((z) =>
          matchesAirspaceFilter(z, airspace.filter, airspace.maxAltitudeM),
        );
        if (activeZones.length > 0) {
          const sampleStep = Math.max(1, Math.floor(primaryTrack.fixes.length / 80));
          for (let i = 0; i < primaryTrack.fixes.length; i += sampleStep) {
            const fix = primaryTrack.fixes[i];
            const nextFix = primaryTrack.fixes[Math.min(primaryTrack.fixes.length - 1, i + sampleStep)];
            const x1 = xOf(fix.timeSec);
            const x2 = Math.max(x1 + 2, xOf(nextFix.timeSec));
            for (const z of activeZones) {
              if (pointInPolygon({ lat: fix.lat, lon: fix.lon }, z.coordinates)) {
                const topY = Math.max(padT, yOf(Math.min(yBounds.maxY, z.topM)));
                const botY = Math.min(padT + plotH, yOf(Math.max(yBounds.minY, z.floorM)));
                if (botY > topY) {
                  ctx.fillStyle = `${AIRSPACE_CATEGORY_COLORS[z.category]}40`;
                  ctx.fillRect(x1, topY, x2 - x1, botY - topY);
                }
              }
            }
          }
        }
      }

      // Ground terrain elevation fill under primary track when real DEM elevations are available
      const gndFixes = primaryTrack.fixes.filter((f) => f.gndAlt !== null);
      if (yAxis === 'altitude' && gndFixes.length >= 2) {
        ctx.beginPath();
        ctx.moveTo(xOf(gndFixes[0].timeSec), padT + plotH);
        for (const f of gndFixes) {
          ctx.lineTo(xOf(f.timeSec), Math.min(padT + plotH, yOf(f.gndAlt!)));
        }
        ctx.lineTo(xOf(gndFixes[gndFixes.length - 1].timeSec), padT + plotH);
        ctx.closePath();
        ctx.fillStyle = 'rgba(139, 115, 85, 0.24)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(110, 88, 62, 0.55)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      // Zero line for vario
      if (yAxis === 'vario') {
        const y0 = yOf(0);
        ctx.strokeStyle = '#9aa0a6';
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(padL, y0);
        ctx.lineTo(w - padR, y0);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Track curves
      for (const trk of displayTracks) {
        const isPrimary = trk.id === primaryTrack.id;
        ctx.beginPath();
        trk.fixes.forEach((f, idx) => {
          const x = xOf(f.timeSec);
          const rawVal = yAxis === 'altitude' ? f.alt : yAxis === 'vario' ? f.vz : f.vx;
          const y = Math.max(padT, Math.min(padT + plotH, yOf(rawVal)));
          if (idx === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.strokeStyle = trk.color;
        ctx.lineWidth = isPrimary ? 2.2 : 1.3;
        ctx.globalAlpha = isPrimary ? 1 : 0.45;
        ctx.stroke();
        ctx.globalAlpha = 1;
      }

      // Vertical time cursor line + highlight dot
      const clampedT = Math.max(timeBounds.minT, Math.min(timeBounds.maxT, currentTimeSec));
      const cx = xOf(clampedT);
      ctx.strokeStyle = '#222222';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(cx, padT);
      ctx.lineTo(cx, padT + plotH);
      ctx.stroke();

      const curFix = interpolateFixAtTime(primaryTrack, clampedT);
      const curVal = yAxis === 'altitude' ? curFix.alt : yAxis === 'vario' ? curFix.vz : curFix.vx;
      const cy = Math.max(padT, Math.min(padT + plotH, yOf(curVal)));
      ctx.fillStyle = primaryTrack.color;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Axis border
      ctx.strokeStyle = '#c8ccd0';
      ctx.lineWidth = 1;
      ctx.strokeRect(padL, padT, plotW, plotH);
    };

    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(wrap);
    return () => ro.disconnect();
  }, [displayTracks, primaryTrack, timeBounds, yBounds, currentTimeSec, yAxis, units, airspace, airspaceZones]);

  const scrubAtClientX = (clientX: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const padL = 54;
    const padR = 14;
    const plotW = Math.max(1, rect.width - padL - padR);
    const frac = Math.max(0, Math.min(1, (clientX - rect.left - padL) / plotW));
    onChangeTimeSec(timeBounds.minT + frac * (timeBounds.maxT - timeBounds.minT));
  };

  if (!primaryTrack) return null;

  const isLiveOnly = tracks.length === 0 && Boolean(selectedLivePilot);

  return (
    <div className="fxc-chart-dock" data-testid="track-chart">
      <div className="fxc-chart-toolbar">
        <div className="fxc-chart-controls">
          {!isLiveOnly && (
            <>
              <button
                type="button"
                className="fxc-chart-btn"
                onClick={onTogglePlay}
                title={playing ? 'Pause playback' : 'Play flight'}
              >
                <i className={`las ${playing ? 'la-pause' : 'la-play'}`} />
                <span>{playing ? 'Pause' : 'Play'}</span>
              </button>
              <select
                aria-label="Playback speed"
                className="fxc-chart-btn"
                value={playSpeed}
                onChange={(e) => onChangePlaySpeed(Number(e.target.value))}
              >
                <option value={1}>1x</option>
                <option value={5}>5x</option>
                <option value={15}>15x</option>
                <option value={30}>30x</option>
                <option value={60}>60x</option>
              </select>
            </>
          )}
          <span style={{ color: '#444', fontWeight: 600, marginLeft: 4 }}>
            {primaryTrack.name}
            {primaryTrack.glider ? ` (${primaryTrack.glider})` : ''}
          </span>
        </div>

        <div className="fxc-chart-controls">
          <button
            type="button"
            className={`fxc-chart-btn${yAxis === 'altitude' ? ' active' : ''}`}
            onClick={() => onChangeYAxis('altitude')}
          >
            Altitude
          </button>
          {!isLiveOnly && (
            <>
              <button
                type="button"
                className={`fxc-chart-btn${yAxis === 'vario' ? ' active' : ''}`}
                onClick={() => onChangeYAxis('vario')}
              >
                Vario
              </button>
              <button
                type="button"
                className={`fxc-chart-btn${yAxis === 'speed' ? ' active' : ''}`}
                onClick={() => onChangeYAxis('speed')}
              >
                Speed
              </button>
            </>
          )}
          {isLiveOnly && onCloseLiveChart && (
            <button type="button" className="fxc-chart-btn" onClick={onCloseLiveChart} title="Close live chart">
              <i className="las la-times" />
            </button>
          )}
        </div>
      </div>

      <div ref={wrapRef} className="fxc-chart-canvas-wrap">
        <canvas
          ref={canvasRef}
          className="fxc-chart-canvas"
          onMouseDown={(e) => {
            draggingRef.current = true;
            scrubAtClientX(e.clientX);
          }}
          onMouseMove={(e) => {
            if (draggingRef.current || e.buttons === 1) {
              scrubAtClientX(e.clientX);
            }
          }}
          onMouseUp={() => {
            draggingRef.current = false;
          }}
          onMouseLeave={() => {
            draggingRef.current = false;
          }}
        />
      </div>
    </div>
  );
};
