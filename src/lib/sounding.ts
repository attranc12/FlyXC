import type { SoundingData, SoundingLevel } from '../types/flyxc';

const PRESSURE_LEVELS = [1000, 950, 925, 900, 850, 800, 700, 600, 500, 400, 300] as const;

function calcDewpoint(tempC: number, rhPercent: number): number {
  const rh = Math.max(1, Math.min(100, rhPercent));
  const a = 17.625;
  const b = 243.04;
  const gamma = Math.log(rh / 100) + (a * tempC) / (b + tempC);
  return Number(((b * gamma) / (a - gamma)).toFixed(1));
}

function computeThermalMetrics(surfaceElevM: number, surfaceTempC: number, surfaceDewC: number, levels: SoundingLevel[]) {
  const lclAgl = Math.max(300, Math.round(125 * Math.max(2, surfaceTempC - surfaceDewC)));
  const cloudbaseM = Math.min(5500, surfaceElevM + lclAgl);

  let thermalTopM = cloudbaseM;
  for (const lvl of levels) {
    if (lvl.altitudeM <= surfaceElevM + 100) continue;
    const parcelT = surfaceTempC - 9.8 * ((lvl.altitudeM - surfaceElevM) / 1000);
    if (parcelT <= lvl.tempC) {
      thermalTopM = Math.round(lvl.altitudeM);
      break;
    }
  }

  return {
    cloudbaseM: Math.round(cloudbaseM),
    thermalTopM: Math.round(Math.min(cloudbaseM + 150, Math.max(surfaceElevM + 400, thermalTopM))),
  };
}

export async function fetchSounding(lat: number, lon: number): Promise<SoundingData> {
  const hourlyParams: string[] = ['temperature_2m', 'relative_humidity_2m', 'dew_point_2m'];
  for (const p of PRESSURE_LEVELS) {
    hourlyParams.push(
      `temperature_${p}hPa`,
      `relative_humidity_${p}hPa`,
      `wind_speed_${p}hPa`,
      `wind_direction_${p}hPa`,
      `geopotential_height_${p}hPa`,
    );
  }

  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}` +
    `&hourly=${hourlyParams.join(',')}&forecast_days=1&timezone=auto`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  let resp: Response;
  try {
    resp = await fetch(url, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }

  if (!resp.ok) {
    throw new Error(`Open-Meteo returned HTTP ${resp.status}`);
  }
  const json = await resp.json();
  const hourly = json.hourly;
  if (!hourly || !Array.isArray(hourly.time) || hourly.time.length === 0) {
    throw new Error('Open-Meteo response did not contain hourly sounding levels.');
  }

  const surfaceElevM = Number.isFinite(Number(json.elevation)) ? Math.round(Number(json.elevation)) : 0;
  const hourIdx = Math.min(hourly.time.length - 1, Math.max(0, new Date().getHours()));
  const surfaceTempC = Number(hourly.temperature_2m?.[hourIdx]);
  if (!Number.isFinite(surfaceTempC)) {
    throw new Error('Missing surface temperature from Open-Meteo.');
  }
  const surfaceDewpointC = Number.isFinite(Number(hourly.dew_point_2m?.[hourIdx]))
    ? Number(hourly.dew_point_2m[hourIdx])
    : calcDewpoint(surfaceTempC, Number(hourly.relative_humidity_2m?.[hourIdx] ?? 50));

  const levels: SoundingLevel[] = [];
  for (const p of PRESSURE_LEVELS) {
    const t = hourly[`temperature_${p}hPa`]?.[hourIdx];
    const rh = hourly[`relative_humidity_${p}hPa`]?.[hourIdx];
    const ws = hourly[`wind_speed_${p}hPa`]?.[hourIdx];
    const wd = hourly[`wind_direction_${p}hPa`]?.[hourIdx];
    const gh = hourly[`geopotential_height_${p}hPa`]?.[hourIdx];
    if (t == null || gh == null) continue;
    levels.push({
      pressureHpa: p,
      altitudeM: Math.round(Number(gh)),
      tempC: Number(Number(t).toFixed(1)),
      dewpointC: calcDewpoint(Number(t), Number(rh ?? 50)),
      windSpeedKmh: Math.round(Number(ws ?? 0)),
      windDirDeg: Math.round(Number(wd ?? 0)),
    });
  }

  if (levels.length < 3) {
    throw new Error('Insufficient atmospheric pressure levels returned by Open-Meteo.');
  }
  levels.sort((a, b) => a.altitudeM - b.altitudeM);

  const { cloudbaseM, thermalTopM } = computeThermalMetrics(surfaceElevM, surfaceTempC, surfaceDewpointC, levels);
  return {
    lat,
    lon,
    locationLabel: `${lat.toFixed(3)}°, ${lon.toFixed(3)}°`,
    fetchedAtIso: hourly.time[hourIdx] ?? new Date().toISOString(),
    source: 'open-meteo',
    surfaceTempC: Number(surfaceTempC.toFixed(1)),
    surfaceDewpointC: Number(surfaceDewpointC.toFixed(1)),
    cloudbaseM,
    thermalTopM,
    levels,
  };
}
