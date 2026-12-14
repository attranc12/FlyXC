import React from 'react';
import type { AirspaceFilter, AirspaceIcaoClass, AirspaceType } from '../../types/flyxc';
import { AIRSPACE_CLASSES, AIRSPACE_TYPES } from '../../data/airspaces';

interface AirspaceModalProps {
  filter: AirspaceFilter;
  onChangeFilter: (next: AirspaceFilter) => void;
  onSelectPreset: (preset: 'free-flight' | 'full-vfr') => void;
  onClose: () => void;
}

export const AirspaceModal: React.FC<AirspaceModalProps> = ({
  filter,
  onChangeFilter,
  onSelectPreset,
  onClose,
}) => {
  const toggleClass = (cls: AirspaceIcaoClass) => {
    const classes = filter.classes.includes(cls)
      ? filter.classes.filter((c) => c !== cls)
      : [...filter.classes, cls];
    onChangeFilter({ ...filter, classes });
  };

  const toggleType = (t: AirspaceType) => {
    const types = filter.types.includes(t)
      ? filter.types.filter((x) => x !== t)
      : [...filter.types, t];
    onChangeFilter({ ...filter, types });
  };

  return (
    <div className="fxc-modal-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label="Airspace filters">
      <div className="fxc-modal" onClick={(e) => e.stopPropagation()}>
        <div className="fxc-modal-header">
          <h2 className="fxc-modal-title">Airspace filters</h2>
        </div>

        <div className="fxc-modal-body">
          <div className="fxc-asp-init-row">
            <span className="fxc-asp-init-label">Initialize from:</span>
            <button type="button" className="fxc-btn outline" onClick={() => onSelectPreset('free-flight')}>
              Free flight
            </button>
            <button type="button" className="fxc-btn outline" onClick={() => onSelectPreset('full-vfr')}>
              Full VFR
            </button>
          </div>

          <div className="fxc-asp-section">
            <div className="fxc-asp-section-title">Classes</div>
            <div className="fxc-chips">
              {AIRSPACE_CLASSES.map((cls) => {
                const selected = filter.classes.includes(cls);
                return (
                  <button
                    key={cls}
                    type="button"
                    className={`fxc-chip${selected ? ' selected' : ''}`}
                    onClick={() => toggleClass(cls)}
                  >
                    {selected && <i className="las la-check" />}
                    <span>{cls}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="fxc-asp-section">
            <div className="fxc-asp-section-title">Types</div>
            <div className="fxc-chips">
              {AIRSPACE_TYPES.map((t) => {
                const selected = filter.types.includes(t);
                return (
                  <button
                    key={t}
                    type="button"
                    className={`fxc-chip${selected ? ' selected' : ''}`}
                    onClick={() => toggleType(t)}
                  >
                    {selected && <i className="las la-check" />}
                    <span>{t}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div
            className="fxc-item clickable"
            style={{ marginTop: 8, alignItems: 'flex-start' }}
            onClick={() => onChangeFilter({ ...filter, showOpenClassE: !filter.showOpenClassE })}
          >
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 500 }}>VFR-open Class E</div>
              <div style={{ fontSize: 12, color: '#666', marginTop: 3, lineHeight: 1.4 }}>
                Elevated Class E open to free flight without clearance (US E5/E6, Europe/SERA, Japan). Surface and
                mandatory Class E follow the E chip.
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={filter.showOpenClassE}
              className={`fxc-toggle${filter.showOpenClassE ? ' checked' : ''}`}
              onClick={(e) => {
                e.stopPropagation();
                onChangeFilter({ ...filter, showOpenClassE: !filter.showOpenClassE });
              }}
            />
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
