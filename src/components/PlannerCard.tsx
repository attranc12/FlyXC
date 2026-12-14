import React, { useEffect, useRef, useState } from 'react';
import type { LeagueCode, Units, XCScore } from '../types/flyxc';
import { formatDistanceValue, formatDurationMinutes, formatSpeedValue } from '../lib/units';

interface PlannerCardProps {
  score: XCScore | null;
  totalDistanceKm: number;
  speedKmh: number;
  units: Units;
  league: LeagueCode;
  isFreeDrawing: boolean;
  hasCurrentTrack: boolean;
  scoringTrack: boolean;
  onClose: () => void;
  onChangeSpeed: (nextSpeedKmh: number) => void;
  onToggleFreeDraw: () => void;
  onCloseFlight: () => void;
  onShare: () => void;
  onDownload: () => void;
  onReset: () => void;
  onScoreTrack: () => void;
}

export const PlannerCard: React.FC<PlannerCardProps> = ({
  score,
  totalDistanceKm,
  speedKmh,
  units,
  league,
  isFreeDrawing,
  hasCurrentTrack,
  scoringTrack,
  onClose,
  onChangeSpeed,
  onToggleFreeDraw,
  onCloseFlight,
  onShare,
  onDownload,
  onReset,
  onScoreTrack,
}) => {
  const [collapsed, setCollapsed] = useState(false);
  const durationRowRef = useRef<HTMLDivElement | null>(null);
  const speedRowRef = useRef<HTMLDivElement | null>(null);

  const circuitLen = score ? score.lengthKm : totalDistanceKm;
  const durationMinutes = speedKmh > 0 && totalDistanceKm > 0 ? (totalDistanceKm / speedKmh) * 60 : 0;

  const circuitFmt = formatDistanceValue(circuitLen, units.distance, 1);
  const totalFmt = formatDistanceValue(totalDistanceKm, units.distance, 1);
  const speedFmt = formatSpeedValue(speedKmh, units.speed, 1);

  const multiplierLabel =
    !score || score.multiplier === 1 || score.multiplier === 0
      ? units.distance === 'mi'
        ? 'mi'
        : 'kms'
      : `${Number(score.multiplier.toFixed(2))} x ${units.distance === 'mi' ? 'mi' : 'kms'}`;

  const stepDuration = (dir: 1 | -1) => {
    if (totalDistanceKm <= 0.05) return;
    const step = durationMinutes < 60 && !(dir === 1 && durationMinutes >= 55) ? 5 : 15;
    const rounded = Math.round(durationMinutes);
    let nextMin: number;
    if (dir === 1) {
      nextMin = (Math.floor(rounded / step) + 1) * step;
    } else {
      nextMin = Math.max(5, (Math.ceil(rounded / step) - 1) * step);
    }
    const nextSpeed = Math.max(2, Math.min(200, totalDistanceKm / (nextMin / 60)));
    onChangeSpeed(Number(nextSpeed.toFixed(1)));
  };

  const stepSpeed = (dir: 1 | -1) => {
    const step = speedKmh < 10 && dir === -1 ? 1 : 2;
    const nextSpeed = Math.max(2, Math.min(200, Math.round(speedKmh + dir * step)));
    onChangeSpeed(nextSpeed);
  };

  // Attach non-passive wheel listeners to avoid browser passive-listener console warnings
  const stepDurationRef = useRef(stepDuration);
  stepDurationRef.current = stepDuration;
  const stepSpeedRef = useRef(stepSpeed);
  stepSpeedRef.current = stepSpeed;

  useEffect(() => {
    const durEl = durationRowRef.current;
    const spdEl = speedRowRef.current;
    const onDurWheel = (e: WheelEvent) => {
      e.preventDefault();
      stepDurationRef.current(e.deltaY > 0 ? 1 : -1);
    };
    const onSpdWheel = (e: WheelEvent) => {
      e.preventDefault();
      stepSpeedRef.current(e.deltaY > 0 ? -1 : 1);
    };
    durEl?.addEventListener('wheel', onDurWheel, { passive: false });
    spdEl?.addEventListener('wheel', onSpdWheel, { passive: false });
    return () => {
      durEl?.removeEventListener('wheel', onDurWheel);
      spdEl?.removeEventListener('wheel', onSpdWheel);
    };
  }, [collapsed]);

  return (
    <div className="fxc-planner-card" data-testid="xc-planner-card">
      <div className="fxc-planner-row hoverable" onClick={onClose} role="button" tabIndex={0}>
        <div className="fxc-planner-label">
          <i aria-hidden="true" className="las la-times-circle" /> Close
        </div>
      </div>

      <div className="fxc-planner-row">
        <div className="fxc-planner-label">{score?.label ?? 'Open distance'}</div>
        <div className="fxc-planner-large">
          {circuitFmt.value}
          <span className="unit">{circuitFmt.unitLabel}</span>
        </div>
      </div>

      {!collapsed && (
        <>
          <div className="fxc-planner-row">
            <div className="fxc-planner-label">Points = {multiplierLabel}</div>
            <div className="fxc-planner-large">{score ? score.score.toFixed(1) : '-'}</div>
          </div>

          <div className="fxc-planner-row">
            <div className="fxc-planner-label">Total distance</div>
            <div className="fxc-planner-large">
              {totalFmt.value}
              <span className="unit">{totalFmt.unitLabel}</span>
            </div>
          </div>

          <div ref={durationRowRef} className="fxc-planner-row">
            <div className="fxc-planner-stepper">
              <button
                type="button"
                className="fxc-stepper-btn"
                title="Reduce duration"
                aria-label="Reduce duration"
                onClick={() => stepDuration(-1)}
              >
                -
              </button>
              <span>Duration</span>
              <button
                type="button"
                className="fxc-stepper-btn"
                title="Increase duration"
                aria-label="Increase duration"
                onClick={() => stepDuration(1)}
              >
                +
              </button>
            </div>
            <div className="fxc-planner-large" data-testid="planner-duration">
              {formatDurationMinutes(durationMinutes)}
            </div>
          </div>

          <div ref={speedRowRef} className="fxc-planner-row">
            <div className="fxc-planner-stepper">
              <button
                type="button"
                className="fxc-stepper-btn"
                title="Reduce speed"
                aria-label="Reduce speed"
                onClick={() => stepSpeed(-1)}
              >
                -
              </button>
              <span>Speed</span>
              <button
                type="button"
                className="fxc-stepper-btn"
                title="Increase speed"
                aria-label="Increase speed"
                onClick={() => stepSpeed(1)}
              >
                +
              </button>
            </div>
            <div className="fxc-planner-large" data-testid="planner-speed">
              {speedFmt.value}
              <span className="unit">{speedFmt.unitLabel}</span>
            </div>
          </div>

          {hasCurrentTrack && league !== 'none' && (
            <div
              className="fxc-planner-row hoverable"
              onClick={onScoreTrack}
              role="button"
              tabIndex={0}
            >
              <div className="fxc-planner-action">
                <i aria-hidden="true" className={`las ${scoringTrack ? 'la-spinner fxc-spin' : 'la-trophy'}`} />
                {scoringTrack ? 'Scoring…' : 'Score track'}
              </div>
            </div>
          )}

          <div
            className={`fxc-planner-row ${isFreeDrawing ? 'active' : 'hoverable'}`}
            onClick={onToggleFreeDraw}
            role="button"
            tabIndex={0}
            title={isFreeDrawing ? 'Drag on map to draw route (click to cancel)' : 'Draw a freehand XC route on the map'}
          >
            <div className="fxc-planner-action">
              <i aria-hidden="true" className="las la-pen" /> {isFreeDrawing ? 'Drawing…' : 'Free draw'}
            </div>
          </div>

          <div className="fxc-planner-row hoverable" onClick={onCloseFlight} role="button" tabIndex={0}>
            <div className="fxc-planner-action">
              <i aria-hidden="true" className="las la-redo-alt" /> Close flight
            </div>
          </div>

          <div className="fxc-planner-row hoverable" onClick={onShare} role="button" tabIndex={0}>
            <div className="fxc-planner-action">
              <i aria-hidden="true" className="las la-share" /> Share
            </div>
          </div>

          <div className="fxc-planner-row hoverable" onClick={onDownload} role="button" tabIndex={0}>
            <div className="fxc-planner-action">
              <i aria-hidden="true" className="las la-cloud-download-alt" /> Download
            </div>
          </div>

          <div className="fxc-planner-row hoverable" onClick={onReset} role="button" tabIndex={0}>
            <div className="fxc-planner-action">
              <i aria-hidden="true" className="las la-broom" /> Reset
            </div>
          </div>
        </>
      )}

      <div
        className="fxc-planner-row hoverable"
        onClick={() => setCollapsed((c) => !c)}
        role="button"
        tabIndex={0}
        aria-label={collapsed ? 'Expand planner details' : 'Collapse planner details'}
      >
        <i aria-hidden="true" className={`las ${collapsed ? 'la-caret-down' : 'la-caret-up'}`} />
      </div>
    </div>
  );
};
