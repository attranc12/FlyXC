import type { StyleSpecification } from 'maplibre-gl';
import type { MapStyleId, SkywaysConfig, SkywaysLayer } from '../types/flyxc';

export function getSkywaysMaxZoom(layer: SkywaysLayer): number {
  return layer === 'skyways' ? 13 : 12;
}

export function getSkywaysLayerKey(skyways: Pick<SkywaysConfig, 'layer' | 'month' | 'timeOfDay'>): string {
  return `${skyways.layer}_${skyways.month}_${skyways.timeOfDay}`;
}

export function getSkywaysSrcHost(hostname: string): string {
  const trimmed = hostname.trim();
  if (!trimmed || /^\d+\.\d+\.\d+\.\d+$/.test(trimmed) || trimmed === '::1' || trimmed === '[::1]') {
    return 'localhost';
  }
  return trimmed;
}

export function buildSkywaysTileTemplate(
  skyways: Pick<SkywaysConfig, 'layer' | 'month' | 'timeOfDay'>,
  hostname: string,
): string {
  const key = getSkywaysLayerKey(skyways);
  const src = encodeURIComponent(getSkywaysSrcHost(hostname));
  return `https://thermal.kk7.ch/tiles/${key}/{z}/{x}/{y}.png?src=${src}`;
}

export interface MapStyleOption {
  id: MapStyleId;
  label: string;
  shortLabel: string;
  group: 'base' | 'topo';
  attribution: string;
}

export const MAP_STYLE_OPTIONS: MapStyleOption[] = [
  {
    id: 'terrain',
    label: 'Terrain',
    shortLabel: 'Terrain',
    group: 'base',
    attribution: '© Esri, HERE, Garmin, © OpenStreetMap contributors',
  },
  {
    id: 'satellite',
    label: 'Satellite',
    shortLabel: 'Satellite',
    group: 'base',
    attribution: '© Esri, Maxar, Earthstar Geographics',
  },
  {
    id: 'roadmap',
    label: 'Roadmap',
    shortLabel: 'Roadmap',
    group: 'base',
    attribution: '© OpenStreetMap contributors',
  },
  {
    id: 'hybrid',
    label: 'Hybrid',
    shortLabel: 'Hybrid',
    group: 'base',
    attribution: '© Esri, © Carto, © OpenStreetMap contributors',
  },
  {
    id: 'topo.otm',
    label: 'OpenTopoMap',
    shortLabel: 'OpenTopoMap',
    group: 'topo',
    attribution: '© OpenTopoMap (CC-BY-SA)',
  },
  {
    id: 'topo.fr',
    label: 'France (IGN)',
    shortLabel: 'France',
    group: 'topo',
    attribution: '© IGN-F / Géoportail',
  },
  {
    id: 'topo.fr.oaci',
    label: 'OACI (France)',
    shortLabel: 'OACI (FR)',
    group: 'topo',
    attribution: '© IGN-F / SIA',
  },
  {
    id: 'topo.es',
    label: 'Spain (IGN)',
    shortLabel: 'Spain',
    group: 'topo',
    attribution: '© Instituto Geográfico Nacional',
  },
];

export const TERRARIUM_DEM_URL =
  'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';

export function buildMapStyle(styleId: MapStyleId, view3d: boolean, exaggeration: number, sunEnabled: boolean): StyleSpecification {
  const sources: StyleSpecification['sources'] = {
    'terrarium-dem': {
      type: 'raster-dem',
      tiles: [TERRARIUM_DEM_URL],
      encoding: 'terrarium',
      tileSize: 256,
      maxzoom: 14,
    },
  };

  const layers: StyleSpecification['layers'] = [];

  if (styleId === 'terrain') {
    sources['base-tiles'] = {
      type: 'raster',
      tiles: [
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}',
      ],
      tileSize: 256,
      maxzoom: 18,
      attribution: '© Esri, HERE, Garmin, © OpenStreetMap contributors',
    };
    layers.push({
      id: 'base-layer',
      type: 'raster',
      source: 'base-tiles',
    });
    sources['terrarium-hillshade-dem'] = {
      type: 'raster-dem',
      tiles: [TERRARIUM_DEM_URL],
      encoding: 'terrarium',
      tileSize: 256,
      maxzoom: 14,
    };
    layers.push({
      id: 'terrain-hillshade',
      type: 'hillshade',
      source: 'terrarium-hillshade-dem',
      paint: {
        'hillshade-exaggeration': view3d ? 0.35 : 0.18,
        'hillshade-illumination-direction': sunEnabled ? 235 : 315,
        'hillshade-shadow-color': '#4f6256',
        'hillshade-highlight-color': '#ffffff',
      },
    });
  } else if (styleId === 'topo.otm') {
    sources['base-tiles'] = {
      type: 'raster',
      tiles: [
        'https://a.tile.opentopomap.org/{z}/{x}/{y}.png',
        'https://b.tile.opentopomap.org/{z}/{x}/{y}.png',
        'https://c.tile.opentopomap.org/{z}/{x}/{y}.png',
      ],
      tileSize: 256,
      maxzoom: 17,
      attribution: '© OpenTopoMap (CC-BY-SA), © OpenStreetMap contributors',
    };
    layers.push({
      id: 'base-layer',
      type: 'raster',
      source: 'base-tiles',
    });
  } else if (styleId === 'satellite' || styleId === 'hybrid') {
    sources['base-tiles'] = {
      type: 'raster',
      tiles: [
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      ],
      tileSize: 256,
      maxzoom: 18,
      attribution: '© Esri, Maxar, Earthstar Geographics',
    };
    layers.push({
      id: 'base-layer',
      type: 'raster',
      source: 'base-tiles',
    });
    if (styleId === 'hybrid') {
      sources['hybrid-labels'] = {
        type: 'raster',
        tiles: [
          'https://a.basemaps.cartocdn.com/rastertiles/voyager_only_labels/{z}/{x}/{y}.png',
          'https://b.basemaps.cartocdn.com/rastertiles/voyager_only_labels/{z}/{x}/{y}.png',
        ],
        tileSize: 256,
        maxzoom: 18,
      };
      layers.push({
        id: 'hybrid-labels-layer',
        type: 'raster',
        source: 'hybrid-labels',
      });
    }
  } else if (styleId === 'roadmap') {
    sources['base-tiles'] = {
      type: 'raster',
      tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
      tileSize: 256,
      maxzoom: 19,
      attribution: '© OpenStreetMap contributors',
    };
    layers.push({
      id: 'base-layer',
      type: 'raster',
      source: 'base-tiles',
    });
  } else if (styleId === 'topo.fr') {
    sources['base-tiles'] = {
      type: 'raster',
      tiles: [
        'https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2&STYLE=normal&FORMAT=image/png&TILEMATRIXSET=PM&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}',
      ],
      tileSize: 256,
      maxzoom: 18,
      attribution: '© IGN-F / Géoportail',
    };
    layers.push({
      id: 'base-layer',
      type: 'raster',
      source: 'base-tiles',
    });
  } else if (styleId === 'topo.fr.oaci') {
    sources['base-tiles'] = {
      type: 'raster',
      tiles: [
        'https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=GEOGRAPHICALGRIDSYSTEMS.MAPS.SCAN-OACI&STYLE=normal&FORMAT=image/jpeg&TILEMATRIXSET=PM&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}',
      ],
      tileSize: 256,
      maxzoom: 12,
      attribution: '© IGN-F / SIA',
    };
    layers.push({
      id: 'base-layer',
      type: 'raster',
      source: 'base-tiles',
    });
  } else if (styleId === 'topo.es') {
    sources['base-tiles'] = {
      type: 'raster',
      tiles: [
        'https://www.ign.es/wmts/mapa-raster?layer=MTN&style=default&tilematrixset=GoogleMapsCompatible&Service=WMTS&Request=GetTile&Version=1.0.0&Format=image/jpeg&TileMatrix={z}&TileCol={x}&TileRow={y}',
      ],
      tileSize: 256,
      maxzoom: 17,
      attribution: '© Instituto Geográfico Nacional',
    };
    layers.push({
      id: 'base-layer',
      type: 'raster',
      source: 'base-tiles',
    });
  }

  const style: StyleSpecification = {
    version: 8,
    sources,
    layers,
  };

  if (view3d) {
    style.terrain = {
      source: 'terrarium-dem',
      exaggeration,
    };
    style.sky = {
      'sky-color': sunEnabled ? '#7ec0f5' : '#9ab4cc',
      'horizon-color': sunEnabled ? '#e8f1fa' : '#d6dfe8',
      'fog-color': sunEnabled ? '#dfeaf5' : '#cfd9e3',
      'sky-horizon-blend': 0.5,
      'horizon-fog-blend': 0.7,
      'fog-ground-blend': 0.25,
    };
  }

  return style;
}
