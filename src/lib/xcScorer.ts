import type { CircuitType, LatLon, LeagueCode, XCScore } from '../types/flyxc';
import { bearingDeg, destinationPoint, haversineKm } from './geo';

export const CIRCUIT_LABELS: Record<CircuitType, string> = {
  OpenDistance: 'Open distance',
  OutAndReturn: 'Out and return',
  FlatTriangle: 'Flat triangle',
  FaiTriangle: 'FAI triangle',
};

/** Exact optimized route colors from flyxc.app */
export const CIRCUIT_COLORS: Record<CircuitType, string> = {
  OpenDistance: '#ff6600',
  OutAndReturn: '#ff9933',
  FlatTriangle: '#ffcc00',
  FaiTriangle: '#ffff00',
};

/** Exact FAI sector polygon colors from flyxc.app */
export const FAI_SECTOR_COLORS: readonly [string, string, string] = ['#ff0000', '#00ff00', '#0000ff'];

/** Exact closing circle color from flyxc.app */
export const CLOSING_CIRCLE_COLOR = '#ffff00';

// ---------------------------------------------------------------------------
// Exact multi-variant league rule definitions matching flyxc.app's optimizer
// ---------------------------------------------------------------------------

type ClosingRule =
  | { type: 'ratio'; ratio: number; penalized: boolean }
  | { type: 'distance'; distanceM: number; penalized: boolean };

interface CircuitVariant {
  name: CircuitType;
  multiplier: number;
  closing: ClosingRule;
  minDistanceM?: number;
}

interface LeagueRuleSet {
  openMultiplier: number;
  openMinDistanceM?: number;
  outAndReturn?: CircuitVariant[];
  flatTriangle?: {
    minSidePermille: number;
    maxSidePermille: number;
    variants: CircuitVariant[];
  };
  faiTriangle?: {
    minSidePermille: number;
    maxSidePermille: number;
    variants: CircuitVariant[];
  };
}

const UK_CLOSING: ClosingRule = { type: 'distance', distanceM: 800, penalized: true };

const LEAGUE_RULES: Record<Exclude<LeagueCode, 'none'>, LeagueRuleSet> = {
  czl: {
    openMultiplier: 1.0,
    flatTriangle: {
      minSidePermille: 0,
      maxSidePermille: 1000,
      variants: [{ name: 'FlatTriangle', multiplier: 1.8, closing: { type: 'ratio', ratio: 0.05, penalized: true } }],
    },
    faiTriangle: {
      minSidePermille: 280,
      maxSidePermille: 1000,
      variants: [{ name: 'FaiTriangle', multiplier: 2.2, closing: { type: 'ratio', ratio: 0.05, penalized: true } }],
    },
  },
  cze: {
    openMultiplier: 1.0,
    flatTriangle: {
      minSidePermille: 0,
      maxSidePermille: 1000,
      variants: [{ name: 'FlatTriangle', multiplier: 1.2, closing: { type: 'ratio', ratio: 0.05, penalized: true } }],
    },
    faiTriangle: {
      minSidePermille: 280,
      maxSidePermille: 1000,
      variants: [{ name: 'FaiTriangle', multiplier: 1.4, closing: { type: 'ratio', ratio: 0.05, penalized: true } }],
    },
  },
  czo: {
    openMultiplier: 0.8,
    flatTriangle: {
      minSidePermille: 0,
      maxSidePermille: 1000,
      variants: [{ name: 'FlatTriangle', multiplier: 1.2, closing: { type: 'ratio', ratio: 0.05, penalized: true } }],
    },
    faiTriangle: {
      minSidePermille: 280,
      maxSidePermille: 1000,
      variants: [{ name: 'FaiTriangle', multiplier: 1.4, closing: { type: 'ratio', ratio: 0.05, penalized: true } }],
    },
  },
  fr: {
    openMultiplier: 1.0,
    flatTriangle: {
      minSidePermille: 0,
      maxSidePermille: 1000,
      variants: [
        { name: 'FlatTriangle', multiplier: 1.2, closing: { type: 'distance', distanceM: 3000, penalized: false } },
        { name: 'FlatTriangle', multiplier: 1.2, closing: { type: 'ratio', ratio: 0.05, penalized: true } },
      ],
    },
    faiTriangle: {
      minSidePermille: 280,
      maxSidePermille: 1000,
      variants: [
        { name: 'FaiTriangle', multiplier: 1.4, closing: { type: 'distance', distanceM: 3000, penalized: false } },
        { name: 'FaiTriangle', multiplier: 1.4, closing: { type: 'ratio', ratio: 0.05, penalized: true } },
      ],
    },
  },
  leo: {
    openMultiplier: 1.5,
    flatTriangle: {
      minSidePermille: 0,
      maxSidePermille: 1000,
      variants: [{ name: 'FlatTriangle', multiplier: 1.75, closing: { type: 'ratio', ratio: 0.2, penalized: true } }],
    },
    faiTriangle: {
      minSidePermille: 280,
      maxSidePermille: 1000,
      variants: [{ name: 'FaiTriangle', multiplier: 2.0, closing: { type: 'ratio', ratio: 0.2, penalized: true } }],
    },
  },
  nor: {
    openMultiplier: 1.0,
    flatTriangle: {
      minSidePermille: 0,
      maxSidePermille: 1000,
      variants: [
        { name: 'FlatTriangle', multiplier: 1.6, closing: { type: 'ratio', ratio: 0.05, penalized: true } },
        { name: 'FlatTriangle', multiplier: 1.4, closing: { type: 'ratio', ratio: 0.2, penalized: true } },
      ],
    },
    faiTriangle: {
      minSidePermille: 280,
      maxSidePermille: 1000,
      variants: [
        { name: 'FaiTriangle', multiplier: 1.8, closing: { type: 'ratio', ratio: 0.05, penalized: true } },
        { name: 'FaiTriangle', multiplier: 1.6, closing: { type: 'ratio', ratio: 0.2, penalized: true } },
      ],
    },
  },
  ukc: {
    openMultiplier: 1.0,
    openMinDistanceM: 5000,
    outAndReturn: [
      { name: 'OutAndReturn', multiplier: 2.0, closing: UK_CLOSING, minDistanceM: 35000 },
      { name: 'OutAndReturn', multiplier: 1.5, closing: UK_CLOSING, minDistanceM: 15000 },
      { name: 'OutAndReturn', multiplier: 1.2, closing: UK_CLOSING, minDistanceM: 5000 },
    ],
    flatTriangle: {
      minSidePermille: 150,
      maxSidePermille: 450,
      variants: [
        { name: 'FlatTriangle', multiplier: 2.0, closing: UK_CLOSING, minDistanceM: 35000 },
        { name: 'FlatTriangle', multiplier: 1.5, closing: UK_CLOSING, minDistanceM: 15000 },
        { name: 'FlatTriangle', multiplier: 1.2, closing: UK_CLOSING, minDistanceM: 5000 },
      ],
    },
    faiTriangle: {
      minSidePermille: 280,
      maxSidePermille: 1000,
      variants: [
        { name: 'FaiTriangle', multiplier: 2.3, closing: UK_CLOSING, minDistanceM: 25000 },
        { name: 'FaiTriangle', multiplier: 2.0, closing: UK_CLOSING, minDistanceM: 15000 },
        { name: 'FaiTriangle', multiplier: 1.5, closing: UK_CLOSING, minDistanceM: 5000 },
      ],
    },
  },
  uki: {
    openMultiplier: 1.0,
    openMinDistanceM: 10000,
    outAndReturn: [{ name: 'OutAndReturn', multiplier: 1.2, closing: UK_CLOSING, minDistanceM: 35000 }],
    flatTriangle: {
      minSidePermille: 150,
      maxSidePermille: 450,
      variants: [{ name: 'FlatTriangle', multiplier: 1.2, closing: UK_CLOSING, minDistanceM: 35000 }],
    },
    faiTriangle: {
      minSidePermille: 280,
      maxSidePermille: 1000,
      variants: [{ name: 'FaiTriangle', multiplier: 1.5, closing: UK_CLOSING, minDistanceM: 25000 }],
    },
  },
  ukn: {
    openMultiplier: 1.0,
    openMinDistanceM: 10000,
    outAndReturn: [
      { name: 'OutAndReturn', multiplier: 2.0, closing: UK_CLOSING, minDistanceM: 35000 },
      { name: 'OutAndReturn', multiplier: 1.5, closing: UK_CLOSING, minDistanceM: 15000 },
    ],
    flatTriangle: {
      minSidePermille: 150,
      maxSidePermille: 450,
      variants: [
        { name: 'FlatTriangle', multiplier: 2.0, closing: UK_CLOSING, minDistanceM: 35000 },
        { name: 'FlatTriangle', multiplier: 1.5, closing: UK_CLOSING, minDistanceM: 15000 },
      ],
    },
    faiTriangle: {
      minSidePermille: 280,
      maxSidePermille: 1000,
      variants: [
        { name: 'FaiTriangle', multiplier: 2.3, closing: UK_CLOSING, minDistanceM: 25000 },
        { name: 'FaiTriangle', multiplier: 2.0, closing: UK_CLOSING, minDistanceM: 15000 },
      ],
    },
  },
  xc: {
    openMultiplier: 1.0,
    flatTriangle: {
      minSidePermille: 0,
      maxSidePermille: 1000,
      variants: [
        { name: 'FlatTriangle', multiplier: 1.4, closing: { type: 'ratio', ratio: 0.05, penalized: true } },
        { name: 'FlatTriangle', multiplier: 1.2, closing: { type: 'ratio', ratio: 0.2, penalized: true } },
      ],
    },
    faiTriangle: {
      minSidePermille: 280,
      maxSidePermille: 1000,
      variants: [
        { name: 'FaiTriangle', multiplier: 1.6, closing: { type: 'ratio', ratio: 0.05, penalized: true } },
        { name: 'FaiTriangle', multiplier: 1.4, closing: { type: 'ratio', ratio: 0.2, penalized: true } },
      ],
    },
  },
  xcppg: {
    openMultiplier: 1.0,
    flatTriangle: {
      minSidePermille: 0,
      maxSidePermille: 1000,
      variants: [{ name: 'FlatTriangle', multiplier: 2.0, closing: { type: 'distance', distanceM: 800, penalized: false } }],
    },
    faiTriangle: {
      minSidePermille: 280,
      maxSidePermille: 1000,
      variants: [{ name: 'FaiTriangle', multiplier: 4.0, closing: { type: 'distance', distanceM: 800, penalized: false } }],
    },
  },
  wxc: {
    openMultiplier: 1.0,
    flatTriangle: {
      minSidePermille: 0,
      maxSidePermille: 1000,
      variants: [{ name: 'FlatTriangle', multiplier: 1.75, closing: { type: 'ratio', ratio: 0.2, penalized: true } }],
    },
    faiTriangle: {
      minSidePermille: 280,
      maxSidePermille: 1000,
      variants: [{ name: 'FaiTriangle', multiplier: 2.0, closing: { type: 'distance', distanceM: 200, penalized: false } }],
    },
  },
};

function downsamplePoints(points: LatLon[], maxPoints: number): LatLon[] {
  if (points.length <= maxPoints) return points;
  const result: LatLon[] = [];
  const step = (points.length - 1) / (maxPoints - 1);
  for (let i = 0; i < maxPoints; i++) {
    result.push(points[Math.round(i * step)]);
  }
  return result;
}

function dedupeConsecutive(points: LatLon[]): LatLon[] {
  const out: LatLon[] = [];
  for (const pt of points) {
    const prev = out[out.length - 1];
    if (!prev || Math.abs(prev.lat - pt.lat) > 1e-6 || Math.abs(prev.lon - pt.lon) > 1e-6) {
      out.push(pt);
    }
  }
  return out;
}

export function totalRouteDistanceKm(points: LatLon[]): number {
  let dist = 0;
  for (let i = 1; i < points.length; i++) {
    dist += haversineKm(points[i - 1], points[i]);
  }
  return dist;
}

/** Perpendicular distance (in km) from point p to segment a-b (local equirectangular projection). */
function pointToSegmentDistanceKm(p: LatLon, a: LatLon, b: LatLon): number {
  const cosLat = Math.cos(((a.lat + b.lat) * 0.5 * Math.PI) / 180);
  const kmPerDegLat = 111.32;
  const kmPerDegLon = 111.32 * Math.max(0.01, cosLat);

  const ax = a.lon * kmPerDegLon;
  const ay = a.lat * kmPerDegLat;
  const bx = b.lon * kmPerDegLon;
  const by = b.lat * kmPerDegLat;
  const px = p.lon * kmPerDegLon;
  const py = p.lat * kmPerDegLat;

  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-12) return Math.hypot(px - ax, py - ay);

  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/**
 * Douglas-Peucker simplification that preserves sharp turnpoint corners from Free Draw strokes
 * and adapts tolerance automatically to the drawn route scale.
 */
export function simplifyRouteDouglasPeucker(points: LatLon[], maxWaypoints = 14): LatLon[] {
  const clean = dedupeConsecutive(points);
  if (clean.length <= 2) return clean;

  const totalKm = totalRouteDistanceKm(clean);
  if (totalKm < 0.05) return [clean[0], clean[clean.length - 1]];

  const dp = (pts: LatLon[], tolKm: number): LatLon[] => {
    if (pts.length <= 2) return pts;
    let maxDist = -1;
    let maxIdx = 0;
    const first = pts[0];
    const last = pts[pts.length - 1];
    for (let i = 1; i < pts.length - 1; i++) {
      const d = pointToSegmentDistanceKm(pts[i], first, last);
      if (d > maxDist) {
        maxDist = d;
        maxIdx = i;
      }
    }
    if (maxDist > tolKm) {
      const left = dp(pts.slice(0, maxIdx + 1), tolKm);
      const right = dp(pts.slice(maxIdx), tolKm);
      return [...left.slice(0, -1), ...right];
    }
    return [first, last];
  };

  let tol = Math.max(0.05, totalKm * 0.015);
  let simplified = dp(clean, tol);
  let guard = 0;
  while (simplified.length > maxWaypoints && guard < 18) {
    tol *= 1.45;
    simplified = dp(clean, tol);
    guard++;
  }
  return simplified.length >= 2 ? simplified : [clean[0], clean[clean.length - 1]];
}

function evaluateVariant(
  variant: CircuitVariant,
  perimKm: number,
  gapKm: number,
): { score: number; lengthKm: number; thresholdKm: number } | null {
  const thresholdKm =
    variant.closing.type === 'ratio' ? perimKm * variant.closing.ratio : variant.closing.distanceM / 1000;
  if (gapKm > thresholdKm + 1e-6) return null;

  const lengthKm = variant.closing.penalized ? Math.max(0, perimKm - gapKm) : perimKm;
  if (variant.minDistanceM && lengthKm * 1000 < variant.minDistanceM - 1e-3) return null;
  if (lengthKm <= 1e-6) return null;

  return {
    score: lengthKm * variant.multiplier,
    lengthKm,
    thresholdKm,
  };
}

/**
 * Evaluates a route or track against the chosen XC contest league using flyxc.app's exact
 * multi-variant contest rules (Open distance, UK Out & Return, Flat triangle, FAI triangle),
 * supporting 3-point closed/near-closed routes like [A, B, A] so the triangle assistant
 * activates immediately upon clicking "Close flight".
 */
export function scorePoints(rawPoints: LatLon[], leagueCode: LeagueCode): XCScore | null {
  if (rawPoints.length < 2) return null;

  if (leagueCode === 'none') {
    const len = totalRouteDistanceKm(rawPoints);
    return {
      circuitType: 'OpenDistance',
      label: CIRCUIT_LABELS.OpenDistance,
      lengthKm: len,
      multiplier: 1.0,
      score: len,
      path: rawPoints,
    };
  }

  const rules = LEAGUE_RULES[leagueCode] ?? LEAGUE_RULES.xc;
  const pts = downsamplePoints(rawPoints, 90);
  const n = pts.length;

  // Precompute pairwise distance matrix (km)
  const dist: Float64Array[] = Array.from({ length: n }, () => new Float64Array(n));
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const d = haversineKm(pts[i], pts[j]);
      dist[i][j] = d;
      dist[j][i] = d;
    }
  }

  let best: XCScore | null = null;

  // 1) Open Distance with up to 3 turnpoints (5 points = 4 legs) via dynamic programming
  const maxLegs = Math.min(4, n - 1);
  const dp: Float64Array[] = Array.from({ length: maxLegs + 1 }, () => new Float64Array(n).fill(-1));
  const parent: Int16Array[] = Array.from({ length: maxLegs + 1 }, () => new Int16Array(n).fill(-1));

  for (let i = 0; i < n; i++) dp[0][i] = 0;

  for (let k = 1; k <= maxLegs; k++) {
    for (let j = k; j < n; j++) {
      let bestVal = -1;
      let bestPrev = -1;
      for (let i = k - 1; i < j; i++) {
        const cand = dp[k - 1][i] + dist[i][j];
        if (cand > bestVal) {
          bestVal = cand;
          bestPrev = i;
        }
      }
      dp[k][j] = bestVal;
      parent[k][j] = bestPrev;
    }
  }

  let bestOpenKm = 0;
  let bestOpenEnd = n - 1;
  let bestOpenLegs = 1;
  for (let k = 1; k <= maxLegs; k++) {
    for (let j = k; j < n; j++) {
      if (dp[k][j] > bestOpenKm + 1e-6) {
        bestOpenKm = dp[k][j];
        bestOpenEnd = j;
        bestOpenLegs = k;
      }
    }
  }

  if (!rules.openMinDistanceM || bestOpenKm * 1000 >= rules.openMinDistanceM - 1e-3) {
    const openIdx: number[] = [];
    let cur = bestOpenEnd;
    for (let k = bestOpenLegs; k >= 0; k--) {
      openIdx.push(cur);
      if (k > 0) cur = parent[k][cur];
    }
    openIdx.reverse();
    const openPath = dedupeConsecutive(openIdx.map((idx) => pts[idx]));
    best = {
      circuitType: 'OpenDistance',
      label: CIRCUIT_LABELS.OpenDistance,
      lengthKm: bestOpenKm,
      multiplier: rules.openMultiplier,
      score: bestOpenKm * rules.openMultiplier,
      path: openPath.length >= 2 ? openPath : [pts[0], pts[n - 1]],
    };
  }

  // 2) Circuits (n >= 3): precompute minimum closing gap minClose[t1][t3] for 0 <= s <= t1 <= t3 <= f < m in O(m^2)
  if (n >= 3) {
    const triPts = downsamplePoints(rawPoints, 75);
    const m = triPts.length;
    const td: Float64Array[] = Array.from({ length: m }, () => new Float64Array(m));
    for (let i = 0; i < m; i++) {
      for (let j = i + 1; j < m; j++) {
        const d = haversineKm(triPts[i], triPts[j]);
        td[i][j] = d;
        td[j][i] = d;
      }
    }

    // 2D DP: for every (t1, t3) with 0 <= t1 <= t3 < m, find (s, f) with s <= t1 and f >= t3 minimizing td[s][f]
    const minClose: Float64Array[] = Array.from({ length: m }, () => new Float64Array(m));
    const closeS: Int16Array[] = Array.from({ length: m }, () => new Int16Array(m));
    const closeF: Int16Array[] = Array.from({ length: m }, () => new Int16Array(m));

    for (let t1 = 0; t1 < m; t1++) {
      for (let t3 = m - 1; t3 >= t1; t3--) {
        let bestGap = td[t1][t3];
        let bs = t1;
        let bf = t3;
        if (t1 > 0 && minClose[t1 - 1][t3] < bestGap) {
          bestGap = minClose[t1 - 1][t3];
          bs = closeS[t1 - 1][t3];
          bf = closeF[t1 - 1][t3];
        }
        if (t3 < m - 1 && minClose[t1][t3 + 1] < bestGap) {
          bestGap = minClose[t1][t3 + 1];
          bs = closeS[t1][t3 + 1];
          bf = closeF[t1][t3 + 1];
        }
        minClose[t1][t3] = bestGap;
        closeS[t1][t3] = bs;
        closeF[t1][t3] = bf;
      }
    }

    // 2a) Out & Return (2-turnpoint circuit; UK leagues only)
    if (rules.outAndReturn && rules.outAndReturn.length > 0) {
      for (let t1 = 0; t1 < m - 1; t1++) {
        for (let t2 = t1 + 1; t2 < m; t2++) {
          const perim = 2 * td[t1][t2];
          if (perim <= 0.05) continue;
          const gap = minClose[t1][t2];
          const s = closeS[t1][t2];
          const f = closeF[t1][t2];
          for (const variant of rules.outAndReturn) {
            const res = evaluateVariant(variant, perim, gap);
            if (res && (!best || res.score > best.score + 1e-6)) {
              best = {
                circuitType: 'OutAndReturn',
                label: CIRCUIT_LABELS.OutAndReturn,
                lengthKm: res.lengthKm,
                multiplier: variant.multiplier,
                score: res.score,
                path: [triPts[s], triPts[t1], triPts[t2], triPts[f]],
                closing: {
                  startPoint: triPts[s],
                  endPoint: triPts[f],
                  radiusKm: Math.max(0.05, res.thresholdKm),
                },
              };
            }
          }
        }
      }
    }

    // 2b) Flat Triangle & FAI Triangle (3-turnpoint circuit: 0 <= s <= t1 <= t2 <= t3 <= f < m)
    // Allowing t1 <= t2 <= t3 matches flyxc.app's rustigc optimizer so 3-point routes like [A, B, A]
    // immediately score as Flat triangle and display the two opposite-side FAI sectors!
    const flatRule = rules.flatTriangle;
    const faiRule = rules.faiTriangle;

    if (flatRule || faiRule) {
      for (let t1 = 0; t1 < m; t1++) {
        for (let t3 = t1; t3 < m; t3++) {
          const gap = minClose[t1][t3];
          const s = closeS[t1][t3];
          const f = closeF[t1][t3];
          const legCA = td[t3][t1];

          for (let t2 = t1; t2 <= t3; t2++) {
            const legAB = td[t1][t2];
            const legBC = td[t2][t3];
            const perim = legAB + legBC + legCA;
            if (perim <= 0.05) continue;

            const minLeg = Math.min(legAB, legBC, legCA);
            const maxLeg = Math.max(legAB, legBC, legCA);
            const minRatio = minLeg / perim;
            const maxRatio = maxLeg / perim;

            // Check FAI triangle variants first (higher multiplier wins)
            if (
              faiRule &&
              minRatio >= faiRule.minSidePermille / 1000 - 1e-9 &&
              maxRatio <= faiRule.maxSidePermille / 1000 + 1e-9
            ) {
              for (const variant of faiRule.variants) {
                const res = evaluateVariant(variant, perim, gap);
                if (res && (!best || res.score > best.score + 1e-6)) {
                  best = {
                    circuitType: 'FaiTriangle',
                    label: CIRCUIT_LABELS.FaiTriangle,
                    lengthKm: res.lengthKm,
                    multiplier: variant.multiplier,
                    score: res.score,
                    path: [triPts[s], triPts[t1], triPts[t2], triPts[t3], triPts[f]],
                    closing: {
                      startPoint: triPts[s],
                      endPoint: triPts[f],
                      radiusKm: Math.max(0.05, res.thresholdKm),
                    },
                    trianglePoints: [triPts[t1], triPts[t2], triPts[t3]],
                  };
                }
              }
            }

            // Check Flat triangle variants
            if (
              flatRule &&
              minRatio >= flatRule.minSidePermille / 1000 - 1e-9 &&
              maxRatio <= flatRule.maxSidePermille / 1000 + 1e-9
            ) {
              for (const variant of flatRule.variants) {
                const res = evaluateVariant(variant, perim, gap);
                if (res && (!best || res.score > best.score + 1e-6)) {
                  best = {
                    circuitType: 'FlatTriangle',
                    label: CIRCUIT_LABELS.FlatTriangle,
                    lengthKm: res.lengthKm,
                    multiplier: variant.multiplier,
                    score: res.score,
                    path: [triPts[s], triPts[t1], triPts[t2], triPts[t3], triPts[f]],
                    closing: {
                      startPoint: triPts[s],
                      endPoint: triPts[f],
                      radiusKm: Math.max(0.05, res.thresholdKm),
                    },
                    trianglePoints: [triPts[t1], triPts[t2], triPts[t3]],
                  };
                }
              }
            }
          }
        }
      }
    }
  }

  return (
    best ?? {
      circuitType: 'OpenDistance',
      label: CIRCUIT_LABELS.OpenDistance,
      lengthKm: 0,
      multiplier: 0,
      score: 0,
      path: rawPoints,
    }
  );
}

// ---------------------------------------------------------------------------
// Exact analytical 3-arc WGS-84 Vincenty FAI triangle sectors matching flyxc.app
// ---------------------------------------------------------------------------

const FAI_MIN_RATIO = 0.28;
const FAI_MAX_RATIO = 1 - 2 * FAI_MIN_RATIO; // 0.44
const FAI_ARC_STEPS = 15;

const WGS84_A = 6378137;
const WGS84_F = 1 / 298.257223563;
const WGS84_B = WGS84_A * (1 - WGS84_F);
const WGS84_U2_SCALE = (WGS84_A * WGS84_A - WGS84_B * WGS84_B) / (WGS84_B * WGS84_B);
const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

/** Vincenty direct geodesic formula on WGS-84 ellipsoid (matching flyxc.app's FAI sector projection). */
function vincentyDestination(origin: LatLon, bearingRad: number, distanceM: number): [number, number] {
  const lon1 = origin.lon * DEG2RAD;
  const lat1 = origin.lat * DEG2RAD;
  const sinAlpha1 = Math.sin(bearingRad);
  const cosAlpha1 = Math.cos(bearingRad);

  const tanU1 = (1 - WGS84_F) * Math.tan(lat1);
  const cosU1 = 1 / Math.sqrt(1 + tanU1 * tanU1);
  const sinU1 = tanU1 * cosU1;
  const sigma1 = Math.atan2(tanU1, cosAlpha1);
  const sinAlpha = cosU1 * sinAlpha1;
  const cosSqAlpha = 1 - sinAlpha * sinAlpha;
  const uSq = cosSqAlpha * WGS84_U2_SCALE;
  const A = 1 + (uSq / 16384) * (4096 + uSq * (-768 + uSq * (320 - 175 * uSq)));
  const B = (uSq / 1024) * (256 + uSq * (-128 + uSq * (74 - 47 * uSq)));

  let sigma = distanceM / (WGS84_B * A);
  let sigmaPrev = 0;
  let cos2SigmaM = 0;
  let sinSigma = 0;
  let cosSigma = 0;
  let iter = 0;

  do {
    cos2SigmaM = Math.cos(2 * sigma1 + sigma);
    sinSigma = Math.sin(sigma);
    cosSigma = Math.cos(sigma);
    const deltaSigma =
      B *
      sinSigma *
      (cos2SigmaM +
        (B / 4) *
          (cosSigma * (-1 + 2 * cos2SigmaM * cos2SigmaM) -
            (B / 6) * cos2SigmaM * (-3 + 4 * sinSigma * sinSigma) * (-3 + 4 * cos2SigmaM * cos2SigmaM)));
    sigmaPrev = sigma;
    sigma = distanceM / (WGS84_B * A) + deltaSigma;
    iter++;
  } while (Math.abs(sigma - sigmaPrev) > 1e-7 && iter < 100);

  if (!Number.isFinite(sigma) || iter >= 100) {
    const fallback = destinationPoint(origin, distanceM / 1000, bearingRad * RAD2DEG);
    return [fallback.lon, fallback.lat];
  }

  const tmp = sinU1 * sinSigma - cosU1 * cosSigma * cosAlpha1;
  const lat2 = Math.atan2(
    sinU1 * cosSigma + cosU1 * sinSigma * cosAlpha1,
    (1 - WGS84_F) * Math.sqrt(sinAlpha * sinAlpha + tmp * tmp),
  );
  const lambda = Math.atan2(sinSigma * sinAlpha1, cosU1 * cosSigma - sinU1 * sinSigma * cosAlpha1);
  const C = (WGS84_F / 16) * cosSqAlpha * (4 + WGS84_F * (4 - 3 * cosSqAlpha));
  const L =
    lambda -
    (1 - C) *
      WGS84_F *
      sinAlpha *
      (sigma + C * sinSigma * (cos2SigmaM + C * cosSigma * (-1 + 2 * cos2SigmaM * cos2SigmaM)));

  const lonDeg = (((lon1 + L) * RAD2DEG + 540) % 360) - 180;
  const latDeg = lat2 * RAD2DEG;
  return [lonDeg, latDeg];
}

function triangleVertexPoint(
  origin: LatLon,
  baseBearingRad: number,
  oppLegM: number,
  adjLegM: number,
  baseLenM: number,
  clockwiseSide: boolean,
): [number, number] {
  const cosAngle = (adjLegM * adjLegM + baseLenM * baseLenM - oppLegM * oppLegM) / (2 * baseLenM * adjLegM);
  const angle = Math.acos(Math.max(-1, Math.min(1, cosAngle)));
  const brng = clockwiseSide ? baseBearingRad + angle : baseBearingRad - angle;
  return vincentyDestination(origin, brng, adjLegM);
}

/**
 * Exact 3-arc analytical FAI 28% sector for base segment p1 -> p2:
 * - Arc 1: oppLeg = 0.28 * P as perimeter P sweeps [base/0.44, base/0.28]
 * - Arc 2: top ellipse (P = base/0.28) as oppLeg sweeps [base, 0.44 * P]
 * - Arc 3: adjLeg = 0.28 * P as perimeter P sweeps [base/0.28, base/0.44]
 */
function buildSingleFaiSector(
  p1: LatLon,
  p2: LatLon,
  clockwiseSide: boolean,
  color: string,
): { color: string; ring: [number, number][] } | null {
  const baseLenM = haversineKm(p1, p2) * 1000;
  if (baseLenM < 10) return null;

  const baseBearingRad = bearingDeg(p1, p2) * DEG2RAD;
  const maxPerimM = baseLenM / FAI_MIN_RATIO;
  const minPerimM = baseLenM / FAI_MAX_RATIO;
  const ring: [number, number][] = [];

  // Arc 1 (Jt in flyxc.app): bottom cusp -> right cusp
  const step1 = (maxPerimM - minPerimM) / FAI_ARC_STEPS;
  for (let k = 0, perim = minPerimM; k < FAI_ARC_STEPS; k++, perim += step1) {
    const opp = FAI_MIN_RATIO * perim;
    const adj = perim - opp - baseLenM;
    ring.push(triangleVertexPoint(p1, baseBearingRad, opp, adj, baseLenM, clockwiseSide));
  }

  // Arc 2 (Yt in flyxc.app): top outer ellipse from right cusp -> left cusp
  const step2 = (maxPerimM * (1 - 3 * FAI_MIN_RATIO)) / FAI_ARC_STEPS;
  for (let k = 0, opp = baseLenM, adj = maxPerimM - baseLenM - baseLenM; k < FAI_ARC_STEPS; k++, opp += step2, adj -= step2) {
    ring.push(triangleVertexPoint(p1, baseBearingRad, opp, adj, baseLenM, clockwiseSide));
  }

  // Arc 3 (Xt in flyxc.app): left cusp -> back to bottom cusp
  const step3 = (maxPerimM - minPerimM) / FAI_ARC_STEPS;
  for (let k = 0, perim = maxPerimM; k < FAI_ARC_STEPS; k++, perim -= step3) {
    const adj = FAI_MIN_RATIO * perim;
    const opp = perim - adj - baseLenM;
    ring.push(triangleVertexPoint(p1, baseBearingRad, opp, adj, baseLenM, clockwiseSide));
  }

  if (ring.length < 3) return null;
  ring.push(ring[0]);
  return { color, ring };
}

/**
 * Generates exact 28% FAI triangle sector polygons for all 3 legs of a triangle (matching flyxc.app's Rt):
 * - Leg 0 (tp1 -> tp2): #ff0000 (Red, opposite tp3)
 * - Leg 1 (tp2 -> tp3): #00ff00 (Green, opposite tp1)
 * - Leg 2 (tp3 -> tp1): #0000ff (Blue, opposite tp2)
 * Zero-length legs (e.g., on 3-point closed [A, B, A] -> [A, B, B]) are cleanly omitted so the
 * two opposite-side sectors appear immediately on both sides of the base leg.
 */
export function buildFaiSectorsForTriangle(
  tp1: LatLon,
  tp2: LatLon,
  tp3: LatLon,
): Array<{ color: string; ring: [number, number][] }> {
  const v1Lat = tp1.lat - tp2.lat;
  const v1Lon = tp1.lon - tp2.lon;
  const v2Lat = tp3.lat - tp2.lat;
  const v2Lon = tp3.lon - tp2.lon;
  const clockwiseSide = v1Lat * v2Lon - v1Lon * v2Lat < 0;

  const legs: Array<[LatLon, LatLon, string]> = [
    [tp1, tp2, FAI_SECTOR_COLORS[0]],
    [tp2, tp3, FAI_SECTOR_COLORS[1]],
    [tp3, tp1, FAI_SECTOR_COLORS[2]],
  ];

  const sectors: Array<{ color: string; ring: [number, number][] }> = [];
  for (const [a, b, color] of legs) {
    const poly = buildSingleFaiSector(a, b, clockwiseSide, color);
    if (poly) sectors.push(poly);
  }
  return sectors;
}
