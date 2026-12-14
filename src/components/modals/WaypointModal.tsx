import React, { useState } from 'react';
import type { LatLon, WaypointExportFormat } from '../../types/flyxc';
import { fetchElevations } from '../../lib/elevation';
import {
  generateWaypointFile,
  triggerFileDownload,
  WAYPOINT_FORMAT_LABELS,
} from '../../lib/waypointExport';

interface WaypointModalProps {
  points: LatLon[];
  onClose: () => void;
  onDownloaded: (filename: string) => void;
}

const FORMATS = Object.keys(WAYPOINT_FORMAT_LABELS) as WaypointExportFormat[];

export const WaypointModal: React.FC<WaypointModalProps> = ({ points, onClose, onDownloaded }) => {
  const [fileType, setFileType] = useState<WaypointExportFormat>('cup');
  const [namePrefix, setNamePrefix] = useState('FXC');
  const [downloading, setDownloading] = useState(false);

  const handleDownload = async () => {
    setDownloading(true);
    try {
      const elevs = await fetchElevations(points);
      const file = generateWaypointFile(points, fileType, namePrefix, elevs);
      triggerFileDownload(file);
      onDownloaded(file.filename);
      onClose();
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="fxc-modal-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label="Download the waypoints">
      <div className="fxc-modal" onClick={(e) => e.stopPropagation()}>
        <div className="fxc-modal-header">
          <h2 className="fxc-modal-title">Download the waypoints</h2>
        </div>

        <div className="fxc-modal-body">
          <div className="fxc-list">
            <div className="fxc-item fxc-select-row lines-full">
              <label htmlFor="wpt-format">File type</label>
              <select
                id="wpt-format"
                className="fxc-select"
                style={{ maxWidth: 240 }}
                value={fileType}
                onChange={(e) => setFileType(e.target.value as WaypointExportFormat)}
              >
                {FORMATS.map((fmt) => (
                  <option key={fmt} value={fmt}>
                    {WAYPOINT_FORMAT_LABELS[fmt]}
                  </option>
                ))}
              </select>
            </div>

            <div className="fxc-item lines-full" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 6, paddingTop: 12, paddingBottom: 12 }}>
              <label htmlFor="wpt-prefix" style={{ fontSize: 12, color: '#666' }}>
                Waypoint prefix
              </label>
              <input
                id="wpt-prefix"
                type="text"
                value={namePrefix}
                onChange={(e) => setNamePrefix(e.target.value)}
                style={{
                  border: 'none',
                  borderBottom: '1px solid #c5c5c5',
                  padding: '6px 2px',
                  fontSize: 15,
                  outline: 'none',
                }}
              />
            </div>

            <div className="fxc-item" style={{ fontSize: 13, color: '#666' }}>
              Exporting {points.length} waypoint{points.length === 1 ? '' : 's'} with Copernicus DEM elevations from Open-Meteo.
            </div>
          </div>
        </div>

        <div className="fxc-modal-footer">
          <button type="button" className="fxc-btn" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="fxc-btn solid" disabled={downloading} onClick={handleDownload}>
            {downloading ? 'Preparing…' : 'Download'}
          </button>
        </div>
      </div>
    </div>
  );
};
