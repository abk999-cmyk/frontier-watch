import { useSyncExternalStore } from 'react';
import type { ScoreRecord } from '../../../shared/types.ts';
import { indexScores, type ScoreIndex } from '../../lib/scores.ts';

/** True while the media query matches (so a view renders only its phone or its desktop DOM). */
export function useMedia(query: string, ssr = true): boolean {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(query);
      m.addEventListener('change', cb);
      return () => m.removeEventListener('change', cb);
    },
    () => window.matchMedia(query).matches,
    () => ssr,
  );
}

/** One score index per scores.json load, shared by the matrix, the leaderboard's full-data
 *  mode and the model sheet (indexing 4k records once, not per mount). */
const indexes = new WeakMap<ScoreRecord[], ScoreIndex>();
export function scoreIndex(records: ScoreRecord[]): ScoreIndex {
  let idx = indexes.get(records);
  if (!idx) indexes.set(records, (idx = indexScores(records)));
  return idx;
}
