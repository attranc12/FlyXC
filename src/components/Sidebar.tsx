import React, { useEffect, useRef, useState } from 'react';
import type {
  AirspaceConfig,
  AirspacePreset,
  SkywaysConfig,
  SkywaysLayer,
  SkywaysMonth,
  SkywaysTimeOfDay,
  Units,
} from '../types/flyxc';
import { AIRSPACE_ALTITUDE_STOPS_M, detectAirspacePreset } from '../data/airspaces';
import { searchLocalSites, searchPlaces, type PlaceSuggestion } from '../lib/geocoder';
import { formatAltitude } from '../lib/units';

interface SidebarProps {
  open: boolean;
  onClose: () => void;
  view3d: boolean;
  onToggle3d: () => void;
  exaggeration: number;
  onChangeExaggeration: (val: number) => void;
  sunEnabled: boolean;
  onToggleSun: () => void;
  // Go to search
  onSelectPlace: (place: PlaceSuggestion) => void;
  // Tracks
  numTracks: number;
  trackDisplayLabels: boolean;
  lockOnPilot: boolean;
  onOpenTracksModal: () => void;
  onUploadFiles: (files: File[]) => void;
  onToggleTrackLabels: () => void;
  onToggleLockOnPilot: () => void;
  // Live tracks
  liveCount: number;
  liveHasEmergency: boolean;
  liveDisplayLabels: boolean;
  liveHistorySec: number;
  onOpenLiveModal: () => void;
  onOpenLiveSettings: () => void;
  onToggleLiveLabels: () => void;
  onChangeLiveHistory: (sec: number) => void;
  // XC Planning
  plannerEnabled: boolean;
  onTogglePlanner: () => void;
  // Skyways
  skyways: SkywaysConfig;
  onUpdateSkyways: (patch: Partial<SkywaysConfig>) => void;
  // Airspaces
  airspace: AirspaceConfig;
  airspaceCount: number;
  onUpdateAirspace: (patch: Partial<AirspaceConfig>) => void;
  onSelectAirspacePreset: (preset: 'free-flight' | 'full-vfr') => void;
  onOpenAirspaceModal: () => void;
  onUploadAirspaceFiles: (files: File[]) => void;
  // Utilities
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  requestingLocation: boolean;
  onCenterOnLocation: () => void;
  onOpenSounding: () => void;
  onOpenPreferences: () => void;
  onOpenAbout: () => void;
  onOpenSupport: () => void;
  units: Units;
}

export const Sidebar: React.FC<SidebarProps> = ({
  open,
  onClose,
  view3d,
  onToggle3d,
  exaggeration,
  onChangeExaggeration,
  sunEnabled,
  onToggleSun,
  onSelectPlace,
  numTracks,
  trackDisplayLabels,
  lockOnPilot,
  onOpenTracksModal,
  onUploadFiles,
  onToggleTrackLabels,
  onToggleLockOnPilot,
  liveCount,
  liveHasEmergency,
  liveDisplayLabels,
  liveHistorySec,
  onOpenLiveModal,
  onOpenLiveSettings,
  onToggleLiveLabels,
  onChangeLiveHistory,
  plannerEnabled,
  onTogglePlanner,
  skyways,
  onUpdateSkyways,
  airspace,
  airspaceCount,
  onUpdateAirspace,
  onSelectAirspacePreset,
  onOpenAirspaceModal,
  onUploadAirspaceFiles,
  isFullscreen,
  onToggleFullscreen,
  requestingLocation,
  onCenterOnLocation,
  onOpenSounding,
  onOpenPreferences,
  onOpenAbout,
  onOpenSupport,
  units,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const airspaceInputRef = useRef<HTMLInputElement | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<PlaceSuggestion[]>([]);
  const [searchFocused, setSearchFocused] = useState(false);

  const activePreset: AirspacePreset = detectAirspacePreset(airspace.filter);

  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2) {
      setSearchResults([]);
      return;
    }
    setSearchResults(searchLocalSites(q));
    let cancelled = false;
    const timer = setTimeout(async () => {
      const res = await searchPlaces(q);
      if (!cancelled) setSearchResults(res);
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [searchQuery]);

  const handleChoosePlace = (place: PlaceSuggestion) => {
    onSelectPlace(place);
    setSearchQuery('');
    setSearchResults([]);
    setSearchFocused(false);
    if (window.innerWidth < 992) onClose();
  };

  const handleSearchKeyDown = async (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && searchQuery.trim().length >= 2) {
      e.preventDefault();
      const res = searchResults.length > 0 ? searchResults : await searchPlaces(searchQuery);
      if (res.length > 0) handleChoosePlace(res[0]);
    } else if (e.key === 'Escape') {
      setSearchFocused(false);
    }
  };

  return (
    <>
      {open && <div className="fxc-sidebar-backdrop" onClick={onClose} />}
      <aside className={`fxc-sidebar${open ? '' : ' closed'}`} aria-label="menu" role="navigation">
        <header className="fxc-sidebar-header">
          <div className="fxc-brand">
            <img src="/favicon.svg" alt="FlyXC" width={30} height={30} />
            <span>flyXC</span>
          </div>
          <button
            type="button"
            className="fxc-icon-btn"
            aria-label="Close menu"
            title="Close menu"
            onClick={onClose}
          >
            <i className="las la-times" />
          </button>
        </header>

        <div className="fxc-sidebar-content">
          <div className="fxc-list">
            {/* View in 3d / 2d */}
            <div
              className="fxc-item clickable"
              role="button"
              tabIndex={0}
              onClick={onToggle3d}
            >
              <i aria-hidden="true" className={`las ${view3d ? 'la-map' : 'la-globe'} fxc-item-icon`} />
              <span className="fxc-item-label">View in {view3d ? '2d' : '3d'}</span>
            </div>

            {/* Go to Searchbar */}
            <div className="fxc-search-wrap">
              <div className="fxc-search-box">
                <i className="las la-search" />
                <input
                  type="search"
                  placeholder="Go to"
                  aria-label="Go to location"
                  value={searchQuery}
                  onFocus={() => setSearchFocused(true)}
                  onBlur={() => setTimeout(() => setSearchFocused(false), 180)}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={handleSearchKeyDown}
                />
                {searchQuery && (
                  <button
                    type="button"
                    className="fxc-search-clear"
                    aria-label="Clear search"
                    onClick={() => {
                      setSearchQuery('');
                      setSearchResults([]);
                    }}
                  >
                    <i className="las la-times" />
                  </button>
                )}
              </div>
              {searchFocused && searchResults.length > 0 && (
                <div className="fxc-search-results" role="listbox">
                  {searchResults.map((place, idx) => (
                    <div
                      key={`${place.lat}-${place.lon}-${idx}`}
                      className="fxc-search-result"
                      role="option"
                      aria-selected={false}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        handleChoosePlace(place);
                      }}
                    >
                      <span className="fxc-search-result-name">{place.name}</span>
                      {place.region && <span className="fxc-search-result-region">{place.region}</span>}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Tracks */}
            <div
              className={`fxc-item${numTracks > 0 ? ' clickable' : ''}`}
              role={numTracks > 0 ? 'button' : undefined}
              tabIndex={numTracks > 0 ? 0 : undefined}
              onClick={numTracks > 0 ? onOpenTracksModal : undefined}
            >
              <i aria-hidden="true" className="las la-route fxc-item-icon" />
              <span className="fxc-item-label">Tracks</span>
              {numTracks > 0 && (
                <>
                  <span className="fxc-badge">{numTracks}</span>
                  <i className="las la-angle-right fxc-chevron" />
                </>
              )}
            </div>

            <div
              className={`fxc-item clickable${numTracks === 0 ? ' lines-full' : ''}`}
              role="button"
              tabIndex={0}
              onClick={() => fileInputRef.current?.click()}
            >
              <span className="fxc-item-label">Upload tracks and routes</span>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept=".igc,.gpx,.kml"
                style={{ display: 'none' }}
                onChange={(e) => {
                  const files = e.target.files ? Array.from(e.target.files) : [];
                  if (files.length > 0) onUploadFiles(files);
                  e.target.value = '';
                }}
              />
            </div>

            {numTracks > 0 && (
              <>
                <div className="fxc-item clickable" onClick={onToggleTrackLabels}>
                  <span className="fxc-item-label">Labels</span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={trackDisplayLabels}
                    aria-label="Track labels"
                    className={`fxc-toggle${trackDisplayLabels ? ' checked' : ''}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleTrackLabels();
                    }}
                  />
                </div>
                <div className="fxc-item clickable lines-full" onClick={onToggleLockOnPilot}>
                  <span className="fxc-item-label">Lock on pilot</span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={lockOnPilot}
                    aria-label="Lock on pilot"
                    className={`fxc-toggle${lockOnPilot ? ' checked' : ''}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleLockOnPilot();
                    }}
                  />
                </div>
              </>
            )}

            {/* Live tracks */}
            <div
              className={`fxc-item${liveCount > 0 ? ' clickable' : ''}`}
              role={liveCount > 0 ? 'button' : undefined}
              tabIndex={liveCount > 0 ? 0 : undefined}
              onClick={liveCount > 0 ? onOpenLiveModal : undefined}
            >
              <i aria-hidden="true" className="las la-satellite-dish fxc-item-icon" />
              <span className="fxc-item-label">Live tracks</span>
              {liveCount > 0 && (
                <>
                  <span className={`fxc-badge${liveHasEmergency ? ' warning' : ''}`}>{liveCount}</span>
                  <i aria-hidden="true" className="las la-angle-right fxc-chevron" />
                </>
              )}
            </div>

            <div className="fxc-item clickable" role="button" tabIndex={0} onClick={onOpenLiveSettings}>
              <span className="fxc-item-label">Settings</span>
              <i className="las la-angle-right fxc-chevron" />
            </div>

            <div className="fxc-item clickable" onClick={onToggleLiveLabels}>
              <span className="fxc-item-label">Labels</span>
              <button
                type="button"
                role="switch"
                aria-checked={liveDisplayLabels}
                aria-label="Live track labels"
                className={`fxc-toggle${liveDisplayLabels ? ' checked' : ''}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleLiveLabels();
                }}
              />
            </div>

            <div className="fxc-item fxc-select-row lines-full">
              <label htmlFor="fxc-history-select">History</label>
              <select
                id="fxc-history-select"
                className="fxc-select"
                aria-label="History"
                value={liveHistorySec}
                onChange={(e) => onChangeLiveHistory(Number(e.target.value))}
              >
                <option value={2400}>40min</option>
                <option value={43200}>12h</option>
                <option value={86400}>24h</option>
                <option value={172800}>48h</option>
              </select>
            </div>

            {/* XC Planning (2D mode only, matching flyxc.app) */}
            {!view3d && (
              <div className="fxc-item clickable lines-full" onClick={onTogglePlanner}>
                <i aria-hidden="true" className="las la-drafting-compass fxc-item-icon" />
                <span className="fxc-item-label">XC planning</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={plannerEnabled}
                  aria-label="XC planning"
                  className={`fxc-toggle${plannerEnabled ? ' checked' : ''}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onTogglePlanner();
                  }}
                />
              </div>
            )}

            {/* Skyways */}
            <div
              className={`fxc-item clickable${skyways.show ? '' : ' lines-full'}`}
              onClick={() => onUpdateSkyways({ show: !skyways.show })}
            >
              <i aria-hidden="true" className="las la-road fxc-item-icon" />
              <span className="fxc-item-label">Skyways</span>
              <button
                type="button"
                role="switch"
                aria-checked={skyways.show}
                aria-label="Skyways"
                className={`fxc-toggle${skyways.show ? ' checked' : ''}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onUpdateSkyways({ show: !skyways.show });
                }}
              />
            </div>

            {skyways.show && (
              <>
                <div className="fxc-item fxc-select-row">
                  <label htmlFor="fxc-sky-type">Type</label>
                  <select
                    id="fxc-sky-type"
                    className="fxc-select"
                    value={skyways.layer}
                    onChange={(e) => onUpdateSkyways({ layer: e.target.value as SkywaysLayer })}
                  >
                    <option value="skyways">Skyways</option>
                    <option value="thermals">Thermals</option>
                  </select>
                </div>
                <div className="fxc-item fxc-select-row">
                  <label htmlFor="fxc-sky-month">Month</label>
                  <select
                    id="fxc-sky-month"
                    className="fxc-select"
                    value={skyways.month}
                    onChange={(e) => onUpdateSkyways({ month: e.target.value as SkywaysMonth })}
                  >
                    <option value="all">All year</option>
                    <option value="jan">January</option>
                    <option value="apr">April</option>
                    <option value="jul">July</option>
                    <option value="oct">October</option>
                  </select>
                </div>
                <div className="fxc-item fxc-select-row">
                  <label htmlFor="fxc-sky-time">Time</label>
                  <select
                    id="fxc-sky-time"
                    className="fxc-select"
                    value={skyways.timeOfDay}
                    onChange={(e) => onUpdateSkyways({ timeOfDay: e.target.value as SkywaysTimeOfDay })}
                  >
                    <option value="all">All day</option>
                    <option value="04">Morning</option>
                    <option value="07">Midday</option>
                    <option value="10">Evening</option>
                  </select>
                </div>
                <div className="fxc-item dense lines-full">
                  <div className="fxc-range-row">
                    <i className="las la-adjust" style={{ fontSize: 15 }} />
                    <input
                      type="range"
                      className="fxc-range"
                      aria-label="Skyways opacity"
                      aria-valuetext={`${skyways.opacity}%`}
                      title={`${skyways.opacity}%`}
                      min={20}
                      max={100}
                      step={5}
                      value={skyways.opacity}
                      onChange={(e) => onUpdateSkyways({ opacity: Number(e.target.value) })}
                    />
                    <i className="las la-adjust" style={{ fontSize: 22 }} />
                  </div>
                </div>
              </>
            )}

            {/* Airspaces */}
            <div
              className={`fxc-item clickable${airspace.show ? '' : ' lines-full'}`}
              onClick={() => onUpdateAirspace({ show: !airspace.show })}
            >
              <i aria-hidden="true" className="las la-fighter-jet fxc-item-icon" />
              <span className="fxc-item-label">Airspaces</span>
              <button
                type="button"
                role="switch"
                aria-checked={airspace.show}
                aria-label="Airspaces"
                className={`fxc-toggle${airspace.show ? ' checked' : ''}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onUpdateAirspace({ show: !airspace.show });
                }}
              />
            </div>

            {airspace.show && (
              <>
                {view3d && (
                  <div
                    className="fxc-item clickable"
                    onClick={() => onUpdateAirspace({ use3d: !airspace.use3d })}
                  >
                    <span className="fxc-item-label">3D airspaces</span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={airspace.use3d}
                      aria-label="3D airspaces"
                      className={`fxc-toggle${airspace.use3d ? ' checked' : ''}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onUpdateAirspace({ use3d: !airspace.use3d });
                      }}
                    />
                  </div>
                )}

                <div className="fxc-item fxc-select-row">
                  <select
                    className="fxc-select fxc-select-left"
                    aria-label="Airspace preset"
                    value={activePreset}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val === 'free-flight' || val === 'full-vfr') {
                        onSelectAirspacePreset(val);
                      }
                    }}
                  >
                    <option value="free-flight">Free flight</option>
                    <option value="full-vfr">Full VFR</option>
                    {activePreset === 'custom' && (
                      <option value="custom" disabled>
                        Custom
                      </option>
                    )}
                  </select>
                  <button
                    type="button"
                    className="fxc-icon-btn"
                    aria-label="Customize airspaces"
                    title="Customize airspaces"
                    style={{ color: 'var(--fxc-primary)' }}
                    onClick={onOpenAirspaceModal}
                  >
                    <i className="las la-cog" style={{ fontSize: 22 }} />
                  </button>
                </div>

                <div className="fxc-item fxc-select-row">
                  <label htmlFor="fxc-asp-floor">Floor below</label>
                  <select
                    id="fxc-asp-floor"
                    className="fxc-select"
                    value={airspace.maxAltitudeM}
                    onChange={(e) => onUpdateAirspace({ maxAltitudeM: Number(e.target.value) })}
                  >
                    {AIRSPACE_ALTITUDE_STOPS_M.map((m) => (
                      <option key={m} value={m}>
                        {formatAltitude(m, units.altitude)}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="fxc-item dense">
                  <div className="fxc-range-row">
                    <i aria-hidden="true" className="las la-adjust" style={{ fontSize: 15 }} />
                    <input
                      type="range"
                      className="fxc-range"
                      aria-label="Airspace opacity"
                      min={10}
                      max={60}
                      step={5}
                      value={airspace.opacity}
                      onChange={(e) => onUpdateAirspace({ opacity: Number(e.target.value) })}
                    />
                    <i aria-hidden="true" className="las la-adjust" style={{ fontSize: 22 }} />
                  </div>
                </div>

                <div
                  className="fxc-item clickable lines-full"
                  role="button"
                  tabIndex={0}
                  onClick={() => airspaceInputRef.current?.click()}
                >
                  <span className="fxc-item-label" style={{ fontSize: 13.5, color: 'var(--fxc-primary)' }}>
                    Import OpenAir / GeoJSON{airspaceCount > 0 ? ` (${airspaceCount})` : ''}
                  </span>
                  <input
                    ref={airspaceInputRef}
                    type="file"
                    multiple
                    accept=".txt,.openair,.geojson,.json"
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      const files = e.target.files ? Array.from(e.target.files) : [];
                      if (files.length > 0) onUploadAirspaceFiles(files);
                      e.target.value = '';
                    }}
                  />
                </div>
              </>
            )}

            {/* 3D-specific controls (matching flyxc.app) */}
            {view3d && (
              <>
                <div className="fxc-item">
                  <i className="las la-mountain fxc-item-icon" />
                  <span className="fxc-item-label">Altitude exaggeration</span>
                </div>
                <div className="fxc-item dense">
                  <div className="fxc-range-row">
                    <span style={{ fontSize: 12, color: '#555' }}>1.0x</span>
                    <input
                      type="range"
                      className="fxc-range"
                      aria-label="Altitude exaggeration"
                      min={1}
                      max={2.6}
                      step={0.2}
                      value={exaggeration}
                      onChange={(e) => onChangeExaggeration(Number(e.target.value))}
                    />
                    <span style={{ fontSize: 12, color: '#555' }}>{exaggeration.toFixed(1)}x</span>
                  </div>
                </div>
                <div className="fxc-item clickable lines-full" onClick={onToggleSun}>
                  <i className="las la-sun fxc-item-icon" />
                  <span className="fxc-item-label">Sun lighting</span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={sunEnabled}
                    aria-label="Sun lighting"
                    className={`fxc-toggle${sunEnabled ? ' checked' : ''}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleSun();
                    }}
                  />
                </div>
              </>
            )}

            {/* Full screen */}
            <div className="fxc-item clickable lines-full" role="button" tabIndex={0} onClick={onToggleFullscreen}>
              <i aria-hidden="true" className={`las ${isFullscreen ? 'la-compress' : 'la-expand'} fxc-item-icon`} />
              <span className="fxc-item-label">{isFullscreen ? 'Exit full screen' : 'Full screen'}</span>
            </div>

            {/* Center on my location */}
            <div
              className="fxc-item clickable lines-full"
              role="button"
              tabIndex={0}
              onClick={onCenterOnLocation}
            >
              <i
                aria-hidden="true"
                className={`las ${requestingLocation ? 'la-circle-notch fxc-spin' : 'la-crosshairs'} fxc-item-icon`}
              />
              <span className="fxc-item-label">Center on my location</span>
            </div>

            {/* Sounding */}
            <div className="fxc-item clickable lines-full" role="button" tabIndex={0} onClick={onOpenSounding}>
              <i aria-hidden="true" className="las la-chart-line fxc-item-icon" style={{ transform: 'rotate(90deg)' }} />
              <span className="fxc-item-label">Sounding</span>
            </div>

            {/* Preferences */}
            <div className="fxc-item clickable lines-full" role="button" tabIndex={0} onClick={onOpenPreferences}>
              <i aria-hidden="true" className="las la-cog fxc-item-icon" />
              <span className="fxc-item-label">Preferences</span>
              <i className="las la-angle-right fxc-chevron" />
            </div>

            {/* About */}
            <div className="fxc-item clickable lines-full" role="button" tabIndex={0} onClick={onOpenAbout}>
              <i aria-hidden="true" className="las la-info fxc-item-icon" />
              <span className="fxc-item-label">About</span>
            </div>

            {/* Support flyXC */}
            <div className="fxc-item clickable lines-full" role="button" tabIndex={0} onClick={onOpenSupport}>
              <i aria-hidden="true" className="las la-hand-holding-usd fxc-item-icon" />
              <span className="fxc-item-label">Support flyXC</span>
              <i className="las la-angle-right fxc-chevron" />
            </div>

            {/* Social footer links */}
            <div className="fxc-social-row">
              <a
                href="https://www.facebook.com/flyxc.app/"
                target="_blank"
                rel="noreferrer"
                aria-label="FlyXC on Facebook"
              >
                <i className="lab la-facebook-square" />
              </a>
              <a
                href="https://github.com/vicb/flyxc"
                target="_blank"
                rel="noreferrer"
                aria-label="FlyXC on GitHub"
              >
                <i className="lab la-github-square" />
              </a>
            </div>
          </div>
        </div>
      </aside>
    </>
  );
};
