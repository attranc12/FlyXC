import React, { useMemo, useState } from 'react';
import type { LatLon, LivePilot, Units } from '../../types/flyxc';
import { haversineKm } from '../../lib/geo';
import { formatAltitude, formatDistance, formatMinutesAgo, formatSpeed } from '../../lib/units';

interface LiveModalProps {
  pilots: LivePilot[];
  currentLiveId: string | null;
  mapCenter: LatLon;
  units: Units;
  onFlyToPilot: (pilot: LivePilot) => void;
  onClose: () => void;
}

export const LiveModal: React.FC<LiveModalProps> = ({
  pilots,
  currentLiveId,
  mapCenter,
  units,
  onFlyToPilot,
  onClose,
}) => {
  const [query, setQuery] = useState('');
  const [orderBy, setOrderBy] = useState<'time' | 'distance'>('distance');
  const nowSec = Math.floor(Date.now() / 1000);

  const sorted = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = pilots
      .filter((p) => !q || p.isEmergency || p.name.toLowerCase().includes(q) || p.tracker.toLowerCase().includes(q))
      .map((p) => ({
        pilot: p,
        distKm: haversineKm(mapCenter, { lat: p.lat, lon: p.lon }),
      }));

    list.sort((a, b) => {
      if (a.pilot.isEmergency !== b.pilot.isEmergency) return a.pilot.isEmergency ? -1 : 1;
      if (orderBy === 'time') return b.pilot.timeSec - a.pilot.timeSec;
      return a.distKm - b.distKm;
    });
    return list;
  }, [pilots, query, orderBy, mapCenter]);

  const recentThresholdSec = nowSec - 3 * 3600;
  const recent = orderBy === 'distance' ? sorted.filter((x) => x.pilot.timeSec >= recentThresholdSec) : sorted;
  const older = orderBy === 'distance' ? sorted.filter((x) => x.pilot.timeSec < recentThresholdSec) : [];

  const renderRow = (entry: { pilot: LivePilot; distKm: number }) => {
    const { pilot, distKm } = entry;
    const isSelected = pilot.id === currentLiveId;
    const agl = pilot.gndAlt !== null ? Math.max(0, pilot.alt - pilot.gndAlt) : null;
    const age = `-${formatMinutesAgo(nowSec - pilot.timeSec)}`;
    const dist = formatDistance(distKm, units.distance, distKm < 10 ? 1 : 0);

    return (
      <div
        key={pilot.id}
        className="fxc-item clickable lines-full"
        style={{
          background: pilot.isEmergency ? '#fff4cc' : isSelected ? '#e8f0fe' : undefined,
          alignItems: 'flex-start',
          paddingTop: 10,
          paddingBottom: 10,
        }}
        onClick={() => {
          onFlyToPilot(pilot);
          onClose();
        }}
      >
        <i
          className="las la-user-astronaut la-2x"
          style={{ color: pilot.isEmergency ? '#c62828' : pilot.color, marginTop: 2 }}
        />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 600, fontSize: 15, display: 'flex', alignItems: 'center', gap: 6 }}>
            <span>{pilot.name}</span>
            <span style={{ fontSize: 11, fontWeight: 500, color: '#666', background: '#eef0f4', padding: '1px 5px', borderRadius: 3 }}>
              {pilot.tracker}
            </span>
            {pilot.isEmergency && (
              <span style={{ fontSize: 11, fontWeight: 700, color: '#fff', background: '#c62828', padding: '1px 6px', borderRadius: 3 }}>
                SOS
              </span>
            )}
          </div>
          <div style={{ fontSize: 12.5, color: '#555', marginTop: 3, display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <span>
              <i className={orderBy === 'time' ? 'la la-ruler' : 'la la-clock'} /> {orderBy === 'time' ? dist : age}
            </span>
            <span>
              <i className="la la-arrows-alt-v" /> {formatAltitude(pilot.alt, units.altitude)}
              {agl !== null ? ` (${formatAltitude(agl, units.altitude)} AGL)` : ''}
            </span>
            <span>
              <i className="la la-tachometer-alt" /> {formatSpeed(pilot.speedKmh, units.speed, 0)}
            </span>
          </div>
          {pilot.message && (
            <div style={{ fontSize: 12.5, color: '#333', marginTop: 4 }}>
              <i className="las la-sms" /> “{pilot.message.text}” ({formatMinutesAgo(nowSec - pilot.message.timeSec)} ago)
            </div>
          )}
        </div>
        <span style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--fxc-primary)', whiteSpace: 'nowrap' }}>
          {orderBy === 'time' ? age : dist}
        </span>
      </div>
    );
  };

  return (
    <div className="fxc-modal-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label="Live tracks">
      <div className="fxc-modal" onClick={(e) => e.stopPropagation()}>
        <div className="fxc-modal-header">
          <h2 className="fxc-modal-title">Live tracks ({pilots.length})</h2>
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              className={`fxc-chart-btn${orderBy === 'distance' ? ' active' : ''}`}
              onClick={() => setOrderBy('distance')}
            >
              Nearest
            </button>
            <button
              type="button"
              className={`fxc-chart-btn${orderBy === 'time' ? ' active' : ''}`}
              onClick={() => setOrderBy('time')}
            >
              Most recent
            </button>
          </div>
        </div>

        <div style={{ padding: '8px 14px', borderBottom: '1px solid #e0e0e0', background: '#fafafa' }}>
          <div className="fxc-search-box" style={{ height: 34, boxShadow: 'none' }}>
            <i className="las la-search" />
            <input
              type="search"
              placeholder="Filter pilots or tracker network…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
        </div>

        <div className="fxc-modal-body">
          {recent.length > 0 && orderBy === 'distance' && (
            <div style={{ padding: '6px 16px', background: '#f4f5f8', fontSize: 12, fontWeight: 600, color: '#555' }}>
              Recent (last 3h)
            </div>
          )}
          {recent.map(renderRow)}
          {older.length > 0 && (
            <>
              <div style={{ padding: '6px 16px', background: '#f4f5f8', fontSize: 12, fontWeight: 600, color: '#555' }}>
                Older than 3h
              </div>
              {older.map(renderRow)}
            </>
          )}
          {sorted.length === 0 && (
            <div style={{ padding: 24, textAlign: 'center', color: '#666' }}>No pilots match your filter.</div>
          )}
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
