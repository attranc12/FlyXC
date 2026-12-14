import React from 'react';
import type {
  AltitudeUnit,
  DistanceUnit,
  LeagueCode,
  SpeedUnit,
  Units,
  VarioUnit,
} from '../../types/flyxc';
import { LEAGUES } from '../../lib/units';

interface PreferencesModalProps {
  league: LeagueCode;
  units: Units;
  onChangeLeague: (code: LeagueCode) => void;
  onChangeUnits: (patch: Partial<Units>) => void;
  onClose: () => void;
}

export const PreferencesModal: React.FC<PreferencesModalProps> = ({
  league,
  units,
  onChangeLeague,
  onChangeUnits,
  onClose,
}) => {
  return (
    <div className="fxc-modal-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label="flyXC preferences">
      <div className="fxc-modal" onClick={(e) => e.stopPropagation()}>
        <div className="fxc-modal-header">
          <h2 className="fxc-modal-title">flyXC preferences</h2>
        </div>

        <div className="fxc-modal-body">
          <div className="fxc-list">
            <div className="fxc-item fxc-select-row lines-full">
              <label htmlFor="pref-league">League</label>
              <select
                id="pref-league"
                className="fxc-select"
                style={{ maxWidth: 260 }}
                value={league}
                onChange={(e) => onChangeLeague(e.target.value as LeagueCode)}
              >
                {LEAGUES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="fxc-item fxc-select-row lines-full">
              <label htmlFor="pref-distance">Distance</label>
              <select
                id="pref-distance"
                className="fxc-select"
                value={units.distance}
                onChange={(e) => onChangeUnits({ distance: e.target.value as DistanceUnit })}
              >
                <option value="km">kilometers</option>
                <option value="mi">miles</option>
              </select>
            </div>

            <div className="fxc-item fxc-select-row lines-full">
              <label htmlFor="pref-speed">Speed</label>
              <select
                id="pref-speed"
                className="fxc-select"
                value={units.speed}
                onChange={(e) => onChangeUnits({ speed: e.target.value as SpeedUnit })}
              >
                <option value="km/h">km/h</option>
                <option value="mi/h">mi/h</option>
              </select>
            </div>

            <div className="fxc-item fxc-select-row lines-full">
              <label htmlFor="pref-altitude">Altitude</label>
              <select
                id="pref-altitude"
                className="fxc-select"
                value={units.altitude}
                onChange={(e) => onChangeUnits({ altitude: e.target.value as AltitudeUnit })}
              >
                <option value="m">meters</option>
                <option value="ft">feet</option>
              </select>
            </div>

            <div className="fxc-item fxc-select-row lines-full">
              <label htmlFor="pref-vario">Vario</label>
              <select
                id="pref-vario"
                className="fxc-select"
                value={units.vario}
                onChange={(e) => onChangeUnits({ vario: e.target.value as VarioUnit })}
              >
                <option value="m/s">m/s</option>
                <option value="ft/min">ft/min</option>
              </select>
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
