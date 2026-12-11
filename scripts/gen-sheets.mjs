// Generates multi-layer SVG construction sheets into assets/sheets/ and prints
// their manifest entries. Every sheet is drawn from scratch here, so it is
// original work released with the app (MIT).
//
// Each sheet has three toggleable layers, matching the app's sheet controls:
//   <g data-layer="construction">  dashed cyan guides (horizon, VPs, axes)
//   <g data-layer="forms">         amber simple forms (boxes, balls, beans)
//   <g data-layer="contour">       off-white finished contour
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join as pjoin } from 'node:path';
import { fileURLToPath } from 'node:url';
import { line, poly, ellipse, ellipseArc, circle, smooth, towardAtX, intersect, capsule, join } from './geometry.mjs';

const root = pjoin(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = pjoin(root, 'assets', 'sheets');
mkdirSync(outDir, { recursive: true });

const STYLE = {
  construction: 'stroke="#22d3ee" stroke-width="2" stroke-dasharray="10 7" opacity="0.75"',
  forms: 'stroke="#f59e0b" stroke-width="2.6" opacity="0.9"',
  contour: 'stroke="#e4e4e7" stroke-width="3.6"',
};

const sheets = [];
function sheet(id, title, category, layers) {
  const g = (name) =>
    `  <g data-layer="${name}" fill="none" stroke-linecap="round" stroke-linejoin="round" ${STYLE[name]}>\n` +
    (layers[name] || []).filter(Boolean).map((d) => `    <path d="${d}"/>`).join('\n') +
    `\n  </g>`;
  const dots = (layers.dots || [])
    .map(([x, y]) => `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="6" fill="#22d3ee"/>`)
    .join('');
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 1000" width="100%" height="100%">\n` +
    `  <title>${title}</title>\n` +
    g('construction') + '\n' +
    (dots ? `  <g data-layer="construction">${dots}</g>\n` : '') +
    g('forms') + '\n' +
    g('contour') + '\n' +
    `  <text x="40" y="970" font-family="system-ui, sans-serif" font-size="22" fill="#71717a">${title} · Line Gym construction sheet</text>\n` +
    `</svg>\n`;
  writeFileSync(pjoin(outDir, `${id}.svg`), svg);
  sheets.push({ id: `sheet-${id}`, file: `sheets/${id}.svg`, title, category, kind: 'sheet', author: 'Line Gym (original)', license: 'MIT' });
}

const P = (x, y) => [x, y];
const mid = (a, b, t = 0.5) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const seg = (a, b) => line(a[0], a[1], b[0], b[1]);

// ───────────────── perspective helpers ─────────────────
/** Two-point box standing on the ground. Returns visible edges, hidden edges and VP guides. */
function box2(front, h, VL, VR, xl, xr) {
  const ft = [front[0], front[1] - h];
  const lb = towardAtX(front, VL, xl);
  const lt = towardAtX(ft, VL, xl);
  const rb = towardAtX(front, VR, xr);
  const rt = towardAtX(ft, VR, xr);
  const bt = intersect(lt, VR, rt, VL);
  const bb = intersect(lb, VR, rb, VL);
  const visible = [poly([lb, front, rb, rt, ft, lt], true), seg(ft, front), poly([lt, bt, rt])];
  const hidden = [seg(lb, bb), seg(rb, bb), seg(bt, bb)];
  const guides = [seg(lt, VL), seg(lb, VL), seg(rt, VR), seg(rb, VR), seg(bt, VL), seg(bt, VR)];
  return { visible, hidden, guides, pts: { front, ft, lb, lt, rb, rt, bt, bb } };
}

// 1 ── One-point perspective room
{
  const VP = P(800, 430);
  const fr = [P(160, 90), P(1440, 90), P(1440, 900), P(160, 900)];
  const t = 0.42;
  const br = fr.map((p) => mid(p, VP, t));
  const construction = [line(0, 430, 1600, 430), ...fr.map((p) => seg(p, VP))];
  // floor tiles converging to the VP
  for (let i = 1; i < 8; i++) construction.push(seg(mid(fr[3], fr[2], i / 8), VP));
  const forms = [poly(br, true), ...fr.map((p, i) => seg(p, br[i]))];
  // doorway on back wall, window on left wall, table box on the floor
  const door = [P(860, br[3][1]), P(860, 520), P(960, 520), P(960, br[3][1])];
  const winL = [mid(P(160, 300), VP, 0.12), mid(P(160, 300), VP, 0.3), mid(P(160, 600), VP, 0.3), mid(P(160, 600), VP, 0.12)];
  const tf = [P(520, 760), P(860, 760), P(860, 830), P(520, 830)];
  const tb = tf.map((p) => mid(p, VP, 0.18));
  construction.push(...tf.map((p) => seg(p, VP)));
  const contour = [
    poly(br, true),
    ...fr.map((p, i) => seg(p, br[i])),
    poly(door),
    poly(winL, true),
    seg(mid(winL[0], winL[1]), mid(winL[3], winL[2])),
    poly([tf[0], tf[1], tf[2], tf[3]], true),
    poly([tf[0], tb[0], tb[1], tf[1]]),
    seg(tf[3], mid(tf[3], VP, 0.05)),
    seg(tf[2], mid(tf[2], VP, 0.05)),
  ];
  forms.push(poly(tb, true));
  sheet('one-point-room', 'One-point room', 'Architecture & Perspective', { construction, forms, contour, dots: [VP] });
}

// 2 ── Two-point perspective boxes
{
  const VL = P(-500, 360);
  const VR = P(2300, 360);
  const a = box2(P(560, 820), 330, VL, VR, 300, 900);
  const b = box2(P(1180, 700), 180, VL, VR, 1000, 1400);
  const c = box2(P(840, 300), 120, VL, VR, 700, 1020); // floating box above the horizon: seen from below
  const construction = [line(0, 360, 1600, 360), ...a.guides, ...b.guides, ...c.guides];
  const forms = [...a.hidden, ...b.hidden, ...c.hidden];
  const contour = [...a.visible, ...b.visible];
  // c sits above eye level, so its underside is visible instead of its top
  const p = c.pts;
  contour.push(poly([p.lt, p.ft, p.rt]), poly([p.lb, p.front, p.rb]), seg(p.lt, p.lb), seg(p.ft, p.front), seg(p.rt, p.rb), poly([p.lb, p.bb, p.rb]));
  sheet('two-point-boxes', 'Two-point boxes', 'Architecture & Perspective', { construction, forms, contour });
}

// 3 ── Three-point tower (worm's-eye view)
{
  const VL = P(-300, 820);
  const VR = P(1900, 820);
  const VZ = P(800, -2200);
  const F = P(820, 930);
  const Ft = mid(F, VZ, 0.22);
  const lb = towardAtX(F, VL, 520);
  const rb = towardAtX(F, VR, 1150);
  const lt = intersect(lb, VZ, Ft, VL);
  const rt = intersect(rb, VZ, Ft, VR);
  const bt = intersect(lt, VR, rt, VL);
  const construction = [line(0, 820, 1600, 820), seg(lb, VZ), seg(rb, VZ), seg(F, VZ), seg(Ft, VL), seg(Ft, VR), seg(lt, VR), seg(rt, VL)];
  const forms = [];
  // floor bands: each storey's lines run to VL / VR along the faces
  for (let i = 1; i < 6; i++) {
    const s = i / 6;
    const fc = mid(F, Ft, s);
    const lc = mid(lb, lt, s);
    const rc = mid(rb, rt, s);
    forms.push(poly([lc, fc, rc]));
  }
  // window columns
  for (let i = 1; i < 4; i++) {
    forms.push(seg(mid(lb, F, i / 4), mid(lt, Ft, i / 4)), seg(mid(F, rb, i / 4), mid(Ft, rt, i / 4)));
  }
  forms.push(poly([lt, bt, rt])); // roof edges sit above eye level, hidden from below
  const contour = [poly([lb, F, rb, rt, Ft, lt], true), seg(F, Ft)];
  sheet('three-point-tower', 'Three-point tower', 'Architecture & Perspective', { construction, forms, contour });
}

// 4 ── Street corner in two-point perspective
{
  const VL = P(-700, 520);
  const VR = P(2100, 520);
  const a = box2(P(700, 900), 560, VL, VR, 120, 1050);
  const b = box2(P(1260, 760), 300, VL, VR, 1120, 1560);
  const construction = [line(0, 520, 1600, 520), ...a.guides, ...b.guides];
  const forms = [...a.hidden];
  const contour = [...a.visible, ...b.visible];
  // windows on the left face of building a
  const { front, ft, lb, lt, rb, rt } = a.pts;
  for (let r = 0; r < 4; r++) {
    for (let col = 0; col < 3; col++) {
      const u0 = 0.15 + col * 0.27;
      const u1 = u0 + 0.14;
      const v0 = 0.12 + r * 0.21;
      const v1 = v0 + 0.12;
      const at = (u, v) => mid(mid(lt, ft, u), mid(lb, front, u), v);
      contour.push(poly([at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1)], true));
      const atR = (u, v) => mid(mid(ft, rt, u), mid(front, rb, u), v);
      contour.push(poly([atR(u0, v0), atR(u1, v0), atR(u1, v1), atR(u0, v1)], true));
    }
  }
  // kerb lines along the street
  forms.push(seg(P(0, 960), towardAtX(P(0, 960), VR, 1600)));
  sheet('street-corner', 'Street corner', 'Architecture & Perspective', { construction, forms, contour });
}

// 5 ── Car from boxes
{
  const VL = P(-400, 420);
  const VR = P(2100, 420);
  const body = box2(P(640, 800), 200, VL, VR, 330, 1330);
  const b = body.pts;
  // cabin: a smaller box sitting on the body's top face, set back from the bonnet
  const onTop = (u, v) => mid(mid(b.lt, b.bt, v), mid(b.ft, b.rt, v), u); // u: front→back along right face, v: left→right
  const cf = mid(b.ft, b.rt, 0.3);
  const cb = mid(b.ft, b.rt, 0.78);
  const cfl = intersect(cf, VL, b.lt, b.bt);
  const cbl = intersect(cb, VL, b.lt, b.bt);
  const ch = 150;
  const up = (p, k = 1) => [p[0], p[1] - ch * k];
  const roofF = up(mid(cf, cb, 0.18));
  const roofB = up(mid(cf, cb, 0.86), 0.97);
  const postL = mid(cfl, cbl, 0.18);
  const roofFL = intersect(roofF, VL, postL, [postL[0], postL[1] - 10]);
  const backL = mid(cfl, cbl, 0.86);
  const roofBL = intersect(roofB, VL, backL, [backL[0], backL[1] - 10]);
  const construction = [line(0, 420, 1600, 420), ...body.guides, seg(cf, VL), seg(cb, VL), seg(roofF, VL), seg(roofB, VL), seg(roofF, VR)];
  const forms = [...body.visible, ...body.hidden, poly([cf, cb, cbl, cfl], true)];
  const ang = (Math.atan2(b.rb[1] - b.front[1], b.rb[0] - b.front[0]) * 180) / Math.PI;
  const wheel = (u) => {
    const c = mid(b.front, b.rb, u);
    return [ellipse(c[0], c[1] - 10, 50, 86, ang), ellipse(c[0], c[1] - 10, 26, 46, ang)];
  };
  const contour = [
    ...body.visible,
    poly([cf, roofF, roofB, cb]),
    poly([cfl, roofFL, roofF]),
    seg(roofFL, roofBL),
    seg(roofBL, roofB),
    seg(mid(roofF, roofB, 0.5), mid(cf, cb, 0.5)),
    ...wheel(0.2), ...wheel(0.8),
    ellipse(mid(b.lb, b.front, 0.25)[0], mid(b.lt, b.ft, 0.3)[1] + 60, 26, 18),
    ellipse(mid(b.lb, b.front, 0.75)[0], mid(b.lt, b.ft, 0.75)[1] + 60, 26, 18),
  ];
  sheet('car-from-boxes', 'Car from boxes', 'Vehicles & Mechanical', { construction, forms, contour });
}

// 6 ── Bicycle, side view
{
  const r = 190;
  const A = P(420, 700); // rear hub
  const B = P(1180, 700); // front hub
  const BB = P(720, 720); // bottom bracket
  const ST = P(660, 430); // seat cluster
  const HT = P(1060, 440); // head tube top
  const HB = P(1090, 520); // head tube bottom
  const construction = [line(160, 700, 1440, 700), line(160, 890, 1440, 890), seg(HT, B), seg(BB, ST), circle(A[0], A[1], r * 0.82), circle(B[0], B[1], r * 0.82)];
  const forms = [circle(A[0], A[1], r), circle(B[0], B[1], r), poly([A, BB, ST], true), poly([ST, HT, HB, BB])];
  const contour = [
    circle(A[0], A[1], r), circle(A[0], A[1], r - 18), circle(B[0], B[1], r), circle(B[0], B[1], r - 18),
    capsule(A, BB, 9), capsule(BB, ST, 10), capsule(A, ST, 8), capsule(ST, HT, 10), capsule(BB, HB, 12), capsule(HT, HB, 13), capsule(HB, B, 8),
    circle(BB[0], BB[1], 34),
    seg(ST, P(640, 380)), poly([P(560, 370), P(700, 365), P(690, 385), P(590, 392)], true),
    smooth([P(1040, 390), HT, P(1000, 410), P(960, 450)]),
    seg(P(1040, 390), P(1100, 380)),
  ];
  sheet('bicycle-side', 'Bicycle side view', 'Vehicles & Mechanical', { construction, forms, contour, dots: [A, B, BB] });
}

// 7 ── Meshing spur gears
{
  const gear = (cx, cy, rp, teeth, phase) => {
    const ro = rp + 22;
    const rr = rp - 24;
    const pts = [];
    for (let i = 0; i < teeth; i++) {
      const a0 = phase + (i / teeth) * Math.PI * 2;
      const w = (Math.PI * 2) / teeth;
      const at = (r, a) => [cx + r * Math.cos(a), cy + r * Math.sin(a)];
      pts.push(at(rr, a0), at(ro, a0 + w * 0.15), at(ro, a0 + w * 0.4), at(rr, a0 + w * 0.55));
    }
    return { outline: poly(pts, true), rp, ro, rr };
  };
  const g1 = gear(560, 500, 260, 24, 0);
  const g2 = gear(560 + 260 + 150, 500, 150, 14, Math.PI / 14 + 0.06);
  const construction = [line(160, 500, 1440, 500), line(560, 140, 560, 860), line(970, 260, 970, 740), circle(560, 500, 260), circle(970, 500, 150)];
  const forms = [circle(560, 500, g1.ro), circle(560, 500, g1.rr), circle(970, 500, g2.ro), circle(970, 500, g2.rr)];
  const spokes = [];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.3;
    spokes.push(capsule([560 + 70 * Math.cos(a), 500 + 70 * Math.sin(a)], [560 + 190 * Math.cos(a), 500 + 190 * Math.sin(a)], 18));
  }
  const contour = [g1.outline, g2.outline, circle(560, 500, 46), circle(970, 500, 34), circle(560, 500, 205), ...spokes];
  sheet('spur-gears', 'Meshing spur gears', 'Vehicles & Mechanical', { construction, forms, contour, dots: [P(560, 500), P(970, 500)] });
}

// 8 ── Cylinders in perspective (engine parts)
{
  const construction = [line(0, 300, 1600, 300)];
  const forms = [];
  const contour = [];
  const cyl = (cx, top, bottom, rx, ry0, ry1) => {
    construction.push(line(cx, top - 60, cx, bottom + 60));
    forms.push(ellipseArc(cx, bottom, rx, ry1, 0, 180, 360));
    contour.push(ellipse(cx, top, rx, ry0), ellipseArc(cx, bottom, rx, ry1, 0, 0, 180), line(cx - rx, top, cx - rx, bottom), line(cx + rx, top, cx + rx, bottom));
  };
  // ellipses open up the further they sit from eye level
  cyl(320, 420, 760, 140, 30, 62);
  cyl(800, 380, 880, 110, 20, 70);
  // stacked pistons
  cyl(1260, 400, 520, 150, 26, 38);
  cyl(1260, 560, 640, 110, 40, 46);
  cyl(1260, 680, 840, 70, 52, 62);
  sheet('cylinders', 'Cylinders and ellipses', 'Vehicles & Mechanical', { construction, forms, contour });
}

// 9 / 10 ── Mannequin gesture poses
function mannequin(id, title, j) {
  const construction = [smooth(j.action), ...j.bones.map(([a, b]) => seg(j.pts[a], j.pts[b]))];
  const forms = [
    ellipse(j.pts.head[0], j.pts.head[1], 52, 64, j.tilt || 0),
    ellipse(j.pts.chest[0], j.pts.chest[1], 78, 104, j.chestTilt || 0),
    ellipse(j.pts.pelvis[0], j.pts.pelvis[1], 70, 52, j.pelvisTilt || 0),
  ];
  const limb = ([a, b], r) => capsule(j.pts[a], j.pts[b], r);
  const contour = [
    ...forms,
    limb(['neck', 'chest'], 22),
    ...[['shL', 'elL'], ['shR', 'elR'], ['elL', 'haL'], ['elR', 'haR']].map((b) => limb(b, 20)),
    ...[['hipL', 'knL'], ['hipR', 'knR'], ['knL', 'ftL'], ['knR', 'ftR']].map((b) => limb(b, 28)),
  ];
  const dots = Object.values(j.pts);
  sheet(id, title, 'Full-Body Poses & Gesture', { construction, forms: forms.slice(), contour, dots });
}

mannequin('gesture-contrapposto', 'Standing contrapposto', {
  action: [[790, 130], [770, 300], [830, 520], [780, 700], [760, 900]],
  pts: {
    head: [790, 170], neck: [790, 245], chest: [780, 330], pelvis: [820, 540],
    shL: [700, 285], shR: [870, 305], elL: [670, 430], elR: [920, 440], haL: [690, 560], haR: [900, 570],
    hipL: [770, 565], hipR: [870, 550], knL: [760, 730], knR: [900, 720], ftL: [760, 900], ftR: [950, 880],
  },
  bones: [['head', 'neck'], ['neck', 'chest'], ['chest', 'pelvis'], ['shL', 'shR'], ['hipL', 'hipR']],
  chestTilt: 8,
  pelvisTilt: -10,
});

mannequin('gesture-running', 'Running stride', {
  action: [[880, 150], [820, 330], [760, 540], [620, 760], [470, 890]],
  pts: {
    head: [880, 190], neck: [860, 260], chest: [830, 340], pelvis: [760, 540],
    shL: [780, 300], shR: [900, 320], elL: [690, 420], elR: [1000, 260], haL: [760, 500], haR: [1080, 200],
    hipL: [720, 560], hipR: [800, 530], knL: [580, 700], knR: [930, 640], ftL: [470, 880], ftR: [920, 820],
  },
  bones: [['head', 'neck'], ['neck', 'chest'], ['chest', 'pelvis'], ['shL', 'shR'], ['hipL', 'hipR']],
  tilt: 12,
  chestTilt: 22,
  pelvisTilt: 16,
});

// 11 ── Loomis head, three-quarter view
{
  const C = P(780, 430);
  const R = 230;
  const construction = [
    circle(C[0], C[1], R),
    ellipseArc(C[0], C[1], R, 70, 0, 0, 180), // brow line around the ball
    ellipseArc(C[0] + 70, C[1], 70, R, 0, -90, 90), // centre line
    line(C[0] + 140, 180, C[0] + 210, 900),
    line(500, C[1] + 40, 1200, C[1] + 40),
    line(500, C[1] + 260, 1200, C[1] + 260),
    line(500, C[1] + 480, 1200, C[1] + 480),
  ];
  const forms = [
    ellipse(C[0] - 70, C[1] + 20, 95, 150, 0), // side plane
    poly([P(C[0] - 120, C[1] + 170), P(C[0] - 20, C[1] + 470), P(C[0] + 150, C[1] + 480), P(C[0] + 250, C[1] + 260)]), // jaw
  ];
  const contour = [
    smooth([P(C[0] + 210, C[1] - 120), P(C[0] + 60, C[1] - R), P(C[0] - 150, C[1] - 180), P(C[0] - R, C[1] + 10), P(C[0] - 170, C[1] + 230), P(C[0] - 60, C[1] + 430), P(C[0] + 120, C[1] + 485), P(C[0] + 200, C[1] + 440), P(C[0] + 230, C[1] + 330)]),
    smooth([P(C[0] + 230, C[1] + 330), P(C[0] + 255, C[1] + 260), P(C[0] + 280, C[1] + 230), P(C[0] + 250, C[1] + 150), P(C[0] + 225, C[1] + 40), P(C[0] + 210, C[1] - 120)]),
    ellipse(C[0] + 120, C[1] + 80, 34, 16, 4),
    ellipse(C[0] + 245, C[1] + 85, 20, 14, 4),
    smooth([P(C[0] + 60, C[1] + 360), P(C[0] + 150, C[1] + 352), P(C[0] + 225, C[1] + 365)]),
    ellipse(C[0] - 90, C[1] + 130, 30, 66, 8),
  ];
  sheet('loomis-three-quarter', 'Loomis head, three-quarter', 'Heads & Portraits', { construction, forms, contour, dots: [C] });
}

// 12 ── Front head proportions
{
  const cx = 800;
  const top = 120;
  const chin = 880;
  const H = chin - top;
  const y = (t) => top + H * t;
  const construction = [line(cx, 80, cx, 920), ...[0.5, 0.375, 0.68, 0.79].map((t) => line(470, y(t), 1130, y(t)))];
  for (let i = 0; i <= 5; i++) construction.push(line(cx - 250 + i * 100, y(0.46), cx - 250 + i * 100, y(0.54)));
  const forms = [ellipse(cx, y(0.4), 250, 300), poly([P(cx - 240, y(0.55)), P(cx - 150, y(0.92)), P(cx, chin), P(cx + 150, y(0.92)), P(cx + 240, y(0.55))])];
  const eye = (ex) => [smooth([P(ex - 55, y(0.5)), P(ex, y(0.475)), P(ex + 55, y(0.5))]), smooth([P(ex - 55, y(0.5)), P(ex, y(0.522)), P(ex + 55, y(0.5))]), circle(ex, y(0.5), 16)];
  const contour = [
    smooth([P(cx, top), P(cx + 200, y(0.06)), P(cx + 250, y(0.3)), P(cx + 240, y(0.56)), P(cx + 190, y(0.8)), P(cx + 90, y(0.96)), P(cx, chin), P(cx - 90, y(0.96)), P(cx - 190, y(0.8)), P(cx - 240, y(0.56)), P(cx - 250, y(0.3)), P(cx - 200, y(0.06))], true),
    ...eye(cx - 100), ...eye(cx + 100),
    smooth([P(cx - 40, y(0.66)), P(cx - 50, y(0.69)), P(cx, y(0.7)), P(cx + 50, y(0.69)), P(cx + 40, y(0.66))]),
    smooth([P(cx - 70, y(0.79)), P(cx, y(0.775)), P(cx + 70, y(0.79))]),
    smooth([P(cx - 155, y(0.44)), P(cx - 100, y(0.43)), P(cx - 45, y(0.445))]),
    smooth([P(cx + 45, y(0.445)), P(cx + 100, y(0.43)), P(cx + 155, y(0.44))]),
  ];
  sheet('head-front-proportions', 'Head proportions, front', 'Heads & Portraits', { construction, forms, contour });
}

// 13 ── Hand block-in
{
  const palm = [P(640, 470), P(900, 440), P(940, 760), P(680, 790)];
  const knuckles = [P(660, 460), P(735, 445), P(812, 440), P(888, 445)];
  const dirs = [[-0.18, -1], [-0.05, -1], [0.08, -1], [0.22, -1]];
  const lens = [[95, 65, 50], [110, 75, 55], [100, 70, 50], [80, 55, 42]];
  const construction = [smooth(knuckles), seg(mid(palm[2], palm[3]), P(780, 180))];
  const forms = [poly(palm, true)];
  const contour = [smooth([P(640, 480), P(660, 640), P(690, 790), P(810, 830), P(930, 770), P(950, 600)])];
  knuckles.forEach((k, i) => {
    let p = k;
    const [dx, dy] = dirs[i];
    const n = Math.hypot(dx, dy);
    lens[i].forEach((L, s) => {
      const q = [p[0] + (dx / n) * L, p[1] + (dy / n) * L];
      forms.push(seg(p, q));
      contour.push(capsule(p, q, 24 - s * 3));
      p = q;
    });
    construction.push(seg(k, p));
  });
  // thumb
  const t0 = P(900, 700);
  const t1 = P(1010, 610);
  const t2 = P(1080, 520);
  const t3 = P(1120, 450);
  forms.push(poly([t0, t1, t2, t3]));
  contour.push(capsule(t0, t1, 34), capsule(t1, t2, 27), capsule(t2, t3, 22));
  construction.push(smooth([t0, t1, t2, t3]));
  sheet('hand-block-in', 'Hand block-in', 'Hands & Anatomy', { construction, forms, contour });
}

// 14 ── Torso: ribcage and pelvis
{
  const construction = [line(800, 100, 800, 900), smooth([P(790, 120), P(820, 400), P(790, 720), P(800, 880)])];
  const forms = [ellipse(800, 360, 190, 230), ellipse(800, 720, 210, 120), line(610, 210, 990, 210), line(560, 640, 1040, 640)];
  const contour = [
    smooth([P(800, 150), P(640, 200), P(600, 360), P(640, 520), P(720, 570), P(800, 540), P(880, 570), P(960, 520), P(1000, 360), P(960, 200)], true),
    smooth([P(600, 660), P(660, 780), P(800, 830), P(940, 780), P(1000, 660), P(900, 620), P(800, 640), P(700, 620)], true),
    smooth([P(800, 560), P(790, 600), P(800, 640)]),
    smooth([P(560, 210), P(520, 300), P(540, 420)]),
    smooth([P(1040, 210), P(1080, 300), P(1060, 420)]),
  ];
  sheet('torso-ribcage-pelvis', 'Ribcage and pelvis masses', 'Hands & Anatomy', { construction, forms, contour });
}

// 15 ── Sitting cat
{
  const construction = [circle(760, 300, 110), circle(760, 640, 230), line(520, 880, 1160, 880), seg(P(760, 300), P(760, 880))];
  const forms = [ellipse(760, 640, 230, 240), ellipse(760, 300, 110, 100), poly([P(680, 230), P(700, 140), P(740, 210)]), poly([P(780, 210), P(830, 140), P(840, 230)]), capsule(P(720, 760), P(720, 880), 40), capsule(P(820, 760), P(820, 880), 40)];
  const contour = [
    smooth([P(690, 220), P(700, 140), P(745, 205), P(775, 205), P(830, 140), P(840, 225), P(870, 300), P(840, 380), P(900, 470), P(990, 640), P(960, 820), P(870, 880), P(650, 880), P(560, 820), P(530, 640), P(620, 470), P(680, 380), P(650, 300)], true),
    smooth([P(960, 820), P(1060, 860), P(1120, 800), P(1100, 740)]),
    ellipse(720, 300, 16, 10), ellipse(800, 300, 16, 10),
    smooth([P(745, 340), P(760, 350), P(775, 340)]),
    seg(P(720, 700), P(720, 880)), seg(P(800, 700), P(800, 880)),
  ];
  sheet('cat-sitting', 'Sitting cat', 'Animals', { construction, forms, contour });
}

// 16 ── Horse from beans
{
  const construction = [line(160, 870, 1440, 870), smooth([P(1160, 220), P(1040, 380), P(800, 440), P(520, 430), P(330, 560)])];
  const forms = [
    ellipse(1000, 470, 170, 130, -10), // chest mass
    ellipse(560, 470, 160, 125, 5), // hindquarters
    ellipse(1190, 260, 110, 55, 50), // head
    capsule(P(1060, 380), P(1160, 260), 60), // neck
  ];
  const leg = (a, b, c) => [capsule(a, b, 30), capsule(b, c, 18)];
  const legs = [
    ...leg(P(980, 560), P(980, 720), P(990, 870)),
    ...leg(P(1060, 560), P(1080, 720), P(1100, 870)),
    ...leg(P(520, 560), P(470, 720), P(500, 870)),
    ...leg(P(610, 560), P(620, 720), P(600, 870)),
  ];
  forms.push(...legs);
  const contour = [
    smooth([P(420, 420), P(560, 350), P(760, 380), P(940, 350), P(1060, 280), P(1130, 180), P(1200, 190), P(1290, 330), P(1240, 350), P(1160, 320), P(1120, 420), P(1150, 560), P(1080, 600), P(980, 590), P(760, 600), P(600, 610), P(450, 560), P(400, 480)]),
    smooth([P(410, 440), P(340, 520), P(320, 640), P(350, 700)]),
    ...legs,
  ];
  sheet('horse-beans', 'Horse from beans', 'Animals', { construction, forms, contour });
}

// 17 ── Tank from boxes (two-point perspective)
{
  const VL = P(-900, 380);
  const VR = P(2500, 380);
  const hull = box2(P(820, 780), 130, VL, VR, 260, 1060);
  const tb = mid(hull.pts.ft, hull.pts.lt, 0.3);
  const tur = box2(tb, 80, VL, VR, towardAtX(tb, VL, 470)[0], 960);
  const gunFrom = mid(mid(tur.pts.front, tur.pts.ft), mid(tur.pts.rb, tur.pts.rt));
  const gunTo = towardAtX(gunFrom, VR, 1450);
  const trA = mid(hull.pts.lb, hull.pts.front, 0.02);
  const trB = mid(hull.pts.lb, hull.pts.front, 0.98);
  const construction = [line(0, 380, 1600, 380), ...hull.guides, ...tur.guides.slice(0, 2), seg(gunFrom, towardAtX(gunFrom, VR, 1600))];
  const wheels = [0.14, 0.32, 0.5, 0.68, 0.86].map((t) => mid(P(trA[0], trA[1] + 24), P(trB[0], trB[1] + 24), t));
  const forms = [...hull.visible, ...hull.hidden, ...tur.visible, ...wheels.map(([x, y], i) => ellipse(x, y, 16 + i * 2, 26 + i * 2.5)), smooth([P(trA[0] - 20, trA[1] - 6), P(trB[0] + 10, trB[1] - 6), P(trB[0] + 34, trB[1] + 26), P(trB[0] - 4, trB[1] + 56), P(trA[0] + 6, trA[1] + 48), P(trA[0] - 28, trA[1] + 20)], true)];
  const g1 = mid(hull.pts.ft, hull.pts.lt, 0.12);
  const g2 = mid(hull.pts.ft, hull.pts.front, 0.45);
  const g3 = mid(hull.pts.ft, hull.pts.rt, 0.2);
  const contour = [
    poly([hull.pts.lb, hull.pts.front, hull.pts.rb, hull.pts.rt, g3, g1, hull.pts.lt], true), poly([g1, g2, g3]), seg(g2, hull.pts.front),
    ...tur.visible,
    line(gunFrom[0], gunFrom[1] - 8, gunTo[0], gunTo[1] - 8), line(gunFrom[0], gunFrom[1] + 8, gunTo[0], gunTo[1] + 8), line(gunTo[0], gunTo[1] - 8, gunTo[0], gunTo[1] + 8),
  ];
  sheet('tank-boxes', 'Tank from boxes', 'Tanks, Warplanes & Warships', { construction, forms, contour, dots: [] });
}

// 18 ── Jet from a cylinder and triangles (top view)
{
  const m = (pts) => pts.map(([x, y]) => [1600 - x, y]);
  const construction = [line(800, 60, 800, 950), line(300, 600, 1300, 600), line(560, 860, 1040, 860)];
  const wing = [P(862, 430), P(1300, 690), P(1300, 730), P(866, 700)];
  const tail = [P(858, 780), P(1050, 870), P(1050, 900), P(855, 885)];
  const forms = [capsule(P(800, 200), P(800, 860), 62), poly(wing, true), poly(m(wing), true), poly(tail, true), poly(m(tail), true), ellipse(800, 270, 26, 72)];
  const contour = [
    smooth([P(800, 110), P(836, 250), P(858, 400), P(866, 650), P(852, 890), P(748, 890), P(734, 650), P(742, 400), P(764, 250)], true),
    poly(wing), poly(m(wing)), poly(tail), poly(m(tail)), ellipse(800, 270, 24, 68),
    poly([P(828, 690), P(846, 690), P(870, 890), P(850, 890)], true), poly(m([P(828, 690), P(846, 690), P(870, 890), P(850, 890)]), true),
  ];
  sheet('jet-construction', 'Fighter jet from simple shapes', 'Tanks, Warplanes & Warships', { construction, forms, contour, dots: [P(800, 600)] });
}

// 19 ── Warship from stacked boxes (side view)
{
  const construction = [line(80, 660, 1520, 660), line(80, 470, 1520, 470), line(805, 160, 805, 700)];
  const forms = [
    poly([P(200, 660), P(200, 585), P(1420, 545), P(1380, 660)], true),
    poly([P(600, 585), P(600, 520), P(980, 520), P(980, 580)], true),
    poly([P(690, 520), P(690, 452), P(900, 452), P(900, 520)], true),
    poly([P(750, 452), P(750, 384), P(860, 384), P(860, 452)], true),
    poly([P(380, 584), P(380, 546), P(500, 546), P(500, 584)], true),
    poly([P(1050, 572), P(1050, 488), P(1170, 488), P(1170, 572)], true),
    poly([P(1205, 568), P(1205, 534), P(1320, 534), P(1320, 568)], true),
  ];
  const contour = [
    line(200, 660, 1380, 660), line(200, 660, 205, 586), smooth([P(205, 586), P(700, 580), P(1200, 568), P(1420, 540)]), line(1420, 540, 1378, 660),
    poly([P(600, 581), P(600, 520), P(980, 520), P(980, 578)]), poly([P(690, 520), P(690, 452), P(900, 452), P(900, 520)]), poly([P(750, 452), P(750, 384), P(860, 384), P(860, 452)]),
    poly([P(920, 520), P(934, 410), P(994, 410), P(1002, 520)]), line(805, 384, 805, 200), line(765, 240, 845, 240),
    poly([P(380, 583), P(394, 546), P(486, 546), P(500, 582)]), poly([P(1060, 520), P(1074, 488), P(1158, 488), P(1170, 520)]), poly([P(1205, 568), P(1220, 534), P(1306, 534), P(1320, 566)]),
    line(394, 562, 250, 556), line(1158, 500, 1310, 490), line(1306, 548, 1450, 538),
  ];
  sheet('warship-boxes', 'Battleship from stacked boxes', 'Tanks, Warplanes & Warships', { construction, forms, contour, dots: [] });
}

writeFileSync(pjoin(root, 'assets', 'sheets', 'sheets.json'), JSON.stringify(sheets, null, 2) + '\n');
console.log(`wrote ${sheets.length} sheets`);
