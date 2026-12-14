import React from 'react';
import type { TrackerNetwork } from '../../types/flyxc';
import { ALL_TRACKER_NETWORKS } from '../../data/liveTracks';

interface LiveSettingsModalProps {
  enabledNetworks: TrackerNetwork[];
  onToggleNetwork: (network: TrackerNetwork) => void;
  onClose: () => void;
}

export const LiveSettingsModal: React.FC<LiveSettingsModalProps> = ({
  enabledNetworks,
  onToggleNetwork,
  onClose,
}) => {
  return (
    <div
      className="fxc-modal-backdrop"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Live tracking settings"
    >
      <div className="fxc-modal" onClick={(e) => e.stopPropagation()}>
        <div className="fxc-modal-header">
          <h2 className="fxc-modal-title">Live tracking settings</h2>
        </div>

        <div className="fxc-modal-body">
          <div
            style={{
              padding: '12px 16px',
              background: '#f4f8ff',
              borderBottom: '1px solid #d9e6ff',
              fontSize: 13,
              color: '#2b4a78',
              lineHeight: 1.45,
            }}
          >
            Live pilot tracking requires a backend tracker ingestion service (InReach, SPOT, Skylines, FlyMe,
            Flymaster, OGN, Zoleo, XCTrack). No live feed is connected in this standalone client-side SPA.
          </div>

          <div className="fxc-asp-section" style={{ paddingBottom: 16 }}>
            <div className="fxc-asp-section-title">Tracker network filters</div>
            <div className="fxc-chips">
              {ALL_TRACKER_NETWORKS.map((net) => {
                const active = enabledNetworks.includes(net);
                return (
                  <button
                    key={net}
                    type="button"
                    className={`fxc-chip${active ? ' selected' : ''}`}
                    onClick={() => onToggleNetwork(net)}
                  >
                    {active && <i className="las la-check" />}
                    <span>{net}</span>
                  </button>
                );
              })}
            </div>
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
