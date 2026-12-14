import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import type { LatLon, Units } from '../../types/flyxc';
import { fetchElevations } from '../../lib/elevation';
import { haversineKm } from '../../lib/geo';
import { formatAltitude, formatDistance } from '../../lib/units';

interface ShareModalProps {
  shareUrl: string;
  points: LatLon[];
  units: Units;
  onClose: () => void;
}

export const ShareModal: React.FC<ShareModalProps> = ({ shareUrl, points, units, onClose }) => {
  const qrCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [copied, setCopied] = useState(false);
  const [elevations, setElevations] = useState<Array<number | null>>([]);

  useEffect(() => {
    if (qrCanvasRef.current) {
      QRCode.toCanvas(qrCanvasRef.current, shareUrl, { width: 176, margin: 1 }).catch(() => {});
    }
  }, [shareUrl]);

  useEffect(() => {
    let cancelled = false;
    fetchElevations(points).then((res) => {
      if (!cancelled) setElevations(res);
    });
    return () => {
      cancelled = true;
    };
  }, [points]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  return (
    <div className="fxc-modal-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label="Share route">
      <div className="fxc-modal" onClick={(e) => e.stopPropagation()}>
        <div className="fxc-modal-header">
          <h2 className="fxc-modal-title">Share route</h2>
        </div>

        <div className="fxc-modal-body padded">
          <div style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
            <input
              type="text"
              readOnly
              value={shareUrl}
              style={{
                flex: 1,
                padding: '8px 10px',
                border: '1px solid #ccc',
                borderRadius: 4,
                fontSize: 12.5,
                background: '#f8f9fa',
              }}
              onFocus={(e) => e.currentTarget.select()}
            />
            <button type="button" className="fxc-btn solid" style={{ textTransform: 'none' }} onClick={handleCopy}>
              {copied ? 'Copied!' : 'Copy'}
            </button>
          </div>

          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 14 }}>
            <canvas ref={qrCanvasRef} aria-label="Route QR code" />
          </div>

          <div style={{ fontSize: 12, fontWeight: 600, color: '#666', textTransform: 'uppercase', marginBottom: 6 }}>
            Turnpoints ({points.length})
          </div>
          <div style={{ border: '1px solid #e5e5e5', borderRadius: 4, overflow: 'hidden', fontSize: 12.5 }}>
            {points.map((pt, idx) => {
              const legKm = idx > 0 ? haversineKm(points[idx - 1], pt) : 0;
              const elev = elevations[idx] ?? null;
              return (
                <div
                  key={idx}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    padding: '6px 10px',
                    borderBottom: idx < points.length - 1 ? '1px solid #eee' : 'none',
                    background: idx % 2 === 0 ? '#fff' : '#fafafa',
                  }}
                >
                  <span>
                    <strong>TP{idx + 1}</strong> ({pt.lat.toFixed(4)}, {pt.lon.toFixed(4)})
                  </span>
                  <span style={{ color: '#555' }}>
                    {elev !== null ? formatAltitude(elev, units.altitude) : '—'}
                    {idx > 0 ? ` · +${formatDistance(legKm, units.distance)}` : ''}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="fxc-modal-footer">
          <button type="button" className="fxc-btn" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
