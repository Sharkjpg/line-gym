// Memory study: the pure off -> looking -> hidden -> off state machine. Callers pass the time in and own the timer.

// One state per phase: only a look carries an end time, and every active phase remembers which reference it belongs to.
export type MemoryStudy = { phase: 'off' } | { phase: 'looking'; refId: string; endsAt: number } | { phase: 'hidden'; refId: string };
export const STUDY_OFF: MemoryStudy = { phase: 'off' };

/** A button press starts a 30 s look, hides early, or reveals and ends the study. */
export function pressStudy(s: MemoryStudy, refId: string, now: number): MemoryStudy {
  if (s.phase === 'off') return { phase: 'looking', refId, endsAt: now + 30_000 };
  return s.phase === 'looking' ? { phase: 'hidden', refId: s.refId } : STUDY_OFF;
}

/** Hide once the stored end time is reached, however late this tick arrives. */
export function tickStudy(s: MemoryStudy, now: number): MemoryStudy {
  return s.phase === 'looking' && now >= s.endsAt ? { phase: 'hidden', refId: s.refId } : s;
}

/** End a study whose reference was changed or removed, or is no longer in the tracing studio (no id). */
export function keepStudy(s: MemoryStudy, refId: string | undefined): MemoryStudy {
  return s.phase !== 'off' && s.refId !== refId ? STUDY_OFF : s;
}

/** Button text; seconds come from the end time, so missed ticks cannot stretch the countdown. */
export function studyLabel(s: MemoryStudy, now: number) {
  if (s.phase === 'looking') return `Look: ${Math.max(0, Math.ceil((s.endsAt - now) / 1000))} s`;
  return s.phase === 'hidden' ? 'Reveal' : 'Memory study';
}
