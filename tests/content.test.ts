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
  it('has at least 20 lessons covering every group', () => {
    expect(lessons.length).toBeGreaterThanOrEqual(20);
    const groups = new Set(lessons.map((l) => l.category));
    for (const g of ['Fundamentals', 'Heads & Portraits', 'Anatomy & Gesture', 'Objects & Animals', 'Shading', 'Tanks, Planes & Ships', 'Full Scenes']) expect(groups).toContain(g);
    expect(lessons.filter((l) => l.category === 'Shading').length).toBeGreaterThanOrEqual(3);
    expect(lessons.filter((l) => l.category === 'Full Scenes').length).toBeGreaterThanOrEqual(2);
  });

  it('gives every lesson 5 to 7 steps (full scenes 10 to 16) with a title and one-sentence tip', () => {
    for (const l of lessons) {
      const full = l.category === 'Full Scenes';
      expect(l.steps.length, l.id).toBeGreaterThanOrEqual(full ? 10 : 5);
      expect(l.steps.length, l.id).toBeLessThanOrEqual(full ? 16 : 7);
      for (const s of l.steps) {
        expect(s.title.length).toBeGreaterThan(0);
        expect(s.tip.trim().endsWith('.'), `${l.id}: ${s.tip}`).toBe(true);
      }
    }
  });

  it('takes every full scene from sketch through ink to shading, in that order', () => {
    const order = ['Sketch', 'Block-in', 'Ink', 'Shading'];
    for (const l of lessons.filter((x) => x.category === 'Full Scenes')) {
      const phases = l.steps.map((s: { phase?: string }) => s.phase);
      expect(phases[0], l.id).toBe('Sketch');
      expect(phases.at(-1), l.id).toBe('Shading');
      for (let i = 1; i < phases.length; i++) expect(order.indexOf(phases[i]), `${l.id} step ${i + 1}`).toBeGreaterThanOrEqual(order.indexOf(phases[i - 1]));
      // Sketch on the pencil (construction layer), ink with the liner.
      for (const s of l.steps) expect(s.tool, `${l.id}: ${s.title}`).toBe(s.phase === 'Sketch' || s.phase === 'Block-in' ? 'pencil' : 'liner');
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

  it('ships 60 or more references across all seven categories', () => {
    expect(manifest.length).toBeGreaterThanOrEqual(60);
    expect(new Set(manifest.map((m: { category: string }) => m.category)).size).toBe(7);
  });

  it('has tank, warplane and warship photos', () => {
    const mil = manifest.filter((m: { category: string; kind: string }) => m.category === 'Tanks, Warplanes & Warships' && m.kind === 'photo');
    expect(mil.length).toBeGreaterThanOrEqual(12);
    for (const word of ['Abrams', 'Sherman', 'Mustang', 'F-22', 'Battleship', 'Destroyer']) expect(mil.some((m: { title: string }) => m.title.includes(word)), word).toBe(true);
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
