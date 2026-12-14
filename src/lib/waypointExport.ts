import type { LatLon, WaypointExportFormat } from '../types/flyxc';

export const WAYPOINT_FORMAT_LABELS: Record<WaypointExportFormat, string> = {
  cup: 'See You (cup)',
  gpx: 'GPX waypoints',
  gpxRoute: 'GPX route',
  kml: 'KML (Google Earth)',
  tsk: 'XCSoar',
  wpt: 'FormatGEO (GpsDump wpt)',
  xctsk: 'XCTrack',
};

export interface WaypointExportResult {
  filename: string;
  mimeType: string;
  content: string;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function formatCupLat(lat: number): string {
  const hem = lat >= 0 ? 'N' : 'S';
  const abs = Math.abs(lat);
  const deg = Math.floor(abs);
  const min = (abs - deg) * 60;
  return `${pad2(deg)}${min.toFixed(3).padStart(6, '0')}${hem}`;
}

function formatCupLon(lon: number): string {
  const hem = lon >= 0 ? 'E' : 'W';
  const abs = Math.abs(lon);
  const deg = Math.floor(abs);
  const min = (abs - deg) * 60;
  return `${String(deg).padStart(3, '0')}${min.toFixed(3).padStart(6, '0')}${hem}`;
}

function formatGeoDms(val: number, posHem: string, negHem: string, degWidth: number): string {
  const hem = val >= 0 ? posHem : negHem;
  const abs = Math.abs(val);
  const deg = Math.floor(abs);
  const minFloat = (abs - deg) * 60;
  const min = Math.floor(minFloat);
  const sec = (minFloat - min) * 60;
  return `${hem} ${String(deg).padStart(degWidth, '0')} ${pad2(min)} ${sec.toFixed(2).padStart(5, '0')}`;
}

export function generateWaypointFile(
  points: LatLon[],
  format: WaypointExportFormat,
  prefix = 'FXC',
  elevations?: Array<number | null>,
): WaypointExportResult {
  const cleanPrefix = (prefix.trim() || 'FXC').replace(/[^A-Za-z0-9_-]/g, '');
  const wpts = points.map((pt, idx) => ({
    code: `${cleanPrefix}${String(idx + 1).padStart(2, '0')}`,
    name: `${cleanPrefix} Turnpoint ${idx + 1}`,
    lat: pt.lat,
    lon: pt.lon,
    alt: elevations?.[idx] ?? 0,
  }));

  switch (format) {
    case 'cup': {
      const header = 'name,code,country,lat,lon,elev,style,rwdir,rwlen,freq,desc';
      const rows = wpts.map(
        (w) =>
          `"${w.name}","${w.code}",,${formatCupLat(w.lat)},${formatCupLon(w.lon)},${w.alt}m,1,,,,"FlyXC planned waypoint"`,
      );
      return {
        filename: `${cleanPrefix.toLowerCase()}-waypoints.cup`,
        mimeType: 'text/plain;charset=utf-8',
        content: [header, ...rows].join('\r\n') + '\r\n',
      };
    }

    case 'gpx': {
      const items = wpts
        .map(
          (w) =>
            `  <wpt lat="${w.lat.toFixed(6)}" lon="${w.lon.toFixed(6)}">\n    <ele>${w.alt}</ele>\n    <name>${w.code}</name>\n    <desc>${w.name}</desc>\n  </wpt>`,
        )
        .join('\n');
      return {
        filename: `${cleanPrefix.toLowerCase()}-waypoints.gpx`,
        mimeType: 'application/gpx+xml;charset=utf-8',
        content: `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="FlyXC" xmlns="http://www.topografix.com/GPX/1/1">\n${items}\n</gpx>\n`,
      };
    }

    case 'gpxRoute': {
      const items = wpts
        .map(
          (w) =>
            `    <rtept lat="${w.lat.toFixed(6)}" lon="${w.lon.toFixed(6)}">\n      <ele>${w.alt}</ele>\n      <name>${w.code}</name>\n    </rtept>`,
        )
        .join('\n');
      return {
        filename: `${cleanPrefix.toLowerCase()}-route.gpx`,
        mimeType: 'application/gpx+xml;charset=utf-8',
        content: `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="FlyXC" xmlns="http://www.topografix.com/GPX/1/1">\n  <rte>\n    <name>FlyXC Route</name>\n${items}\n  </rte>\n</gpx>\n`,
      };
    }

    case 'kml': {
      const coords = wpts.map((w) => `${w.lon.toFixed(6)},${w.lat.toFixed(6)},${w.alt}`).join(' ');
      const placemarks = wpts
        .map(
          (w) =>
            `    <Placemark><name>${w.code}</name><Point><coordinates>${w.lon.toFixed(6)},${w.lat.toFixed(6)},${w.alt}</coordinates></Point></Placemark>`,
        )
        .join('\n');
      return {
        filename: `${cleanPrefix.toLowerCase()}-route.kml`,
        mimeType: 'application/vnd.google-earth.kml+xml;charset=utf-8',
        content: `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2">\n  <Document>\n    <name>FlyXC Route</name>\n    <Placemark>\n      <name>XC Route</name>\n      <LineString><tessellate>1</tessellate><coordinates>${coords}</coordinates></LineString>\n    </Placemark>\n${placemarks}\n  </Document>\n</kml>\n`,
      };
    }

    case 'tsk': {
      const tps = wpts
        .map((w, idx) => {
          const type = idx === 0 ? 'Start' : idx === wpts.length - 1 ? 'Finish' : 'Turn';
          return `  <Point type="${type}">\n    <Waypoint altitude="${w.alt}" comment="" id="${idx + 1}" name="${w.code}">\n      <Location latitude="${w.lat.toFixed(6)}" longitude="${w.lon.toFixed(6)}"/>\n    </Waypoint>\n    <ObservationZone radius="400" type="Cylinder"/>\n  </Point>`;
        })
        .join('\n');
      return {
        filename: `${cleanPrefix.toLowerCase()}-task.tsk`,
        mimeType: 'application/xml;charset=utf-8',
        content: `<?xml version="1.0" encoding="UTF-8"?>\n<Task type="RT">\n${tps}\n</Task>\n`,
      };
    }

    case 'wpt': {
      const rows = wpts.map(
        (w) =>
          `${w.code.padEnd(8)} ${formatGeoDms(w.lat, 'N', 'S', 2)}   ${formatGeoDms(w.lon, 'E', 'W', 3)}   ${String(w.alt).padStart(4)}  ${w.name}`,
      );
      return {
        filename: `${cleanPrefix.toLowerCase()}-waypoints.wpt`,
        mimeType: 'text/plain;charset=utf-8',
        content: ['$FormatGEO', ...rows].join('\r\n') + '\r\n',
      };
    }

    case 'xctsk': {
      const payload = {
        taskType: 'CLASSIC',
        version: 1,
        earthModel: 'WGS84',
        turnpoints: wpts.map((w, idx) => ({
          radius: 400,
          type: idx === 0 ? 'SSS' : idx === wpts.length - 1 ? 'ESS' : undefined,
          waypoint: {
            name: w.code,
            description: w.name,
            lat: Number(w.lat.toFixed(6)),
            lon: Number(w.lon.toFixed(6)),
            altSmoothed: w.alt,
          },
        })),
      };
      return {
        filename: `${cleanPrefix.toLowerCase()}-task.xctsk`,
        mimeType: 'application/json;charset=utf-8',
        content: JSON.stringify(payload, null, 2) + '\n',
      };
    }
  }
}

export function triggerFileDownload(result: WaypointExportResult): void {
  const blob = new Blob([result.content], { type: result.mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = result.filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
