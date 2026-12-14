import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  ActiveModal,
  AirspaceConfig,
  AirspaceFilter,
  AirspaceZone,
  ChartYAxis,
  FlightTrack,
  LatLon,
  LeagueCode,
  LivePilot,
  MapStyleId,
  SkywaysConfig,
  TrackerNetwork,
  Units,
  XCScore,
} from './types/flyxc';
import { ALL_TRACKER_NETWORKS } from './data/liveTracks';
import { parseAirspaceFile } from './lib/airspaceParser';
import {
  DA_TEH_FALLBACK,
  decodePolyline,
  encodePolyline,
} from './lib/geo';
import type { PlaceSuggestion } from './lib/geocoder';
import {
  FREE_FLIGHT_FILTER,
  FULL_VFR_FILTER,
  loadAirspaceFilter,
  loadAirspaceUse3d,
  loadLeague,
  loadLockPilot,
  loadSavedLocation,
  loadUnits,
  parseInitialUrlState,
  saveAirspaceFilter,
  saveAirspaceUse3d,
  saveLeague,
  saveLocation,
  saveLockPilot,
  saveUnits,
  syncUrlParams,
} from './lib/storage';
import { enrichTrackGroundElevations, parseTrackFile } from './lib/trackParser';
import { scorePoints, totalRouteDistanceKm } from './lib/xcScorer';
import { MapView, type FlyToRequest, type ViewportBounds } from './components/MapView';
import { Sidebar } from './components/Sidebar';
import { TrackChart } from './components/TrackChart';
import { PreferencesModal } from './components/modals/PreferencesModal';
import { AirspaceModal } from './components/modals/AirspaceModal';
import { LiveModal } from './components/modals/LiveModal';
import { LiveSettingsModal } from './components/modals/LiveSettingsModal';
import { TrackModal } from './components/modals/TrackModal';
import { WaypointModal } from './components/modals/WaypointModal';
import { ShareModal } from './components/modals/ShareModal';
import { SoundingModal } from './components/modals/SoundingModal';
import { AboutModal, SupportModal } from './components/modals/AboutSupportModals';

export const App: React.FC = () => {
  const initialUrl = useMemo(() => parseInitialUrlState(), []);
  const initialRoutePoints = useMemo<LatLon[]>(
    () => (initialUrl.encodedRoute ? decodePolyline(initialUrl.encodedRoute) : []),
    [initialUrl.encodedRoute],
  );
  const initialRouteBounds = useMemo<ViewportBounds | null>(() => {
    if (initialRoutePoints.length < 2) return null;
    let minLat = Infinity;
    let maxLat = -Infinity;
    let minLon = Infinity;
    let maxLon = -Infinity;
    for (const p of initialRoutePoints) {
      if (p.lat < minLat) minLat = p.lat;
      if (p.lat > maxLat) maxLat = p.lat;
      if (p.lon < minLon) minLon = p.lon;
      if (p.lon > maxLon) maxLon = p.lon;
    }
    return [minLon, minLat, maxLon, maxLat];
  }, [initialRoutePoints]);
  const initialCenter = useMemo<LatLon>(() => {
    if (initialUrl.lat !== null && initialUrl.lon !== null) {
      return { lat: initialUrl.lat, lon: initialUrl.lon };
    }
    if (initialRouteBounds) {
      return {
        lat: (initialRouteBounds[1] + initialRouteBounds[3]) / 2,
        lon: (initialRouteBounds[0] + initialRouteBounds[2]) / 2,
      };
    }
    return loadSavedLocation() ?? DA_TEH_FALLBACK;
  }, [initialUrl, initialRouteBounds]);
  const initialZoom = initialUrl.zoom ?? 11.5;

  // Shell & Map state
  const [sidebarOpen, setSidebarOpen] = useState(() => window.innerWidth >= 992);
  const [mapStyle, setMapStyle] = useState<MapStyleId>('terrain');
  const [view3d, setView3d] = useState<boolean>(initialUrl.view3d);
  const [exaggeration, setExaggeration] = useState<number>(1.4);
  const [sunEnabled, setSunEnabled] = useState<boolean>(true);
  const [mapCenter, setMapCenter] = useState<LatLon>(initialCenter);
  const [mapZoom, setMapZoom] = useState<number>(initialZoom);
  const [viewportBounds, setViewportBounds] = useState<ViewportBounds | null>(null);
  const [flyToRequest, setFlyToRequest] = useState<FlyToRequest | null>(() =>
    initialRouteBounds && initialUrl.lat === null && initialUrl.lon === null
      ? {
          lat: (initialRouteBounds[1] + initialRouteBounds[3]) / 2,
          lon: (initialRouteBounds[0] + initialRouteBounds[2]) / 2,
          bounds: initialRouteBounds,
          nonce: 0,
        }
      : null,
  );
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [requestingLocation, setRequestingLocation] = useState<boolean>(false);
  const [geoErrorDialog, setGeoErrorDialog] = useState<boolean>(false);

  // Preferences
  const [units, setUnits] = useState<Units>(() => loadUnits());
  const [league, setLeague] = useState<LeagueCode>(() => loadLeague());

  // Overlays
  const [skyways, setSkyways] = useState<SkywaysConfig>({
    show: false,
    layer: 'skyways',
    month: 'all',
    timeOfDay: 'all',
    opacity: 100,
  });

  const [airspace, setAirspace] = useState<AirspaceConfig>(() => ({
    show: false,
    maxAltitudeM: 3000,
    opacity: 35,
    use3d: loadAirspaceUse3d(),
    filter: loadAirspaceFilter(),
  }));
  const [airspaceZones, setAirspaceZones] = useState<AirspaceZone[]>([]);

  // Live Tracking (empty in pure client-side SPA without a backend feed)
  const [allLivePilots] = useState<LivePilot[]>([]);
  const [liveDisplayLabels, setLiveDisplayLabels] = useState<boolean>(true);
  const [liveHistorySec, setLiveHistorySec] = useState<number>(43200); // 12h default matching flyxc.app
  const [enabledNetworks, setEnabledNetworks] = useState<TrackerNetwork[]>(ALL_TRACKER_NETWORKS);
  const [selectedLivePilotId, setSelectedLivePilotId] = useState<string | null>(null);

  // Loaded Tracks
  const [tracks, setTracks] = useState<FlightTrack[]>([]);
  const [activeTrackId, setActiveTrackId] = useState<string | null>(null);
  const [currentTimeSec, setCurrentTimeSec] = useState<number>(0);
  const [chartYAxis, setChartYAxis] = useState<ChartYAxis>('altitude');
  const [trackDisplayLabels, setTrackDisplayLabels] = useState<boolean>(false);
  const [lockOnPilot, setLockOnPilot] = useState<boolean>(() => loadLockPilot());
  const [playing, setPlaying] = useState<boolean>(false);
  const [playSpeed, setPlaySpeed] = useState<number>(15);

  // XC Planning
  const [plannerEnabled, setPlannerEnabled] = useState<boolean>(() => Boolean(initialUrl.encodedRoute));
  const [routePoints, setRoutePoints] = useState<LatLon[]>(() => initialRoutePoints);
  const [previewRoutePoints, setPreviewRoutePoints] = useState<LatLon[] | null>(null);
  const [plannerSpeedKmh, setPlannerSpeedKmh] = useState<number>(initialUrl.speedKmh);
  const [isFreeDrawing, setIsFreeDrawing] = useState<boolean>(false);
  const [scoringTrack, setScoringTrack] = useState<boolean>(false);
  const [routeScore, setRouteScore] = useState<XCScore | null>(null);

  const makeDefaultRouteInView = useCallback(
    (center: LatLon, zoom: number, bounds: ViewportBounds | null): LatLon[] => {
      const spanLon =
        bounds && bounds[2] > bounds[0]
          ? bounds[2] - bounds[0]
          : Math.max(0.04, 360 / Math.pow(2, zoom));
      const offset = spanLon / 5;
      return [
        { lat: center.lat, lon: center.lon - offset },
        { lat: center.lat, lon: center.lon + offset },
      ];
    },
    [],
  );

  // Active modal & Toast
  const [activeModal, setActiveModal] = useState<ActiveModal>(null);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3500);
  }, []);

  // Web Worker for scoring large tracks asynchronously
  const workerRef = useRef<Worker | null>(null);
  const workerReqIdRef = useRef(0);

  useEffect(() => {
    try {
      workerRef.current = new Worker(new URL('./workers/xcScorer.worker.ts', import.meta.url), {
        type: 'module',
      });
    } catch {
      workerRef.current = null;
    }
    return () => {
      workerRef.current?.terminate();
      workerRef.current = null;
    };
  }, []);

  // Attempt browser geolocation once on startup if no URL coords, no URL route, & no saved location; silently fall back to Da Teh, Viet Nam
  useEffect(() => {
    if (initialUrl.lat !== null || initialRouteBounds !== null || loadSavedLocation() !== null) return;
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const next = { lat: pos.coords.latitude, lon: pos.coords.longitude };
        saveLocation(next);
        setMapCenter(next);
        setFlyToRequest({ lat: next.lat, lon: next.lon, zoom: 11.5, nonce: Date.now() });
      },
      () => {
        // Silent fallback to Da Teh, Viet Nam on initial load
      },
      { timeout: 4000, maximumAge: 600000 },
    );
  }, [initialUrl.lat]);

  // Filtered live pilots by history window & tracker network
  const visibleLivePilots = useMemo(() => {
    const nowSec = Math.floor(Date.now() / 1000);
    const cutoff = nowSec - liveHistorySec;
    return allLivePilots.filter(
      (p) => enabledNetworks.includes(p.tracker) && (p.isEmergency || p.timeSec >= cutoff),
    );
  }, [allLivePilots, liveHistorySec, enabledNetworks]);

  const liveHasEmergency = useMemo(
    () => visibleLivePilots.some((p) => p.isEmergency),
    [visibleLivePilots],
  );

  // Sync URL params when view3d / league / speed / route change
  useEffect(() => {
    const encoded = plannerEnabled && routePoints.length >= 2 ? encodePolyline(routePoints) : null;
    syncUrlParams({
      '3d': view3d ? true : null,
      p: encoded,
      l: league !== 'xc' ? league : null,
      s: plannerEnabled && plannerSpeedKmh !== 20 ? String(plannerSpeedKmh) : null,
    });
  }, [view3d, plannerEnabled, routePoints, league, plannerSpeedKmh]);

  // Initialize default 2-point route across viewport when XC planning turns on with empty route
  useEffect(() => {
    if (plannerEnabled && !view3d && routePoints.length < 2) {
      setRoutePoints(makeDefaultRouteInView(mapCenter, mapZoom, viewportBounds));
    }
  }, [plannerEnabled, view3d, routePoints.length, mapCenter, mapZoom, viewportBounds, makeDefaultRouteInView]);

  // Score XC planning route live (including 60fps drag preview!)
  const displayedRoutePoints = previewRoutePoints ?? routePoints;

  useEffect(() => {
    if (!plannerEnabled || displayedRoutePoints.length < 2) {
      setRouteScore(null);
      return;
    }
    setRouteScore(scorePoints(displayedRoutePoints, league));
  }, [plannerEnabled, displayedRoutePoints, league]);

  const routeTotalKm = useMemo(() => totalRouteDistanceKm(displayedRoutePoints), [displayedRoutePoints]);

  // Track playback animation loop
  const activeTrack = useMemo(
    () => tracks.find((t) => t.id === activeTrackId) ?? null,
    [tracks, activeTrackId],
  );

  useEffect(() => {
    if (!playing || !activeTrack) return;
    let lastTs = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const dtSec = (now - lastTs) / 1000;
      lastTs = now;
      setCurrentTimeSec((prev) => {
        const next = prev + dtSec * playSpeed;
        if (next >= activeTrack.maxTimeSec) {
          setPlaying(false);
          return activeTrack.maxTimeSec;
        }
        return next;
      });
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [playing, activeTrack, playSpeed]);

  // Track fullscreen change
  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Handlers
  const handleUploadFiles = useCallback(
    async (files: File[]) => {
      const loaded: FlightTrack[] = [];
      let failed = 0;
      for (let i = 0; i < files.length; i++) {
        try {
          const track = await parseTrackFile(files[i], tracks.length + loaded.length);
          loaded.push(track);
        } catch (err) {
          failed++;
          showToast(err instanceof Error ? err.message : `Failed to parse ${files[i].name}`);
        }
      }
      if (loaded.length > 0) {
        setTracks((prev) => [...prev, ...loaded]);
        const primary = loaded[0];
        setActiveTrackId(primary.id);
        setSelectedLivePilotId(null);
        setCurrentTimeSec(primary.minTimeSec);
        setPlaying(false);

        // Fit map to uploaded track bounds
        let minLat = Infinity;
        let maxLat = -Infinity;
        let minLon = Infinity;
        let maxLon = -Infinity;
        for (const f of primary.fixes) {
          if (f.lat < minLat) minLat = f.lat;
          if (f.lat > maxLat) maxLat = f.lat;
          if (f.lon < minLon) minLon = f.lon;
          if (f.lon > maxLon) maxLon = f.lon;
        }
        setFlyToRequest({
          lat: (minLat + maxLat) / 2,
          lon: (minLon + maxLon) / 2,
          bounds: [minLon, minLat, maxLon, maxLat],
          nonce: Date.now(),
        });
        showToast(
          loaded.length === 1
            ? `Loaded "${primary.name}" (${primary.fixes.length} fixes)`
            : `Loaded ${loaded.length} flight tracks`,
        );

        // Asynchronously enrich uploaded tracks with real Open-Meteo Copernicus DEM ground elevations
        for (const trk of loaded) {
          enrichTrackGroundElevations(trk).then((enriched) => {
            setTracks((prev) => prev.map((item) => (item.id === enriched.id ? enriched : item)));
          });
        }
      } else if (failed > 0) {
        // toast already shown
      }
    },
    [tracks.length, showToast],
  );

  const handleUploadAirspaceFiles = useCallback(
    async (files: File[]) => {
      const imported: AirspaceZone[] = [];
      for (const file of files) {
        try {
          const zones = await parseAirspaceFile(file);
          imported.push(...zones);
        } catch (err) {
          showToast(err instanceof Error ? err.message : `Failed to parse ${file.name}`);
        }
      }
      if (imported.length > 0) {
        setAirspaceZones((prev) => [...prev, ...imported]);
        setAirspace((prev) => {
          const nextClasses = [...prev.filter.classes];
          const nextTypes = [...prev.filter.types];
          let minFloorM = Infinity;
          for (const z of imported) {
            if (!nextClasses.includes(z.icaoClass)) nextClasses.push(z.icaoClass);
            if (!nextTypes.includes(z.type)) nextTypes.push(z.type);
            if (z.floorM < minFloorM) minFloorM = z.floorM;
          }
          const nextFilter: AirspaceFilter = {
            ...prev.filter,
            classes: nextClasses,
            types: nextTypes,
          };
          saveAirspaceFilter(nextFilter);
          return {
            ...prev,
            show: true,
            maxAltitudeM: minFloorM > prev.maxAltitudeM ? Math.ceil(minFloorM / 500) * 500 : prev.maxAltitudeM,
            filter: nextFilter,
          };
        });

        let minLat = Infinity;
        let maxLat = -Infinity;
        let minLon = Infinity;
        let maxLon = -Infinity;
        for (const z of imported) {
          for (const [lon, lat] of z.coordinates) {
            if (lat < minLat) minLat = lat;
            if (lat > maxLat) maxLat = lat;
            if (lon < minLon) minLon = lon;
            if (lon > maxLon) maxLon = lon;
          }
        }
        if (Number.isFinite(minLat) && Number.isFinite(minLon)) {
          setFlyToRequest({
            lat: (minLat + maxLat) / 2,
            lon: (minLon + maxLon) / 2,
            bounds: [minLon, minLat, maxLon, maxLat],
            nonce: Date.now(),
          });
        }
        showToast(`Imported ${imported.length} airspace zone${imported.length === 1 ? '' : 's'}`);
      } else {
        showToast('No airspace zones found in the selected file.');
      }
    },
    [showToast],
  );

  const handleDropMapFiles = useCallback(
    (files: File[]) => {
      const airspaceFiles: File[] = [];
      const trackFiles: File[] = [];
      for (const f of files) {
        const ext = f.name.split('.').pop()?.toLowerCase() ?? '';
        if (ext === 'txt' || ext === 'openair' || ext === 'geojson' || ext === 'json') {
          airspaceFiles.push(f);
        } else {
          trackFiles.push(f);
        }
      }
      if (trackFiles.length > 0) void handleUploadFiles(trackFiles);
      if (airspaceFiles.length > 0) void handleUploadAirspaceFiles(airspaceFiles);
    },
    [handleUploadFiles, handleUploadAirspaceFiles],
  );

  const handleScoreActiveTrack = useCallback(() => {
    if (!activeTrack) return;
    setScoringTrack(true);
    const pts = activeTrack.fixes.map((f) => ({ lat: f.lat, lon: f.lon }));

    const applyResult = (score: XCScore | null) => {
      setScoringTrack(false);
      if (!score || score.path.length < 2) {
        showToast('Could not compute XC score for this track.');
        return;
      }
      setRoutePoints(score.path);
      const durSec = Math.max(60, activeTrack.maxTimeSec - activeTrack.minTimeSec);
      const avgSpeed = Math.max(8, Math.min(100, Number(((score.lengthKm / durSec) * 3600).toFixed(1))));
      setPlannerSpeedKmh(avgSpeed);
      showToast(`${score.label}: ${score.lengthKm.toFixed(1)} km (${score.score.toFixed(1)} pts)`);
    };

    if (workerRef.current) {
      const reqId = ++workerReqIdRef.current;
      const worker = workerRef.current;
      const onMsg = (ev: MessageEvent<{ id: number; score: XCScore | null; error?: string }>) => {
        if (ev.data.id !== reqId) return;
        worker.removeEventListener('message', onMsg);
        if (ev.data.error) {
          setScoringTrack(false);
          showToast(`Scoring failed: ${ev.data.error}`);
        } else {
          applyResult(ev.data.score);
        }
      };
      worker.addEventListener('message', onMsg);
      worker.postMessage({ id: reqId, points: pts, league });
    } else {
      applyResult(scorePoints(pts, league));
    }
  }, [activeTrack, league, showToast]);

  const handleCenterOnLocation = useCallback(() => {
    if (!navigator.geolocation) {
      setGeoErrorDialog(true);
      setFlyToRequest({ lat: DA_TEH_FALLBACK.lat, lon: DA_TEH_FALLBACK.lon, zoom: 12, nonce: Date.now() });
      return;
    }
    setRequestingLocation(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setRequestingLocation(false);
        const next = { lat: pos.coords.latitude, lon: pos.coords.longitude };
        saveLocation(next);
        setFlyToRequest({ lat: next.lat, lon: next.lon, zoom: 12, nonce: Date.now() });
        showToast('Centered on your current location');
      },
      () => {
        setRequestingLocation(false);
        setGeoErrorDialog(true);
        setFlyToRequest({ lat: DA_TEH_FALLBACK.lat, lon: DA_TEH_FALLBACK.lon, zoom: 12, nonce: Date.now() });
      },
      { timeout: 6000 },
    );
  }, [showToast]);

  const handleSelectPlace = useCallback(
    (place: PlaceSuggestion) => {
      setFlyToRequest({ lat: place.lat, lon: place.lon, zoom: place.zoom ?? 12, nonce: Date.now() });
      showToast(`Navigated to ${place.name}`);
    },
    [showToast],
  );

  const handleToggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else {
      document.documentElement.requestFullscreen().catch(() => {});
    }
  }, []);

  const handleChangeUnits = useCallback((patch: Partial<Units>) => {
    setUnits((prev) => {
      const next = { ...prev, ...patch };
      saveUnits(next);
      return next;
    });
  }, []);

  const handleChangeLeague = useCallback((code: LeagueCode) => {
    setLeague(code);
    saveLeague(code);
  }, []);

  const handleChangeAirspaceFilter = useCallback((nextFilter: AirspaceFilter) => {
    saveAirspaceFilter(nextFilter);
    setAirspace((prev) => ({ ...prev, filter: nextFilter }));
  }, []);

  const handleSelectAirspacePreset = useCallback((preset: 'free-flight' | 'full-vfr') => {
    const base = preset === 'free-flight' ? FREE_FLIGHT_FILTER : FULL_VFR_FILTER;
    const nextFilter: AirspaceFilter = {
      classes: [...base.classes],
      types: [...base.types],
      showOpenClassE: base.showOpenClassE,
    };
    saveAirspaceFilter(nextFilter);
    setAirspace((prev) => ({ ...prev, filter: nextFilter }));
  }, []);

  const selectedLivePilot = useMemo(
    () => visibleLivePilots.find((p) => p.id === selectedLivePilotId) ?? null,
    [visibleLivePilots, selectedLivePilotId],
  );

  return (
    <div className="fxc-shell">
      <Sidebar
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        view3d={view3d}
        onToggle3d={() => {
          setView3d((v) => {
            const next = !v;
            if (next) setIsFreeDrawing(false);
            return next;
          });
        }}
        exaggeration={exaggeration}
        onChangeExaggeration={setExaggeration}
        sunEnabled={sunEnabled}
        onToggleSun={() => setSunEnabled((s) => !s)}
        onSelectPlace={handleSelectPlace}
        numTracks={tracks.length}
        trackDisplayLabels={trackDisplayLabels}
        lockOnPilot={lockOnPilot}
        onOpenTracksModal={() => setActiveModal('tracks')}
        onUploadFiles={handleUploadFiles}
        onToggleTrackLabels={() => setTrackDisplayLabels((v) => !v)}
        onToggleLockOnPilot={() =>
          setLockOnPilot((v) => {
            const next = !v;
            saveLockPilot(next);
            return next;
          })
        }
        liveCount={visibleLivePilots.length}
        liveHasEmergency={liveHasEmergency}
        liveDisplayLabels={liveDisplayLabels}
        liveHistorySec={liveHistorySec}
        onOpenLiveModal={() => setActiveModal('live')}
        onOpenLiveSettings={() => setActiveModal('live-settings')}
        onToggleLiveLabels={() => setLiveDisplayLabels((v) => !v)}
        onChangeLiveHistory={setLiveHistorySec}
        plannerEnabled={plannerEnabled}
        onTogglePlanner={() => {
          setPlannerEnabled((p) => {
            const next = !p;
            if (!next) {
              setIsFreeDrawing(false);
              setPreviewRoutePoints(null);
            } else {
              // If no route yet or all existing waypoints are outside the current viewport, place a fresh route in view
              const anyInView =
                viewportBounds &&
                routePoints.some(
                  (pt) =>
                    pt.lon >= viewportBounds[0] &&
                    pt.lon <= viewportBounds[2] &&
                    pt.lat >= viewportBounds[1] &&
                    pt.lat <= viewportBounds[3],
                );
              if (routePoints.length < 2 || (viewportBounds && !anyInView)) {
                setRoutePoints(makeDefaultRouteInView(mapCenter, mapZoom, viewportBounds));
              }
            }
            return next;
          });
        }}
        skyways={skyways}
        onUpdateSkyways={(patch) => setSkyways((prev) => ({ ...prev, ...patch }))}
        airspace={airspace}
        airspaceCount={airspaceZones.length}
        onUpdateAirspace={(patch) => {
          if (patch.use3d !== undefined) saveAirspaceUse3d(patch.use3d);
          setAirspace((prev) => ({ ...prev, ...patch }));
        }}
        onSelectAirspacePreset={handleSelectAirspacePreset}
        onOpenAirspaceModal={() => setActiveModal('airspace')}
        onUploadAirspaceFiles={handleUploadAirspaceFiles}
        isFullscreen={isFullscreen}
        onToggleFullscreen={handleToggleFullscreen}
        requestingLocation={requestingLocation}
        onCenterOnLocation={handleCenterOnLocation}
        onOpenSounding={() => setActiveModal('sounding')}
        onOpenPreferences={() => setActiveModal('preferences')}
        onOpenAbout={() => setActiveModal('about')}
        onOpenSupport={() => setActiveModal('support')}
        units={units}
      />

      <main className="fxc-main">
        <MapView
          initialCenter={initialCenter}
          initialZoom={initialZoom}
          mapStyle={mapStyle}
          onChangeMapStyle={setMapStyle}
          view3d={view3d}
          exaggeration={exaggeration}
          sunEnabled={sunEnabled}
          sidebarOpen={sidebarOpen}
          onOpenSidebar={() => setSidebarOpen(true)}
          units={units}
          league={league}
          skyways={skyways}
          airspace={airspace}
          airspaceZones={airspaceZones}
          livePilots={visibleLivePilots}
          liveDisplayLabels={liveDisplayLabels}
          selectedLivePilotId={selectedLivePilotId}
          onSelectLivePilot={(id) => {
            setSelectedLivePilotId(id);
            if (id) {
              const p = visibleLivePilots.find((x) => x.id === id);
              if (p && tracks.length === 0) setCurrentTimeSec(p.timeSec);
            }
          }}
          tracks={tracks}
          activeTrackId={activeTrackId}
          currentTimeSec={currentTimeSec}
          trackDisplayLabels={trackDisplayLabels}
          lockOnPilot={lockOnPilot}
          onOpenTrackOrLiveModal={() => setActiveModal(tracks.length > 0 ? 'tracks' : 'live')}
          onOpenPreferences={() => setActiveModal('preferences')}
          plannerEnabled={plannerEnabled}
          routePoints={routePoints}
          routeScore={routeScore}
          routeTotalKm={routeTotalKm}
          plannerSpeedKmh={plannerSpeedKmh}
          isFreeDrawing={isFreeDrawing}
          scoringTrack={scoringTrack}
          onChangeRoutePoints={(pts) => {
            setRoutePoints(pts);
            setPreviewRoutePoints(null);
            setIsFreeDrawing(false);
          }}
          onPreviewRoutePoints={setPreviewRoutePoints}
          onCancelFreeDraw={() => setIsFreeDrawing(false)}
          onClosePlanner={() => {
            setPlannerEnabled(false);
            setIsFreeDrawing(false);
            setPreviewRoutePoints(null);
          }}
          onChangePlannerSpeed={setPlannerSpeedKmh}
          onToggleFreeDraw={() => setIsFreeDrawing((d) => !d)}
          onCloseFlight={() => {
            if (routePoints.length >= 2) {
              const first = routePoints[0];
              const last = routePoints[routePoints.length - 1];
              if (Math.abs(first.lat - last.lat) > 1e-5 || Math.abs(first.lon - last.lon) > 1e-5) {
                setRoutePoints([...routePoints, { ...first }]);
              } else {
                showToast('Flight is already closed');
              }
            }
          }}
          onShareRoute={() => setActiveModal('share')}
          onDownloadWaypoints={() => setActiveModal('waypoint')}
          onResetRoute={() => {
            setPreviewRoutePoints(null);
            setRoutePoints(makeDefaultRouteInView(mapCenter, mapZoom, viewportBounds));
            setIsFreeDrawing(false);
          }}
          onScoreTrack={handleScoreActiveTrack}
          flyToRequest={flyToRequest}
          onCenterChange={(c, z, bounds) => {
            setMapCenter(c);
            setMapZoom(z);
            if (bounds) setViewportBounds(bounds);
          }}
          onDropFiles={handleDropMapFiles}
        />

        {(tracks.length > 0 || selectedLivePilot) && (
          <TrackChart
            tracks={tracks}
            activeTrackId={activeTrackId}
            selectedLivePilot={selectedLivePilot}
            currentTimeSec={currentTimeSec}
            yAxis={chartYAxis}
            onChangeYAxis={setChartYAxis}
            onChangeTimeSec={(sec) => {
              setPlaying(false);
              setCurrentTimeSec(sec);
            }}
            playing={playing}
            onTogglePlay={() => {
              if (!activeTrack) return;
              if (currentTimeSec >= activeTrack.maxTimeSec - 1) {
                setCurrentTimeSec(activeTrack.minTimeSec);
              }
              setPlaying((p) => !p);
            }}
            playSpeed={playSpeed}
            onChangePlaySpeed={setPlaySpeed}
            units={units}
            airspace={airspace}
            airspaceZones={airspaceZones}
            onCloseLiveChart={() => setSelectedLivePilotId(null)}
          />
        )}
      </main>

      {/* Modals */}
      {activeModal === 'preferences' && (
        <PreferencesModal
          league={league}
          units={units}
          onChangeLeague={handleChangeLeague}
          onChangeUnits={handleChangeUnits}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'airspace' && (
        <AirspaceModal
          filter={airspace.filter}
          onChangeFilter={handleChangeAirspaceFilter}
          onSelectPreset={handleSelectAirspacePreset}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'live' && (
        <LiveModal
          pilots={visibleLivePilots}
          currentLiveId={selectedLivePilotId}
          mapCenter={mapCenter}
          units={units}
          onFlyToPilot={(pilot) => {
            setSelectedLivePilotId(pilot.id);
            if (tracks.length === 0) setCurrentTimeSec(pilot.timeSec);
            setFlyToRequest({ lat: pilot.lat, lon: pilot.lon, zoom: 12.5, nonce: Date.now() });
          }}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'live-settings' && (
        <LiveSettingsModal
          enabledNetworks={enabledNetworks}
          onToggleNetwork={(net) =>
            setEnabledNetworks((prev) =>
              prev.includes(net) ? prev.filter((n) => n !== net) : [...prev, net],
            )
          }
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'tracks' && (
        <TrackModal
          tracks={tracks}
          activeTrackId={activeTrackId}
          units={units}
          onSelectTrack={(id) => {
            setActiveTrackId(id);
            const trk = tracks.find((t) => t.id === id);
            if (trk) {
              setCurrentTimeSec(trk.minTimeSec);
              setPlaying(false);
            }
          }}
          onRemoveTrack={(id) => {
            setTracks((prev) => {
              const next = prev.filter((t) => t.id !== id);
              if (activeTrackId === id) {
                setActiveTrackId(next[0]?.id ?? null);
                setPlaying(false);
              }
              if (next.length === 0) setActiveModal(null);
              return next;
            });
          }}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'waypoint' && (
        <WaypointModal
          points={routePoints}
          onClose={() => setActiveModal(null)}
          onDownloaded={(filename) => showToast(`Downloaded ${filename}`)}
        />
      )}

      {activeModal === 'share' && (
        <ShareModal
          shareUrl={window.location.href}
          points={routePoints}
          units={units}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'sounding' && (
        <SoundingModal center={mapCenter} units={units} onClose={() => setActiveModal(null)} />
      )}

      {activeModal === 'about' && <AboutModal onClose={() => setActiveModal(null)} />}
      {activeModal === 'support' && <SupportModal onClose={() => setActiveModal(null)} />}

      {/* Geolocation Error Alert (matches flyxc.app mobile/desktop dialog) */}
      {geoErrorDialog && (
        <div
          className="fxc-modal-backdrop"
          role="alertdialog"
          aria-modal="true"
          aria-label="Geolocation error"
          onClick={() => setGeoErrorDialog(false)}
        >
          <div className="fxc-alert-card" onClick={(e) => e.stopPropagation()}>
            <h3 className="fxc-alert-title">Geolocation error</h3>
            <p className="fxc-alert-msg">
              Give flyXC permission to access your location to center the map on your current location. Falling back to
              Da Teh, Viet Nam.
            </p>
            <div className="fxc-alert-actions">
              <button type="button" className="fxc-btn" onClick={() => setGeoErrorDialog(false)}>
                OK
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Toast Notification */}
      {toast && (
        <div className="fxc-toast" role="status">
          <span>{toast}</span>
          <button type="button" onClick={() => setToast(null)}>
            Close
          </button>
        </div>
      )}
    </div>
  );
};
export default App;
