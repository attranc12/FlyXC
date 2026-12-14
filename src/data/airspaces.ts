import type {
  AirspaceCategory,
  AirspaceFilter,
  AirspaceIcaoClass,
  AirspacePreset,
  AirspaceType,
  AirspaceZone,
} from '../types/flyxc';
import { FREE_FLIGHT_FILTER, FULL_VFR_FILTER } from '../lib/storage';

export const AIRSPACE_CLASSES: AirspaceIcaoClass[] = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'SUA'];

export const AIRSPACE_TYPES: AirspaceType[] = [
  'Prohibited',
  'Restricted',
  'Danger',
  'CTR',
  'TMA',
  'TMZ',
  'RMZ',
  'ATZ',
  'Gliding',
  'Protected',
  'Warning',
  'Other',
];

export const AIRSPACE_CATEGORY_COLORS: Record<AirspaceCategory, string> = {
  prohibited: '#bf4040',
  restricted: '#bf8040',
  danger: '#bfbf40',
  other: '#808080',
};

export const AIRSPACE_ALTITUDE_STOPS_M = [500, 1000, 1500, 2000, 2500, 3000, 3500, 4000, 5000, 6000];

export function detectAirspacePreset(filter: AirspaceFilter): AirspacePreset {
  const same = (a: string[], b: string[]) =>
    a.length === b.length && a.every((x) => b.includes(x));
  if (
    filter.showOpenClassE === FREE_FLIGHT_FILTER.showOpenClassE &&
    same(filter.classes, FREE_FLIGHT_FILTER.classes) &&
    same(filter.types, FREE_FLIGHT_FILTER.types)
  ) {
    return 'free-flight';
  }
  if (
    filter.showOpenClassE === FULL_VFR_FILTER.showOpenClassE &&
    same(filter.classes, FULL_VFR_FILTER.classes) &&
    same(filter.types, FULL_VFR_FILTER.types)
  ) {
    return 'full-vfr';
  }
  return 'custom';
}

export function matchesAirspaceFilter(zone: AirspaceZone, filter: AirspaceFilter, maxAltitudeM: number): boolean {
  if (zone.floorM > maxAltitudeM) return false;
  if (zone.openClassE && !filter.showOpenClassE) return false;
  return filter.classes.includes(zone.icaoClass) && filter.types.includes(zone.type);
}
