import React from 'react';

export const AboutModal: React.FC<{ onClose: () => void }> = ({ onClose }) => (
  <div className="fxc-modal-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label="About flyXC">
    <div className="fxc-modal" onClick={(e) => e.stopPropagation()}>
      <div className="fxc-modal-header">
        <h2 className="fxc-modal-title">About flyXC</h2>
      </div>
      <div className="fxc-modal-body padded" style={{ lineHeight: 1.55, color: '#333' }}>
        <h3 style={{ marginTop: 0, color: 'var(--fxc-primary)' }}>flyXC</h3>
        <p>
          Standalone client-side FlyXC SPA for cross-country paragliding flight planning, 2D &amp; 3D terrain
          visualization, IGC/GPX/KML track playback, XC scoring, OpenAir/GeoJSON airspace inspection, and
          skyways/thermals.
        </p>
        <h4>Attributions &amp; Data</h4>
        <ul style={{ paddingLeft: 18 }}>
          <li>
            2D &amp; 3D maps powered by <strong>MapLibre GL JS</strong> with OpenTopoMap, OpenStreetMap, Esri World
            Imagery, IGN France, IGN Spain, and AWS Terrarium 3D elevation tiles.
          </li>
          <li>
            Thermal &amp; Skyways layers by{' '}
            <a href="https://thermal.kk7.ch/" target="_blank" rel="noreferrer">
              thermal.kk7.ch (Michael von Kanel)
            </a>
            .
          </li>
          <li>
            Atmospheric soundings and DEM elevations powered by{' '}
            <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">
              Open-Meteo
            </a>
            .
          </li>
          <li>
            <strong>Airspace disclaimer:</strong> Imported airspace files are displayed for visualization only and must
            never be used for primary flight navigation.
          </li>
        </ul>
      </div>
      <div className="fxc-modal-footer">
        <button type="button" className="fxc-btn" onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  </div>
);

export const SupportModal: React.FC<{ onClose: () => void }> = ({ onClose }) => (
  <div className="fxc-modal-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label="Support flyXC">
    <div className="fxc-modal" onClick={(e) => e.stopPropagation()}>
      <div className="fxc-modal-header">
        <h2 className="fxc-modal-title">Support flyXC</h2>
      </div>
      <div className="fxc-modal-body padded" style={{ lineHeight: 1.55, color: '#333' }}>
        <p>
          FlyXC (formerly VisuGps) has been an open-source, community-driven free-flight platform since 2007.
        </p>
        <p>
          You can support the upstream FlyXC project and open free-flight tooling directly via{' '}
          <a href="https://flyxc.app/" target="_blank" rel="noreferrer">
            flyxc.app
          </a>{' '}
          and{' '}
          <a href="https://github.com/vicb/flyxc" target="_blank" rel="noreferrer">
            GitHub
          </a>
          .
        </p>
      </div>
      <div className="fxc-modal-footer">
        <button type="button" className="fxc-btn" onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  </div>
);
