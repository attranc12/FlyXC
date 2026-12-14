export type DistanceUnit = 'km' | 'mi';
export type SpeedUnit = 'km/h' | 'mi/h';
export type AltitudeUnit = 'm' | 'ft';
export type VarioUnit = 'm/s' | 'ft/min';

export interface Units {
  distance: DistanceUnit;
  speed: SpeedUnit;
  altitude: AltitudeUnit;
  vario: VarioUnit;
}

export type LeagueCode =
  | 'czl'
  | 'cze'
  | 'czo'
  | 'fr'
  | 'leo'
  | 'none'
  | 'nor'
  | 'ukc'
  | 'uki'
  | 'ukn'
  | 'xc'
  | 'xcppg'
  | 'wxc';

export interface LeagueDef {
  code: LeagueCode;
  name: string;
  ruleName: string;
  multipliers: {
    openDistance: number;
    outAndReturn: number;
    flatTriangle: number;
    faiTriangle: number;
  };
  closingRatio: number; // e.g. 0.20 (20%) or 0.05 (5%)
}

export type MapStyleId =
  | 'terrain'
  | 'satellite'
  | 'roadmap'
  | 'hybrid'
  | 'topo.otm'
  | 'topo.fr'
  | 'topo.fr.oaci'
  | 'topo.es';

export interface LatLon {
  lat: number;
  lon: number;
}

export interface LatLonAlt extends LatLon {
  alt: number;
}

export interface TrackFix {
  timeSec: number;
  lat: number;
  lon: number;
  alt: number; // meters MSL
  gndAlt: number | null; // meters MSL terrain elevation (from real DEM, null when unavailable)
  vz: number; // m/s vertical speed
  vx: number; // km/h ground speed
}

export interface FlightTrack {
  id: string;
  name: string;
  pilot: string;
  glider?: string;
  dateStr: string;
  sourceFormat: 'igc' | 'gpx' | 'kml';
  color: string;
  fixes: TrackFix[];
  minTimeSec: number;
  maxTimeSec: number;
  minAlt: number;
  maxAlt: number;
  maxVario: number;
  minVario: number;
  maxSpeed: number;
  totalDistanceKm: number;
}

export type ChartYAxis = 'altitude' | 'vario' | 'speed';

export type CircuitType =
  | 'OpenDistance'
  | 'OutAndReturn'
  | 'FlatTriangle'
  | 'FaiTriangle';

export interface XCScore {
  circuitType: CircuitType;
  label: string;
  lengthKm: number;
  multiplier: number;
  score: number;
  path: LatLon[];
  closing?: {
    startPoint: LatLon;
    endPoint: LatLon;
    radiusKm: number;
  };
  trianglePoints?: [LatLon, LatLon, LatLon];
}

export type TrackerNetwork =
  | 'InReach'
  | 'SPOT'
  | 'Skylines'
  | 'FlyMe'
  | 'Flymaster'
  | 'OGN'
  | 'Zoleo'
  | 'XCTrack';

export interface LivePilotMessage {
  text: string;
  timeSec: number;
}

export interface LivePilotFix {
  timeSec: number;
  lat: number;
  lon: number;
  alt: number;
  gndAlt: number | null;
  speedKmh: number;
  heading: number;
}

export interface LivePilot {
  id: string;
  name: string;
  tracker: TrackerNetwork;
  color: string;
  isEmergency: boolean;
  isLowBattery: boolean;
  isUfo?: boolean;
  message?: LivePilotMessage;
  fixes: LivePilotFix[];
  // Current latest values
  lat: number;
  lon: number;
  alt: number;
  gndAlt: number | null;
  speedKmh: number;
  heading: number;
  timeSec: number;
}

export type AirspaceIcaoClass = 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G' | 'SUA';

export type AirspaceType =
  | 'Prohibited'
  | 'Restricted'
  | 'Danger'
  | 'CTR'
  | 'TMA'
  | 'TMZ'
  | 'RMZ'
  | 'ATZ'
  | 'Gliding'
  | 'Protected'
  | 'Warning'
  | 'Other';

export type AirspaceCategory = 'prohibited' | 'restricted' | 'danger' | 'other';

export type AirspacePreset = 'free-flight' | 'full-vfr' | 'custom';

export interface AirspaceFilter {
  classes: AirspaceIcaoClass[];
  types: AirspaceType[];
  showOpenClassE: boolean;
}

export interface AirspaceZone {
  id: string;
  name: string;
  icaoClass: AirspaceIcaoClass;
  type: AirspaceType;
  category: AirspaceCategory;
  floorM: number;
  topM: number;
  floorLabel: string;
  topLabel: string;
  floorRefGnd: boolean;
  openClassE?: boolean;
  country: string;
  coordinates: [number, number][]; // [lon, lat] polygon ring
}

export type SkywaysLayer = 'skyways' | 'thermals';
export type SkywaysMonth = 'all' | 'jan' | 'apr' | 'jul' | 'oct';
export type SkywaysTimeOfDay = 'all' | '04' | '07' | '10';

export interface SkywaysConfig {
  show: boolean;
  layer: SkywaysLayer;
  month: SkywaysMonth;
  timeOfDay: SkywaysTimeOfDay;
  opacity: number; // 20..100
}

export interface AirspaceConfig {
  show: boolean;
  maxAltitudeM: number;
  opacity: number; // 10..60
  use3d: boolean;
  filter: AirspaceFilter;
}

export interface SoundingLevel {
  pressureHpa: number;
  altitudeM: number;
  tempC: number;
  dewpointC: number;
  windSpeedKmh: number;
  windDirDeg: number;
}

export interface SoundingData {
  lat: number;
  lon: number;
  locationLabel: string;
  fetchedAtIso: string;
  source: 'open-meteo';
  surfaceTempC: number;
  surfaceDewpointC: number;
  cloudbaseM: number;
  thermalTopM: number;
  levels: SoundingLevel[];
}

export type WaypointExportFormat =
  | 'cup'
  | 'gpx'
  | 'gpxRoute'
  | 'kml'
  | 'tsk'
  | 'wpt'
  | 'xctsk';

export type ActiveModal =
  | null
  | 'preferences'
  | 'airspace'
  | 'live'
  | 'live-settings'
  | 'tracks'
  | 'share'
  | 'waypoint'
  | 'sounding'
  | 'about'
  | 'support';
