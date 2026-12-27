// Exercise the memory study transitions with explicit times, so no real or fake timers are needed.
import { expect, it } from 'vitest';
import { stageRefVisible } from '../src/modes/guideHold';
import { keepStudy, pressStudy, STUDY_OFF, STUDY_SECONDS, studyLabel, tickStudy } from '../src/modes/memoryStudy';

const looking = pressStudy(STUDY_OFF, 'a', 1000);

// The look lasts through the last millisecond before the end time and hides exactly on it.
it('looks until exactly 30 s, then hides', () => {
  expect(tickStudy(looking, 30_999)).toBe(looking);
  expect(studyLabel(looking, 30_999)).toBe('Look: 1 s');
  expect(tickStudy(looking, 31_000).phase).toBe('hidden');
});

// Each offered length keeps the same deadline rule, including when the tick is late.
it('hides each offered length on its own deadline', () => {
  expect(STUDY_SECONDS).toEqual([10, 30, 60]);
  // Start at 1000 ms, then probe just before, exactly at and well after each end time.
  for (const seconds of STUDY_SECONDS) {
    const s = pressStudy(STUDY_OFF, 'a', 1000, seconds);
    const end = 1000 + seconds * 1000;
    expect(tickStudy(s, end - 1)).toBe(s);
    expect(tickStudy(s, end).phase).toBe('hidden');
    expect(tickStudy(s, end + 5000).phase).toBe('hidden');
  }
});

// The idle button must not advertise one length, and a started look must count from the chosen one.
it('labels idle without a length, and a look with the chosen one', () => {
  expect(studyLabel(STUDY_OFF, 1000)).toBe('Memory study');
  // Each offered length shows in full on the first frame of its look.
  for (const seconds of STUDY_SECONDS) expect(studyLabel(pressStudy(STUDY_OFF, 'a', 1000, seconds), 1000)).toBe(`Look: ${seconds} s`);
});

// Ticks can arrive late, so an overdue look must show zero seconds and still hide.
it('hides on a late tick, and never counts below zero before it', () => {
  expect(studyLabel(looking, 90_000)).toBe('Look: 0 s');
  expect(tickStudy(looking, 90_000).phase).toBe('hidden');
});

// Two more presses walk a running look through hidden and back to off.
it('hides early, then reveals and ends', () => {
  const hidden = pressStudy(looking, 'a', 2000);
  expect(studyLabel(hidden, 2000)).toBe('Reveal');
  expect(studyLabel(pressStudy(hidden, 'a', 3000), 3000)).toBe('Memory study');
});

// A study belongs to one reference: keep it for the same id, drop it for another or none.
it('resets when the reference changes or goes away', () => {
  expect(keepStudy(looking, 'a')).toBe(looking);
  expect(keepStudy(looking, 'b')).toBe(STUDY_OFF);
  expect(keepStudy(pressStudy(looking, 'a', 2000), undefined)).toBe(STUDY_OFF);
});

it('masks the overlay and split pane whether or not V is held', () => {
  // A hidden study wins over every V and split combination.
  for (const held of [true, false]) for (const split of [true, false]) expect(stageRefVisible(true, held, split, 'hidden')).toBe(false);
  // Looking shows even an H-hidden reference; ending restores the chosen setting.
  expect(stageRefVisible(false, false, false, 'looking')).toBe(true);
  expect(stageRefVisible(false, false, false, 'off')).toBe(false);
});
