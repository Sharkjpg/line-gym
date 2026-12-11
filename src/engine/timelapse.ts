// Timelapse schedule: lays a drawing's history out on a time line for replay.
//
// The pause between strokes is shortened to GAP so a long session plays back
// quickly; within a stroke the pen's real timing is kept.

import type { LogEntry } from './types';

export const GAP = 140;

export interface Ev {
  entry: LogEntry;
  start: number;
  dur: number;
}

/** Lay the history out on a compressed time line. */
export function buildSchedule(log: LogEntry[]): { events: Ev[]; total: number } {
  const events: Ev[] = [];
  let t = 0;
  for (const entry of log) {
    if (entry.kind === 'clear') {
      events.push({ entry, start: t, dur: 0 });
      t += GAP * 2;
      continue;
    }
    const pts = entry.stroke.points;
    const lastT = pts[pts.length - 1]?.t;
    // Strokes saved before timing was recorded play at ~8 ms per point.
    const dur = Math.max(40, lastT && lastT > 0 ? lastT : pts.length * 8);
    events.push({ entry, start: t, dur });
    t += dur + GAP;
  }
  return { events, total: Math.max(1, t) };
}

