import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { LatLon, SoundingData, Units } from '../../types/flyxc';
import { fetchSounding } from '../../lib/sounding';
import { formatAltitude, formatSpeed } from '../../lib/units';

interface SoundingModalProps {
  center: LatLon;
  units: Units;
  onClose: () => void;
}

export const SoundingModal: React.FC<SoundingModalProps> = ({ center, units, onClose }) => {
  const [data, setData] = useState<SoundingData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const load = useCallback(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetchSounding(center.lat, center.lon)
      .then((res) => {
        if (!cancelled) {
          setData(res);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setData(null);
          setError(err instanceof Error ? err.message : 'Unable to fetch live sounding from Open-Meteo.');
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [center.lat, center.lon]);

  useEffect(() => load(), [load]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !data) return;

    const dpr = window.devicePixelRatio || 1;
    const w = 640;
    const h = 340;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const padL = 56;
    const padR = 96;
    const padT = 18;
    const padB = 34;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;

    const minAlt = 0;
    const maxAlt = 6000;
    const minT = -30;
    const maxT = 40;

    const yOf = (altM: number) =>
      padT + plotH - ((Math.max(minAlt, Math.min(maxAlt, altM)) - minAlt) / (maxAlt - minAlt)) * plotH;
    const xOf = (tempC: number, altM: number) => {
      const skew = ((altM - minAlt) / (maxAlt - minAlt)) * 22;
      return padL + ((tempC + skew - minT) / (maxT - minT)) * plotW;
    };

    ctx.fillStyle = '#fbfcfe';
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.beginPath();
    ctx.rect(padL, padT, plotW, plotH);
    ctx.clip();

    ctx.lineWidth = 1;
    for (let t = -40; t <= 40; t += 10) {
      ctx.strokeStyle = t === 0 ? '#7aa7e8' : '#e6ebf2';
      ctx.beginPath();
      ctx.moveTo(xOf(t, minAlt), yOf(minAlt));
      ctx.lineTo(xOf(t, maxAlt), yOf(maxAlt));
      ctx.stroke();
    }

    ctx.strokeStyle = '#f3dcc4';
    ctx.setLineDash([4, 3]);
    for (let surfT = 0; surfT <= 45; surfT += 5) {
      ctx.beginPath();
      ctx.moveTo(xOf(surfT, 0), yOf(0));
      ctx.lineTo(xOf(surfT - 9.8 * 6, 6000), yOf(6000));
      ctx.stroke();
    }
    ctx.setLineDash([]);

    const cbY = yOf(data.cloudbaseM);
    ctx.strokeStyle = '#0288d1';
    ctx.setLineDash([6, 4]);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(padL, cbY);
    ctx.lineTo(padL + plotW, cbY);
    ctx.stroke();
    ctx.setLineDash([]);

    const ttY = yOf(data.thermalTopM);
    ctx.strokeStyle = '#ef6c00';
    ctx.setLineDash([3, 3]);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(padL, ttY);
    ctx.lineTo(padL + plotW, ttY);
    ctx.stroke();
    ctx.setLineDash([]);

    const visibleLevels = data.levels.filter((l) => l.altitudeM <= maxAlt + 600);

    ctx.strokeStyle = '#1976d2';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    visibleLevels.forEach((l, i) => {
      const x = xOf(l.dewpointC, l.altitudeM);
      const y = yOf(l.altitudeM);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();

    ctx.strokeStyle = '#d32f2f';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    visibleLevels.forEach((l, i) => {
      const x = xOf(l.tempC, l.altitudeM);
      const y = yOf(l.altitudeM);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();

    ctx.restore();

    ctx.fillStyle = '#444';
    ctx.font = "11px 'Roboto', 'Helvetica Neue', sans-serif";
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (let alt = 0; alt <= maxAlt; alt += 1000) {
      const y = yOf(alt);
      ctx.strokeStyle = '#e2e6ec';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(padL + plotW, y);
      ctx.stroke();
      ctx.fillText(formatAltitude(alt, units.altitude), padL - 6, y);
    }

    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (let t = -20; t <= 40; t += 10) {
      const x = xOf(t, 0);
      if (x >= padL && x <= padL + plotW) {
        ctx.fillText(`${t}°C`, x, padT + plotH + 8);
      }
    }

    const windX = padL + plotW + 46;
    ctx.fillStyle = '#555';
    ctx.textAlign = 'center';
    ctx.fillText('Wind', windX, 4);
    for (const lvl of visibleLevels) {
      if (lvl.altitudeM > maxAlt) continue;
      const y = yOf(lvl.altitudeM);
      const rad = ((lvl.windDirDeg - 90) * Math.PI) / 180;
      const len = 12;
      ctx.strokeStyle = '#263238';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(windX - Math.cos(rad) * len * 0.5, y - Math.sin(rad) * len * 0.5);
      ctx.lineTo(windX + Math.cos(rad) * len * 0.7, y + Math.sin(rad) * len * 0.7);
      ctx.stroke();
      ctx.fillStyle = '#333';
      ctx.font = "10px 'Roboto', 'Helvetica Neue', sans-serif";
      ctx.textAlign = 'left';
      ctx.fillText(formatSpeed(lvl.windSpeedKmh, units.speed, 0), windX + 12, y);
    }

    ctx.strokeStyle = '#b9c0c9';
    ctx.lineWidth = 1;
    ctx.strokeRect(padL, padT, plotW, plotH);
  }, [data, units]);

  return (
    <div className="fxc-modal-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label="Atmospheric sounding">
      <div className="fxc-modal wide" onClick={(e) => e.stopPropagation()}>
        <div className="fxc-modal-header">
          <h2 className="fxc-modal-title">Atmospheric Sounding ({center.lat.toFixed(3)}°, {center.lon.toFixed(3)}°)</h2>
        </div>

        <div className="fxc-modal-body padded">
          {loading ? (
            <div style={{ padding: 48, textAlign: 'center', color: '#555' }}>
              <i className="las la-circle-notch la-2x fxc-spin" />
              <div style={{ marginTop: 8 }}>Loading pressure-level sounding from Open-Meteo…</div>
            </div>
          ) : error ? (
            <div style={{ padding: 32, textAlign: 'center', color: '#555' }}>
              <div style={{ color: '#c62828', fontWeight: 600, marginBottom: 8 }}>
                Could not load live atmospheric sounding
              </div>
              <div style={{ fontSize: 13, marginBottom: 16 }}>{error}</div>
              <button type="button" className="fxc-btn outline" onClick={load}>
                Retry
              </button>
            </div>
          ) : data ? (
            <>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginBottom: 12 }}>
                <div style={{ flex: '1 1 120px', background: '#f5f7fb', padding: '8px 12px', borderRadius: 4 }}>
                  <div style={{ fontSize: 11, color: '#666' }}>Surface T / Td</div>
                  <div style={{ fontSize: 16, fontWeight: 700 }}>
                    {data.surfaceTempC}°C / {data.surfaceDewpointC}°C
                  </div>
                </div>
                <div style={{ flex: '1 1 120px', background: '#eef8ff', padding: '8px 12px', borderRadius: 4 }}>
                  <div style={{ fontSize: 11, color: '#0277bd' }}>Est. Cloudbase (LCL)</div>
                  <div style={{ fontSize: 16, fontWeight: 700, color: '#01579b' }}>
                    {formatAltitude(data.cloudbaseM, units.altitude)}
                  </div>
                </div>
                <div style={{ flex: '1 1 120px', background: '#fff4ea', padding: '8px 12px', borderRadius: 4 }}>
                  <div style={{ fontSize: 11, color: '#d84315' }}>Thermal Top</div>
                  <div style={{ fontSize: 16, fontWeight: 700, color: '#bf360c' }}>
                    {formatAltitude(data.thermalTopM, units.altitude)}
                  </div>
                </div>
              </div>

              <div style={{ width: '100%', overflowX: 'auto' }}>
                <canvas
                  ref={canvasRef}
                  style={{ width: '100%', maxWidth: 640, height: 'auto', display: 'block', margin: '0 auto' }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 10, fontSize: 12, color: '#666', flexWrap: 'wrap', gap: 8 }}>
                <div style={{ display: 'flex', gap: 14 }}>
                  <span><span style={{ color: '#d32f2f', fontWeight: 700 }}>━</span> Temp</span>
                  <span><span style={{ color: '#1976d2', fontWeight: 700 }}>━</span> Dewpoint</span>
                  <span><span style={{ color: '#0288d1', fontWeight: 700 }}>┄</span> Cloudbase</span>
                  <span><span style={{ color: '#ef6c00', fontWeight: 700 }}>┄</span> Thermal top</span>
                </div>
                <span>Source: Open-Meteo live forecast</span>
              </div>
            </>
          ) : null}
        </div>

        <div className="fxc-modal-footer">
          <a
            href={`https://www.windy.com/plugin/sdg/${center.lat.toFixed(4)}/${center.lon.toFixed(4)}`}
            target="_blank"
            rel="noreferrer"
            className="fxc-btn"
            style={{ textDecoration: 'none' }}
          >
            Open in Windy
          </a>
          <button type="button" className="fxc-btn solid" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
