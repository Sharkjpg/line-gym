import { describe, expect, it } from 'vitest';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { samplePath } from '../src/scoring/path';
import { scoreStrokes } from '../src/scoring/accuracy';

const root = join(__dirname, '..');
const lessonDir = join(root, 'assets', 'lessons');
const lessons = readdirSync(lessonDir)
  .filter((f) => f.endsWith('.json'))
  .map((f) => JSON.parse(readFileSync(join(lessonDir, f), 'utf8')));

describe('lesson curriculum', () => {
  it('has at least 12 lessons covering the four groups', () => {
    expect(lessons.length).toBeGreaterThanOrEqual(12);
    const groups = new Set(lessons.map((l) => l.category));
    for (const g of ['Fundamentals', 'Heads & Portraits', 'Anatomy & Gesture', 'Objects & Animals']) expect(groups).toContain(g);
  });

  it('gives every lesson 5 to 7 steps with a title and one-sentence tip', () => {
    for (const l of lessons) {
      expect(l.steps.length, l.id).toBeGreaterThanOrEqual(5);
      expect(l.steps.length, l.id).toBeLessThanOrEqual(7);
      for (const s of l.steps) {
        expect(s.title.length).toBeGreaterThan(0);
        expect(s.tip.trim().endsWith('.'), `${l.id}: ${s.tip}`).toBe(true);
      }
    }
  });

  it('keeps every guide path parseable and inside the 1600 × 1000 page', () => {
    for (const l of lessons) {
      for (const s of l.steps) {
        const polys = samplePath(s.path, 6);
        expect(polys.length, `${l.id} / ${s.title}`).toBeGreaterThan(0);
        for (const poly of polys) {
          for (const p of poly) {
            expect(Number.isFinite(p.x) && Number.isFinite(p.y)).toBe(true);
            expect(p.x).toBeGreaterThanOrEqual(0);
            expect(p.x).toBeLessThanOrEqual(1600);
            expect(p.y).toBeGreaterThanOrEqual(0);
            expect(p.y).toBeLessThanOrEqual(1000);
          }
        }
      }
    }
  });

  it('scores a perfect trace of every step at 99% or more', () => {
    for (const l of lessons) {
      for (const s of l.steps) {
        const target = samplePath(s.path, 6);
        const res = scoreStrokes(target, target, { tolerance: s.tolerance });
        expect(res.score, `${l.id} / ${s.title}`).toBeGreaterThanOrEqual(99);
      }
    }
  });
});

describe('reference library', () => {
  const manifest = JSON.parse(readFileSync(join(root, 'assets', 'references', 'manifest.json'), 'utf8'));
  const sources = JSON.parse(readFileSync(join(root, 'assets', 'references', 'sources.json'), 'utf8'));
  const credits = readFileSync(join(root, 'CREDITS.md'), 'utf8');

  it('ships 40 or more references across all six categories', () => {
    expect(manifest.length).toBeGreaterThanOrEqual(40);
    expect(new Set(manifest.map((m: { category: string }) => m.category)).size).toBe(6);
  });

  it('has a file on disk for every entry', () => {
    for (const m of manifest) {
      const p = m.file.startsWith('sheets/') ? join(root, 'assets', m.file) : join(root, 'assets', 'references', m.file);
      expect(existsSync(p), m.file).toBe(true);
    }
  });

  it('credits every photo with its author, a public-domain license and a source page', () => {
    for (const s of sources) {
      expect(s.license).toMatch(/^(Public domain|CC0)/);
      expect(s.author.length).toBeGreaterThan(0);
      expect(s.source).toMatch(/^https:\/\/commons\.wikimedia\.org\/wiki\/File:/);
      expect(credits).toContain(s.file);
    }
  });

  it('gives every construction sheet its three toggleable layers', () => {
    for (const m of manifest.filter((x: { kind: string }) => x.kind === 'sheet')) {
      const svg = readFileSync(join(root, 'assets', m.file), 'utf8');
      for (const layer of ['construction', 'forms', 'contour']) expect(svg, m.file).toContain(`data-layer="${layer}"`);
      expect(svg).not.toContain('NaN');
    }
  });
});
