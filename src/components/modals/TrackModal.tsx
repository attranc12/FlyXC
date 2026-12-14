import React from 'react';
import type { FlightTrack, Units } from '../../types/flyxc';
import { formatAltitude, formatDistance } from '../../lib/units';

interface TrackModalProps {
  tracks: FlightTrack[];
  activeTrackId: string | null;
  units: Units;
  onSelectTrack: (id: string) => void;
  onRemoveTrack: (id: string) => void;
  onClose: () => void;
}

export const TrackModal: React.FC<TrackModalProps> = ({
  tracks,
  activeTrackId,
  units,
  onSelectTrack,
  onRemoveTrack,
  onClose,
}) => {
  return (
    <div className="fxc-modal-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label="Select or close tracks">
      <div className="fxc-modal" onClick={(e) => e.stopPropagation()}>
        <div className="fxc-modal-header">
          <h2 className="fxc-modal-title">Select / Close</h2>
        </div>

        <div className="fxc-modal-body">
          <div className="fxc-list">
            {tracks.map((t) => {
              const isActive = t.id === activeTrackId;
              return (
                <div
                  key={t.id}
                  className="fxc-item clickable lines-full"
                  style={{ background: isActive ? '#e8f0fe' : undefined }}
                  onClick={() => {
                    onSelectTrack(t.id);
                    onClose();
                  }}
                >
                  <i className="las la-user-astronaut la-2x" style={{ color: t.color }} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: isActive ? 600 : 500 }}>{t.name}</div>
                    <div style={{ fontSize: 12, color: '#666' }}>
                      {t.dateStr} · {formatDistance(t.totalDistanceKm, units.distance)} · Max{' '}
                      {formatAltitude(t.maxAlt, units.altitude)}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="fxc-icon-btn"
                    title="Close track"
                    aria-label={`Remove ${t.name}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onRemoveTrack(t.id);
                    }}
                  >
                    <i className="la la-times-circle la-2x" style={{ color: '#666' }} />
                  </button>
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
