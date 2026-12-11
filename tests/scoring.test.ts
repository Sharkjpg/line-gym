import { describe, expect, it } from 'vitest';
import { samplePath, parsePath, polylineLength, resample, Point } from '../src/scoring/path';
import { scoreStrokes, gradeFor, lessonScore, distanceToPolylines, PASS_THRESHOLD } from '../src/scoring/accuracy';

const line = (x0: number, y0: number, x1: number, y1: number, n = 60): Point[] =>
  Array.from({ length: n + 1 }, (_, i) => ({ x: x0 + ((x1 - x0) * i) / n, y: y0 + ((y1 - y0) * i) / n }));

const circle = (cx: number, cy: number, r: number, n = 120, from = 0, to = Math.PI * 2): Point[] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const a = from + ((to - from) * i) / n;
    return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) };
  });



// Deterministic pseudo-random jitter.
function jitter(pts: Point[], amp: number, seed = 7): Point[] {
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647) * 2 - 1;
  return pts.map((p) => ({ x: p.x + rnd() * amp, y: p.y + rnd() * amp }));
}

describe('path sampling', () => {
  it('samples a straight line at even spacing with exact length', () => {
    const [pts] = samplePath('M 0 0 L 100 0', 10);
    expect(pts[0]).toEqual({ x: 0, y: 0 });
    expect(pts[pts.length - 1].x).toBeCloseTo(100);
    expect(pts.length).toBe(11);
    expect(polylineLength(pts)).toBeCloseTo(100, 5);
  });

  it('handles relative commands, H/V and closepath', () => {
    const [pts] = samplePath('m 10 10 h 50 v 50 h -50 z', 5);
    expect(polylineLength(pts)).toBeCloseTo(200, 3);
    expect(pts[pts.length - 1]).toEqual({ x: 10, y: 10 });
  });

  it('keeps separate subpaths separate', () => {
    const parts = samplePath('M 0 0 L 10 0 M 100 100 L 110 100', 2);
    expect(parts.length).toBe(2);
    expect(parts[1][0]).toEqual({ x: 100, y: 100 });
  });

  it('measures a cubic circle approximation close to 2πr', () => {
    const k = 0.5522847498 * 100;
    const d = `M 100 0 C 100 ${k} ${k} 100 0 100 C ${-k} 100 -100 ${k} -100 0 C -100 ${-k} ${-k} -100 0 -100 C ${k} -100 100 ${-k} 100 0 Z`;
    const [pts] = samplePath(d, 3);
    expect(polylineLength(pts)).toBeCloseTo(2 * Math.PI * 100, 0);
  });

  it('parses quadratic and smooth curves', () => {
    expect(parsePath('M0 0 Q 50 100 100 0 T 200 0')[0].length).toBe(2);
    expect(parsePath('M0 0 C 0 50 50 50 50 0 S 100 -50 100 0')[0].length).toBe(2);
  });

  it('resample keeps endpoints', () => {
    const r = resample(line(0, 0, 33, 0, 3), 10);
    expect(r[0]).toEqual({ x: 0, y: 0 });
    expect(r[r.length - 1].x).toBeCloseTo(33);
  });
});

describe('stroke accuracy scoring', () => {
  const target = samplePath('M 100 500 L 900 500', 6);

  it('gives 100 for a perfect trace', () => {
    const s = scoreStrokes(target, [line(100, 500, 900, 500)]);
    expect(s.score).toBe(100);
    expect(s.coverage).toBe(1);
    expect(s.avgError).toBeCloseTo(0, 5);
    expect(s.passed).toBe(true);
  });

  it('passes a slightly wobbly but faithful trace', () => {
    const s = scoreStrokes(target, [jitter(line(100, 500, 900, 500, 200), 4)]);
    expect(s.score).toBeGreaterThanOrEqual(85);
    expect(s.passed).toBe(true);
  });

  it('passes a trace offset by half the tolerance (~83)', () => {
    const s = scoreStrokes(target, [line(100, 508, 900, 508)]);
    expect(s.score).toBeGreaterThanOrEqual(80);
    expect(s.score).toBeLessThanOrEqual(86);
    expect(s.avgError).toBeCloseTo(8, 3);
  });

  it('fails a trace offset by a full tolerance', () => {
    const s = scoreStrokes(target, [line(100, 516, 900, 516)]);
    expect(s.score).toBeLessThan(PASS_THRESHOLD);
    expect(s.score).toBeGreaterThan(55);
  });

  it('fails when only half the guide is drawn, even if perfectly', () => {
    const s = scoreStrokes(target, [line(100, 500, 500, 500)]);
    expect(s.coverage).toBeGreaterThan(0.45);
    expect(s.coverage).toBeLessThan(0.56);
    expect(s.passed).toBe(false);
  });

  it('scores a stroke drawn far away as ~0', () => {
    const s = scoreStrokes(target, [line(100, 800, 900, 800)]);
    expect(s.score).toBe(0);
    expect(s.coverage).toBe(0);
  });

  it('is independent of stroke direction', () => {
    const a = scoreStrokes(target, [line(100, 505, 900, 505)]);
    const b = scoreStrokes(target, [line(900, 505, 100, 505)]);
    expect(a.score).toBe(b.score);
  });

  it('is independent of drawing speed (point density)', () => {
    const slow = scoreStrokes(target, [line(100, 506, 900, 506, 800)]);
    const fast = scoreStrokes(target, [line(100, 506, 900, 506, 8)]);
    expect(Math.abs(slow.score - fast.score)).toBeLessThanOrEqual(1);
  });

  it('accepts a guide completed in several strokes', () => {
    const s = scoreStrokes(target, [line(100, 500, 420, 500), line(400, 501, 700, 501), line(690, 499, 900, 499)]);
    expect(s.passed).toBe(true);
    expect(s.score).toBeGreaterThanOrEqual(95);
  });

  it('penalises a stray scribble but does not zero the score', () => {
    const clean = scoreStrokes(target, [line(100, 500, 900, 500)]);
    const withStray = scoreStrokes(target, [line(100, 500, 900, 500), line(300, 700, 400, 760, 20)]);
    expect(withStray.score).toBeLessThan(clean.score);
    expect(withStray.score).toBeGreaterThan(50);
  });

  it('scores curves: matching circle passes, wrong radius fails', () => {
    const k = 0.5522847498 * 200;
    const d = `M 700 500 C 700 ${500 + k} ${500 + k} 700 500 700 C ${500 - k} 700 300 ${500 + k} 300 500 C 300 ${500 - k} ${500 - k} 300 500 300 C ${500 + k} 300 700 ${500 - k} 700 500 Z`;
    const ring = samplePath(d, 6);
    expect(scoreStrokes(ring, [jitter(circle(500, 500, 200, 240), 3)]).passed).toBe(true);
    expect(scoreStrokes(ring, [circle(500, 500, 240, 240)]).passed).toBe(false);
  });

  it('handles multiple target subpaths (needs both drawn for full coverage)', () => {
    const two = samplePath('M 100 300 L 900 300 M 100 700 L 900 700', 6);
    const one = scoreStrokes(two, [line(100, 300, 900, 300)]);
    const both = scoreStrokes(two, [line(100, 300, 900, 300), line(100, 700, 900, 700)]);
    expect(one.passed).toBe(false);
    expect(both.score).toBe(100);
  });

  it('returns 0 for empty input', () => {
    expect(scoreStrokes(target, []).score).toBe(0);
    expect(scoreStrokes([], [line(0, 0, 1, 1)]).score).toBe(0);
    expect(scoreStrokes(target, [[{ x: 100, y: 500 }]]).score).toBe(0);
  });

  it('respects a custom tolerance', () => {
    const tight = scoreStrokes(target, [line(100, 510, 900, 510)], { tolerance: 8 });
    const loose = scoreStrokes(target, [line(100, 510, 900, 510)], { tolerance: 32 });
    expect(loose.score).toBeGreaterThan(tight.score);
  });

  it('distanceToPolylines measures perpendicular distance', () => {
    expect(distanceToPolylines({ x: 500, y: 530 }, target)).toBeCloseTo(30, 5);
    expect(distanceToPolylines({ x: 0, y: 500 }, target)).toBeCloseTo(100, 5);
  });
});

describe('grades', () => {
  it('maps percentages to letter grades', () => {
    expect(gradeFor(97)).toBe('S');
    expect(gradeFor(90)).toBe('A');
    expect(gradeFor(82)).toBe('B');
    expect(gradeFor(71)).toBe('C');
    expect(gradeFor(61)).toBe('D');
    expect(gradeFor(10)).toBe('F');
  });

  it('averages step scores into a lesson score', () => {
    expect(lessonScore([100, 80, 90])).toBe(90);
    expect(lessonScore([])).toBe(0);
  });
});
