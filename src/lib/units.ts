import type { AltitudeUnit, DistanceUnit, LeagueCode, LeagueDef, SpeedUnit, Units, VarioUnit } from '../types/flyxc';

export const DEFAULT_UNITS: Units = {
  distance: 'km',
  speed: 'km/h',
  altitude: 'm',
  vario: 'm/s',
};

export const LEAGUES: LeagueDef[] = [
  {
    code: 'czl',
    name: 'Czech (ČPP local)',
    ruleName: 'CzechLocal',
    multipliers: { openDistance: 1.0, outAndReturn: 1.2, flatTriangle: 1.2, faiTriangle: 1.4 },
    closingRatio: 0.2,
  },
  {
    code: 'cze',
    name: 'Czech (ČPP Europe) / SHV',
    ruleName: 'CzechEurope',
    multipliers: { openDistance: 1.0, outAndReturn: 1.2, flatTriangle: 1.2, faiTriangle: 1.4 },
    closingRatio: 0.2,
  },
  {
    code: 'czo',
    name: 'Czech (ČPP outside Europe)',
    ruleName: 'CzechOutsideEurope',
    multipliers: { openDistance: 1.0, outAndReturn: 1.2, flatTriangle: 1.2, faiTriangle: 1.4 },
    closingRatio: 0.2,
  },
  {
    code: 'fr',
    name: 'France (CFD)',
    ruleName: 'FFVL',
    multipliers: { openDistance: 1.0, outAndReturn: 1.2, flatTriangle: 1.2, faiTriangle: 1.4 },
    closingRatio: 0.05,
  },
  {
    code: 'leo',
    name: 'Leonardo',
    ruleName: 'Leonardo',
    multipliers: { openDistance: 1.0, outAndReturn: 1.2, flatTriangle: 1.4, faiTriangle: 1.6 },
    closingRatio: 0.2,
  },
  {
    code: 'none',
    name: 'None (no scoring)',
    ruleName: 'None',
    multipliers: { openDistance: 1.0, outAndReturn: 1.0, flatTriangle: 1.0, faiTriangle: 1.0 },
    closingRatio: 0.2,
  },
  {
    code: 'nor',
    name: 'Norway (Distanseligaen)',
    ruleName: 'Norway',
    multipliers: { openDistance: 1.0, outAndReturn: 1.2, flatTriangle: 1.4, faiTriangle: 1.6 },
    closingRatio: 0.2,
  },
  {
    code: 'ukc',
    name: 'UK (XC League, Club)',
    ruleName: 'UKClub',
    multipliers: { openDistance: 1.0, outAndReturn: 1.25, flatTriangle: 1.35, faiTriangle: 1.5 },
    closingRatio: 0.2,
  },
  {
    code: 'uki',
    name: 'UK (XC League, International)',
    ruleName: 'UKInternational',
    multipliers: { openDistance: 1.0, outAndReturn: 1.2, flatTriangle: 1.4, faiTriangle: 1.6 },
    closingRatio: 0.2,
  },
  {
    code: 'ukn',
    name: 'UK (XC League, National)',
    ruleName: 'UKNational',
    multipliers: { openDistance: 1.0, outAndReturn: 1.25, flatTriangle: 1.4, faiTriangle: 1.6 },
    closingRatio: 0.2,
  },
  {
    code: 'xc',
    name: 'XContest',
    ruleName: 'XContest',
    multipliers: { openDistance: 1.0, outAndReturn: 1.2, flatTriangle: 1.2, faiTriangle: 1.4 },
    closingRatio: 0.2,
  },
  {
    code: 'xcppg',
    name: 'XContest PPG',
    ruleName: 'XContestPPG',
    multipliers: { openDistance: 1.0, outAndReturn: 1.2, flatTriangle: 1.2, faiTriangle: 1.4 },
    closingRatio: 0.2,
  },
  {
    code: 'wxc',
    name: 'World XC Online Contest',
    ruleName: 'WorldXC',
    multipliers: { openDistance: 1.0, outAndReturn: 1.2, flatTriangle: 1.4, faiTriangle: 1.6 },
    closingRatio: 0.2,
  },
];

export function getLeague(code: LeagueCode): LeagueDef {
  return LEAGUES.find((l) => l.code === code) ?? LEAGUES.find((l) => l.code === 'xc')!;
}

export function formatDistanceValue(km: number, unit: DistanceUnit, decimals = 1): { value: string; unitLabel: string } {
  if (unit === 'mi') {
    return { value: (km * 0.621371).toFixed(decimals), unitLabel: 'mi' };
  }
  return { value: km.toFixed(decimals), unitLabel: 'km' };
}

export function formatDistance(km: number, unit: DistanceUnit, decimals = 1): string {
  const { value, unitLabel } = formatDistanceValue(km, unit, decimals);
  return `${value}${unitLabel}`;
}

export function formatSpeedValue(kmh: number, unit: SpeedUnit, decimals = 1): { value: string; unitLabel: string } {
  if (unit === 'mi/h') {
    return { value: (kmh * 0.621371).toFixed(decimals), unitLabel: 'mi/h' };
  }
  return { value: kmh.toFixed(decimals), unitLabel: 'km/h' };
}

export function formatSpeed(kmh: number, unit: SpeedUnit, decimals = 1): string {
  const { value, unitLabel } = formatSpeedValue(kmh, unit, decimals);
  return `${value} ${unitLabel}`;
}

export function formatAltitude(meters: number, unit: AltitudeUnit): string {
  if (unit === 'ft') {
    return `${Math.round(meters * 3.28084)}ft`;
  }
  return `${Math.round(meters)}m`;
}

export function formatVario(ms: number, unit: VarioUnit): string {
  const sign = ms > 0.05 ? '+' : '';
  if (unit === 'ft/min') {
    return `${sign}${Math.round(ms * 196.85)}ft/min`;
  }
  return `${sign}${ms.toFixed(1)}m/s`;
}

export function formatMinutesAgo(diffSec: number): string {
  const mins = Math.max(0, Math.round(diffSec / 60));
  if (mins < 60) {
    return `${mins}min`;
  }
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m === 0 ? `${h}h` : `${h}h${String(m).padStart(2, '0')}`;
}

export function formatDurationMinutes(totalMinutes: number): string {
  if (!Number.isFinite(totalMinutes) || totalMinutes < 0) return '0:00';
  const h = Math.floor(totalMinutes / 60);
  const m = Math.round(totalMinutes % 60);
  if (m === 60) return `${h + 1}:00`;
  return `${h}:${String(m).padStart(2, '0')}`;
}

export const TRACK_COLORS = [
  '#e53935',
  '#1e88e5',
  '#43a047',
  '#fb8c00',
  '#8e24aa',
  '#00acc1',
  '#d81b60',
  '#6d4c41',
];

export const PILOT_COLORS = [
  '#d32f2f',
  '#1976d2',
  '#388e3c',
  '#f57c00',
  '#7b1fa2',
  '#0097a7',
  '#c2185b',
  '#455a64',
  '#00796b',
  '#512da8',
];
