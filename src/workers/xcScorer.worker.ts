import type { LatLon, LeagueCode, XCScore } from '../types/flyxc';
import { scorePoints } from '../lib/xcScorer';

interface ScoreRequest {
  id: number;
  points: LatLon[];
  league: LeagueCode;
}

interface ScoreResponse {
  id: number;
  score: XCScore | null;
  error?: string;
}

self.onmessage = (ev: MessageEvent<ScoreRequest>) => {
  const { id, points, league } = ev.data;
  try {
    const score = scorePoints(points, league);
    const resp: ScoreResponse = { id, score };
    self.postMessage(resp);
  } catch (err) {
    const resp: ScoreResponse = {
      id,
      score: null,
      error: err instanceof Error ? err.message : 'Scoring failed',
    };
    self.postMessage(resp);
  }
};
