// Procedurally generated geometric accuracy drills, in 1600 × 1000 document space.
import { mulberry32 } from '../engine/brushes';

export type DrillShape = 'lines' | 'circles' | 'scurves' | 'boxes';

export interface DrillTarget {
  shape: DrillShape;
  title: string;
  tip: string;
  path: string;
}

const f = (n: number) => Math.round(n * 10) / 10;

function ellipsePath(cx: number, cy: number, rx: number, ry: number, rotDeg: number): string {
  const r = (rotDeg * Math.PI) / 180;
  const c = Math.cos(r);
  const s = Math.sin(r);
  const map = (u: number, v: number) => [cx + u * rx * c - v * ry * s, cy + u * rx * s + v * ry * c];
  const k = 0.5522847498;
  const pts = [
    [1, 0],
    [1, k, k, 1, 0, 1],
    [-k, 1, -1, k, -1, 0],
    [-1, -k, -k, -1, 0, -1],
    [k, -1, 1, -k, 1, 0],
  ];
  const [sx, sy] = map(1, 0);
  let d = `M ${f(sx)} ${f(sy)}`;
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i];
    const a = map(p[0], p[1]);
    const b = map(p[2], p[3]);
    const e = map(p[4], p[5]);
    d += ` C ${f(a[0])} ${f(a[1])} ${f(b[0])} ${f(b[1])} ${f(e[0])} ${f(e[1])}`;
  }
  return d + ' Z';
}

export function generateDrill(shape: DrillShape, seed: number): DrillTarget {
  const rnd = mulberry32(seed);
  const R = (a: number, b: number) => a + rnd() * (b - a);
  switch (shape) {
    case 'lines': {
      const len = R(450, 1100);
      const ang = R(0, Math.PI);
      const cx = R(500, 1100);
      const cy = R(350, 650);
      const dx = (Math.cos(ang) * len) / 2;
      const dy = Math.max(-380, Math.min(380, (Math.sin(ang) * len) / 2));
      return {
        shape,
        title: 'Straight line',
        tip: 'Ghost it twice, then commit in one confident stroke.',
        path: `M ${f(cx - dx)} ${f(cy - dy)} L ${f(cx + dx)} ${f(cy + dy)}`,
      };
    }
    case 'circles': {
      const rx = R(130, 320);
      const ry = rx * R(0.35, 1);
      return {
        shape,
        title: ry / rx > 0.9 ? 'Circle' : 'Ellipse',
        tip: 'Draw from the shoulder and go around twice; round ends, never pointy.',
        path: ellipsePath(R(600, 1000), R(420, 580), rx, ry, R(-50, 50)),
      };
    }
    case 'scurves': {
      const x0 = R(220, 420);
      const x1 = R(1180, 1380);
      const y0 = R(300, 700);
      const y1 = R(300, 700);
      const amp = R(220, 360);
      const d = `M ${f(x0)} ${f(y0)} C ${f(x0 + (x1 - x0) * 0.35)} ${f(y0 - amp)} ${f(x0 + (x1 - x0) * 0.65)} ${f(y1 + amp)} ${f(x1)} ${f(y1)}`;
      return { shape, title: 'S-curve', tip: 'Keep the speed even through the turn; do not slow down at the middle.', path: d };
    }
    case 'boxes': {
      const yaw = R(0.25, 1.3);
      const pitch = R(0.2, 0.75);
      const size = R(190, 270);
      const cx = R(700, 900);
      const cy = 500;
      const verts: number[][] = [];
      for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) verts.push([x, y, z]);
      const proj = verts.map(([x, y, z]) => {
        // Rotate around Y (yaw) then X (pitch); simple weak perspective.
        const x1 = x * Math.cos(yaw) + z * Math.sin(yaw);
        const z1 = -x * Math.sin(yaw) + z * Math.cos(yaw);
        const y2 = y * Math.cos(pitch) - z1 * Math.sin(pitch);
        const z2 = y * Math.sin(pitch) + z1 * Math.cos(pitch);
        const persp = 1 / (1 + z2 * 0.12);
        return [cx + x1 * size * persp, cy + y2 * size * persp];
      });
      const edges: [number, number][] = [];
      for (let a = 0; a < 8; a++)
        for (let b = a + 1; b < 8; b++) {
          const diff = verts[a].reduce((n, v, i) => n + (v !== verts[b][i] ? 1 : 0), 0);
          if (diff === 1) edges.push([a, b]);
        }
      const d = edges.map(([a, b]) => `M ${f(proj[a][0])} ${f(proj[a][1])} L ${f(proj[b][0])} ${f(proj[b][1])}`).join(' ');
      return { shape, title: 'Rotated box', tip: 'Draw through the form: hidden edges count too.', path: d };
    }
  }
}
