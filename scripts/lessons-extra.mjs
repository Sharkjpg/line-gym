// Lessons added in 1.1: shading, tanks / warplanes / warships, and full battle scenes.
// Imported by gen-lessons.mjs; every path lives in the 1600 × 1000 document space.
import {
  line, poly, ellipse, ellipseArc, circle, smooth, capsule, towardAtX, intersect, join,
  inPoly, inEllipse, ellipsePts, hatch,
} from './geometry.mjs';

const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const seg = (a, b) => line(a[0], a[1], b[0], b[1]);
const mirrorX = (pts, cx = 800) => pts.map(([x, y]) => [2 * cx - x, y]);
const bboxOf = (pts, pad = 2) => [
  Math.min(...pts.map((p) => p[0])) - pad,
  Math.min(...pts.map((p) => p[1])) - pad,
  Math.max(...pts.map((p) => p[0])) + pad,
  Math.max(...pts.map((p) => p[1])) + pad,
];
/** Polyline runs of pts that pass keep(x, y), as one path. */
function visibleRuns(pts, keep) {
  const runs = [];
  let cur = [];
  for (const p of pts) {
    if (keep(p[0], p[1])) cur.push(p);
    else if (cur.length) { runs.push(cur); cur = []; }
  }
  if (cur.length) runs.push(cur);
  // Join a run that wraps past the start of a closed loop.
  if (runs.length > 1 && keep(...pts[0]) && keep(...pts[pts.length - 1])) runs[0] = [...runs.pop(), ...runs[0]];
  return join(...runs.filter((r) => r.length > 1).map((r) => poly(r)));
}
const hatchPoly = (pts, angle, spacing, opts) => hatch((x, y) => inPoly(pts, x, y), angle, spacing, bboxOf(pts), opts);

/** Two-point box standing on the ground: returns its corner points. */
function box2(front, h, VL, VR, xl, xr) {
  const ft = [front[0], front[1] - h];
  const lb = towardAtX(front, VL, xl);
  const lt = towardAtX(ft, VL, xl);
  const rb = towardAtX(front, VR, xr);
  const rt = towardAtX(ft, VR, xr);
  const bt = intersect(lt, VR, rt, VL);
  const bb = intersect(lb, VR, rb, VL);
  return { front, ft, lb, lt, rb, rt, bt, bb };
}
/** Visible edges of a box2: silhouette, front corner and the two top edges meeting at the back. */
const boxEdges = (b) => join(poly([b.lb, b.front, b.rb, b.rt, b.ft, b.lt], true), seg(b.ft, b.front), poly([b.lt, b.bt, b.rt]));

/** Spiky burst outline for explosions and gun flashes. */
function burst(cx, cy, r1, r2, n, rot = 0) {
  const pts = [];
  for (let i = 0; i < n * 2; i++) {
    const a = ((rot + (i * 180) / n) * Math.PI) / 180;
    const r = i % 2 === 0 ? r1 * (0.85 + 0.15 * Math.sin(i * 1.7)) : r2;
    pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.85]);
  }
  return pts;
}

export function addExtraLessons(add, step) {
  // ───────────────────────── Shading ─────────────────────────
  {
    const x0 = 200;
    const w = 240;
    const y0 = 300;
    const y1 = 540;
    const cell = (i) => [[x0 + i * w, y0], [x0 + (i + 1) * w, y0], [x0 + (i + 1) * w, y1], [x0 + i * w, y1]];
    const cells = (from) => (x, y) => x > x0 + from * w + 6 && x < x0 + 5 * w - 6 && y > y0 + 6 && y < y1 - 6 && Math.floor((x - x0) / w) >= from && (x - x0) % w > 6 && (x - x0) % w < w - 6;
    const bb = [x0, y0, x0 + 5 * w, y1];
    const gy0 = 660;
    const gy1 = 800;
    // Graded bar: vertical strokes that get closer together from left to right.
    const graded = [];
    let gx = 260;
    let gap = 64;
    while (gx < 1390) {
      graded.push(line(gx, gy0 + 8, gx, gy1 - 8));
      gap = Math.max(12, gap * 0.86);
      gx += gap;
    }
    add({
      id: 'hatching-value-scale',
      category: 'Shading',
      title: 'Hatching Value Scale',
      difficulty: 1,
      summary: 'Build five values from white to near black by stacking layers of hatching.',
      steps: [
        step('Value strip', 'Box out five equal cells; the first one stays paper white.', join(poly(cell(0).slice(0, 1).concat([[x0 + 5 * w, y0], [x0 + 5 * w, y1], [x0, y1]]), true), ...[1, 2, 3, 4].map((i) => line(x0 + i * w, y0, x0 + i * w, y1)))),
        step('First layer', 'One direction, even spacing, quick strokes that start and stop inside the cell.', hatch(cells(1), 45, 40, bb)),
        step('Cross-hatch', 'Cross the first layer at the opposite angle in the three darker cells.', hatch(cells(2), -45, 40, bb)),
        step('Third direction', 'Add straight vertical strokes to the two darkest cells.', hatch(cells(3), 90, 34, bb)),
        step('Darkest value', 'Pack horizontal strokes into the last cell to push it toward black.', hatch(cells(4), 0, 26, bb)),
        step('Graded bar', 'Now make one smooth gradient: same stroke, closing the gaps as you move right.', join(poly([[x0 + 40, gy0], [x0 + 5 * w - 40, gy0], [x0 + 5 * w - 40, gy1], [x0 + 40, gy1]], true), ...graded)),
      ],
    });
  }

  {
    const cx = 700;
    const cy = 440;
    const r = 220;
    // Light from the upper left: the core shadow line is half an ellipse bulging to the lower right.
    const termRy = r * 0.5;
    const inSphere = (x, y) => (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
    // Point is on the shadow side of the terminator ellipse (rotated -45°).
    const rot = (-45 * Math.PI) / 180;
    const local = (x, y) => {
      const dx = x - cx;
      const dy = y - cy;
      return [dx * Math.cos(rot) + dy * Math.sin(rot), -dx * Math.sin(rot) + dy * Math.cos(rot)];
    };
    const shadowSide = (x, y) => {
      const [u, v] = local(x, y);
      return v > 0 && (u / r) ** 2 + (v / termRy) ** 2 >= 1;
    };
    const coreBand = (x, y) => {
      const [u, v] = local(x, y);
      return v > 0 && (u / r) ** 2 + (v / termRy) ** 2 >= 1 && (u / r) ** 2 + (v / (termRy * 1.55)) ** 2 <= 1;
    };
    const sb = [cx - r, cy - r, cx + r, cy + r];
    const shCx = 900;
    const shCy = 700;
    const inCast = (x, y) => inEllipse(shCx, shCy, 270, 62, x, y) && !inSphere(x, y);
    add({
      id: 'sphere-light-shadow',
      category: 'Shading',
      title: 'Light and Shadow on a Sphere',
      difficulty: 2,
      summary: 'Find the core shadow, keep the reflected light and ground the ball with a cast shadow.',
      steps: [
        step('Sphere', 'Draw the circle from the shoulder; go around twice and keep the lighter pass.', circle(cx, cy, r, 200)),
        step('Core shadow line', 'Light comes from the upper left, so the shadow edge wraps around the lower right like a tilted ellipse.', ellipseArc(cx, cy, r, termRy, -45, 0, 180)),
        step('Shadow side', 'Hatch everything past the core shadow line, following one steady angle.', hatch((x, y) => inSphere(x, y) && shadowSide(x, y), 60, 22, sb)),
        step('Core shadow', 'Cross-hatch only the band next to the line; the rim stays lighter as reflected light.', hatch((x, y) => inSphere(x, y) && coreBand(x, y), -20, 16, sb)),
        step('Cast shadow shape', 'The cast shadow is a flat ellipse on the ground, pushed away from the light and partly hidden by the ball.', visibleRuns(ellipsePts(shCx, shCy, 270, 62, 0, 0, 360, 96), (x, y) => !inSphere(x, y))),
        step('Cast shadow tone', 'Fill the cast shadow darker than the shadow side, darkest where the ball touches the ground.', hatch(inCast, 0, 14, [shCx - 270, shCy - 62, shCx + 270, shCy + 62])),
      ],
    });
  }

  {
    // Box lit from the left: the right plane is in shadow and the cast shadow falls to the right.
    const VL = [-700, 380];
    const VR = [1500, 380];
    const b = box2([420, 800], 240, VL, VR, 150, 690);
    const off = [330, 6];
    const srt = [b.rb[0] + off[0], b.rb[1] + off[1]];
    const sbt = [b.bb[0] + off[0], b.bb[1] + off[1]];
    const endPt = intersect(sbt, b.bb, b.rb, b.rt);
    const rightPlane = [b.front, b.rb, b.rt, b.ft];
    const castBox = [b.rb, srt, sbt, endPt];
    // Cylinder on the right, same light.
    const ccx = 1240;
    const top = 330;
    const bot = 760;
    const rx = 140;
    const topRy = 34;
    const botRy = 52;
    const cylRight = (x, y) => {
      if (x < ccx + 34 || x > ccx + rx - 18) return false;
      const yTop = top + topRy * Math.sqrt(Math.max(0, 1 - ((x - ccx) / rx) ** 2));
      const yBot = bot + botRy * Math.sqrt(Math.max(0, 1 - ((x - ccx) / rx) ** 2));
      return y > yTop + 4 && y < yBot - 4;
    };
    const cylShadowPts = [[ccx + rx, bot], [ccx + rx + 120, bot - 6], [1560, bot + 10], [1550, bot + 44], [ccx + 60, bot + 50]];
    add({
      id: 'box-cylinder-shadows',
      category: 'Shading',
      title: 'Form Shadows on a Box and Cylinder',
      difficulty: 2,
      summary: 'Flat planes take flat tone; round forms turn from light to core shadow to reflected light.',
      steps: [
        step('Box', 'Block in a box below eye level with its back corner hidden.', boxEdges(b)),
        step('Shadow plane', 'Light comes from the left, so the right plane turns away: give it one even layer.', hatchPoly(rightPlane, 90, 22)),
        step('Cast shadow', 'Push the top edge of the box onto the ground, away from the light.', poly([b.rb, srt, sbt, endPt])),
        step('Cast shadow tone', 'The cast shadow is darker than the shadow plane, so cross it twice.', join(hatchPoly(castBox, 30, 18), hatchPoly(castBox, -30, 18))),
        step('Cylinder', 'Two ellipses and straight sides; the bottom ellipse is fuller than the top.', join(ellipse(ccx, top, rx, topRy, 0, 180), ellipseArc(ccx, bot, rx, botRy, 0, 0, 180), line(ccx - rx, top, ccx - rx, bot), line(ccx + rx, top, ccx + rx, bot))),
        step('Core shadow', 'Shade a vertical band on the right and stop short of the edge to keep reflected light.', hatch(cylRight, 90, 14, [ccx + 30, top, ccx + rx, bot + botRy])),
        step('Cylinder cast shadow', 'The cast shadow leaves the base at the shadow side and stretches right.', join(poly(cylShadowPts), hatchPoly(cylShadowPts, 0, 12))),
      ],
    });
  }

  // ───────────────────────── Tanks, Planes & Ships ─────────────────────────
  {
    const wheels = [520, 640, 760, 880, 1000];
    add({
      id: 'tank-side-view',
      category: 'Tanks, Planes & Ships',
      title: 'Tank: Side View',
      difficulty: 2,
      summary: 'A track loop, a row of wheels, a hull box and a turret: every tank starts here.',
      steps: [
        step('Track loop', 'The track is one long rounded loop; keep the top and bottom runs parallel.', capsule([440, 730], [1110, 730], 68)),
        step('Road wheels', 'Space the wheels evenly along the bottom run, all the same size.', join(...wheels.map((x) => circle(x, 742, 46, 270)))),
        step('Hull', 'The hull box sits on the tracks with a sloped plate at the front.', poly([[390, 662], [390, 568], [1060, 568], [1200, 662]])),
        step('Turret', 'The turret is a low dome set slightly back from the center of the hull.', smooth([[560, 568], [585, 478], [700, 438], [860, 446], [935, 500], [945, 568]])),
        step('Gun barrel', 'Two long parallel lines; a short line closes the muzzle.', join(line(940, 500, 1410, 490), line(942, 522, 1410, 512), line(1410, 490, 1410, 512))),
        step('Hatch and antenna', 'A small box on top for the hatch and one long whip antenna.', join(poly([[680, 444], [680, 414], [770, 414], [770, 441]]), line(610, 470, 560, 240))),
        step('Ground and shadow', 'Set the tank on the ground and hatch the dark shadow under the tracks.', join(line(220, 805, 1420, 805), hatch((x, y) => y > 807 && y < 840 && x > 400 + (y - 807) * 0.6 && x < 1180 + (y - 807) * 0.6, 0, 10, [380, 805, 1220, 842]))),
      ],
    });
  }

  {
    const fus = [[800, 120], [836, 250], [858, 400], [866, 650], [852, 880], [748, 880], [734, 650], [742, 400], [764, 250]];
    const wingR = [[862, 440], [1290, 700], [1290, 745], [866, 715]];
    const tailR = [[858, 790], [1040, 880], [1040, 908], [855, 888]];
    const finR = [[828, 690], [846, 690], [870, 885], [850, 885]];
    const intakeR = [[840, 330], [882, 330], [888, 490], [864, 490]];
    add({
      id: 'fighter-jet-top',
      category: 'Tanks, Planes & Ships',
      title: 'Fighter Jet: Top View',
      difficulty: 2,
      summary: 'Build a jet from a center line, a long fuselage and mirrored wing shapes.',
      steps: [
        step('Center line', 'Everything is mirrored across this line, so keep it straight and vertical.', line(800, 100, 800, 930)),
        step('Fuselage', 'A long pointed shape: sharp nose, widest at the middle, square at the tail.', smooth(fus, true)),
        step('Main wings', 'Sweep both wings back at the same angle; measure the tips against each other.', join(poly(wingR), poly(mirrorX(wingR)))),
        step('Tailplanes', 'Small swept wings at the back repeat the angle of the main wings.', join(poly(tailR), poly(mirrorX(tailR)))),
        step('Twin fins', 'From above the fins are thin slanted strips beside the engines.', join(poly(finR, true), poly(mirrorX(finR), true))),
        step('Canopy', 'A long teardrop on the center line, just behind the nose.', ellipse(800, 270, 26, 72, 0, 270)),
        step('Air intakes', 'Two boxy intakes hug the fuselage in front of the wings.', join(poly(intakeR), poly(mirrorX(intakeR)))),
      ],
    });
  }

  add({
    id: 'prop-fighter-side',
    category: 'Tanks, Planes & Ships',
    title: 'Propeller Fighter: Side View',
    difficulty: 2,
    summary: 'A WWII fighter is a long teardrop with a spinner, a bubble canopy and a tall tail.',
    steps: [
      step('Fuselage', 'One long teardrop from the spinner back to a thin tail.', smooth([[300, 500], [360, 468], [520, 452], [760, 448], [1000, 468], [1250, 490], [1300, 500], [1250, 514], [1000, 534], [760, 560], [520, 562], [360, 536]], true)),
      step('Propeller disc', 'A spinning propeller reads as a thin upright ellipse around the nose.', ellipse(318, 500, 26, 230, 0, 270)),
      step('Wing', 'Seen from the side the wing is a thin airfoil low on the body.', smooth([[560, 556], [700, 540], [880, 548], [900, 562], [700, 578]], true)),
      step('Tail fin', 'The fin rises from the back with a straight leading edge.', poly([[1150, 484], [1215, 330], [1288, 330], [1300, 496]])),
      step('Tailplane', 'A thin horizontal wing at the base of the fin.', smooth([[1140, 506], [1310, 500], [1322, 512], [1150, 518]], true)),
      step('Canopy', 'The bubble canopy sits a third of the way back along the top.', smooth([[640, 452], [680, 400], [760, 392], [822, 420], [842, 450]])),
      step('Belly scoop', 'The radiator scoop hangs under the body behind the wing.', smooth([[830, 558], [900, 600], [1030, 598], [1062, 540]])),
    ],
  });

  add({
    id: 'battleship-side',
    category: 'Tanks, Planes & Ships',
    title: 'Battleship: Side View',
    difficulty: 3,
    summary: 'A long hull, stacked superstructure and turrets fore and aft.',
    steps: [
      step('Waterline', 'The waterline is the base of everything; draw it long and level.', line(120, 650, 1480, 650)),
      step('Hull', 'The deck line rises gently toward the bow, which leans forward.', join(line(200, 650, 205, 586), smooth([[205, 586], [700, 580], [1200, 568], [1420, 540]]), line(1420, 540, 1378, 650))),
      step('Superstructure', 'Stack three boxes, each smaller than the one below.', join(poly([[600, 581], [600, 520], [980, 520], [980, 578]]), poly([[690, 520], [690, 452], [900, 452], [900, 520]]), poly([[750, 452], [750, 384], [860, 384], [860, 452]]))),
      step('Funnel and mast', 'A thick funnel behind the bridge and a tall mast with one yard.', join(poly([[920, 520], [934, 410], [994, 410], [1002, 520]]), line(805, 384, 805, 200), line(765, 240, 845, 240))),
      step('Main turrets', 'Three low turrets: two forward, one raised behind the other, and one aft.', join(poly([[380, 583], [394, 546], [486, 546], [500, 582]]), poly([[1050, 572], [1050, 520], [1170, 520], [1170, 570]]), poly([[1060, 520], [1074, 488], [1158, 488], [1170, 520]]), poly([[1205, 568], [1220, 534], [1306, 534], [1320, 566]]))),
      step('Gun barrels', 'Each turret gets one long barrel aimed past the ends of the ship.', join(line(394, 562, 250, 556), line(1158, 500, 1310, 490), line(1306, 548, 1450, 538))),
      step('Bow wave and wake', 'A curl of water at the bow and a few dashes trailing from the stern.', join(smooth([[1378, 650], [1330, 626], [1250, 646]]), line(150, 664, 300, 664), line(110, 684, 260, 684), line(360, 680, 520, 680))),
    ],
  });

  // ───────────────────────── Full Scenes ─────────────────────────
  {
    const VL = [-900, 400];
    const VR = [2400, 400];
    const hull = box2([760, 770], 110, VL, VR, 260, 960);
    // Turret block sits on the hull top, set back from the front corner.
    const tFrontBase = lerp(hull.ft, hull.lt, 0.28);
    const turret = box2(tFrontBase, 70, VL, VR, towardAtX(tFrontBase, VL, 430)[0], 880);
    const tFront = lerp(turret.front, turret.ft, 0.5);
    const tFrontR = lerp(turret.rb, turret.rt, 0.5);
    const gunFrom = lerp(tFront, tFrontR, 0.5);
    const gunTo = towardAtX(gunFrom, VR, 1270);
    const gun = join(line(gunFrom[0], gunFrom[1] - 7, gunTo[0], gunTo[1] - 7), line(gunFrom[0], gunFrom[1] + 7, gunTo[0], gunTo[1] + 7));
    // Track run under the left (long) side.
    const trA = lerp(hull.lb, hull.front, 0.02);
    const trB = lerp(hull.lb, hull.front, 0.98);
    const trackPts = [
      [trA[0] - 18, trA[1] - 8], [trB[0] + 10, trB[1] - 8], [trB[0] + 30, trB[1] + 22], [trB[0] - 4, trB[1] + 48],
      [trA[0] + 6, trA[1] + 40], [trA[0] - 26, trA[1] + 18],
    ];
    const wheelPts = [0.14, 0.32, 0.5, 0.68, 0.86].map((t) => lerp([trA[0], trA[1] + 20], [trB[0], trB[1] + 20], t));
    const wheels = join(...wheelPts.map(([x, y], i) => ellipse(x, y, 14 + i * 1.5, 22 + i * 2, 0, 270)));
    // Glacis: cut the front top corner for the inked hull.
    const g1 = lerp(hull.ft, hull.lt, 0.12);
    const g2 = lerp(hull.ft, hull.front, 0.45);
    const g3 = lerp(hull.ft, hull.rt, 0.2);
    const inkHull = join(poly([hull.lb, hull.front, hull.rb, hull.rt, g3, g1, hull.lt], true), poly([g1, g2, g3]), seg(g2, hull.front));
    const leftSide = [hull.lb, hull.front, g2, g1, hull.lt];
    const turretLeft = [turret.lb, turret.front, turret.ft, turret.lt];
    const ex = [1270, 360];
    const burstPts = burst(ex[0], ex[1], 190, 110, 11, 8);
    const castPts = [hull.lb, [hull.lb[0] - 130, hull.lb[1] + 18], [hull.front[0] - 170, hull.front[1] + 44], hull.front];
    const plane = join(smooth([[230, 190], [300, 172], [420, 150], [470, 146], [430, 162], [300, 190]], true), poly([[330, 110], [372, 168], [358, 230], [338, 176]], true), poly([[430, 128], [450, 152], [444, 170]]));
    add({
      id: 'scene-tank-assault',
      category: 'Full Scenes',
      title: 'Battle Scene: Tank Assault',
      difficulty: 3,
      summary: 'A whole scene from first sketch to shading: a tank in perspective, an explosion and air cover.',
      steps: [
        step('Horizon and road', 'Start light with the pencil: a horizon and two road edges running to a point on it.', join(line(40, 400, 1560, 400), line(260, 960, 960, 410), line(1340, 960, 1040, 410)), { phase: 'Sketch', tool: 'pencil' }),
        step('Hull block', 'Block the tank body as one long box; the left side runs away from you.', boxEdges(hull), { phase: 'Sketch', tool: 'pencil' }),
        step('Turret block', 'A smaller box sits on top, set back from the front corner.', boxEdges(turret), { phase: 'Sketch', tool: 'pencil' }),
        step('Explosion mass', 'Mark the explosion as one big oval and a smaller puff; this is the light source.', join(ellipse(ex[0], ex[1], 175, 125, 0, 200), circle(1420, 230, 80, 200)), { phase: 'Sketch', tool: 'pencil' }),
        step('Aircraft gesture', 'One line for the body and one for the wings places the plane in the sky.', join(line(230, 185, 470, 146), line(330, 110, 360, 230)), { phase: 'Sketch', tool: 'pencil' }),
        step('Tracks and wheels', 'Build off the box: the track loop hugs the bottom edge and the wheels shrink as they recede.', join(smooth(trackPts, true), wheels), { phase: 'Block-in', tool: 'pencil' }),
        step('Gun barrel', 'Aim the barrel at the right vanishing point so it sits in the same perspective.', gun, { phase: 'Block-in', tool: 'pencil' }),
        step('Ink the hull', 'Switch to the liner and commit: trace the hull over your sketch and cut the sloped front plate.', inkHull, { phase: 'Ink', tool: 'liner' }),
        step('Ink the turret and gun', 'Ink the turret box and barrel in single confident strokes.', join(boxEdges(turret), gun), { phase: 'Ink', tool: 'liner' }),
        step('Ink the tracks', 'Ink the track loop, then each wheel; keep the far wheels smaller.', join(smooth(trackPts, true), wheels), { phase: 'Ink', tool: 'liner' }),
        step('Ink the explosion', 'Spiky, uneven points read as a blast; keep the spikes irregular.', smooth(burstPts, true, 0.6), { phase: 'Ink', tool: 'liner' }),
        step('Ink the aircraft', 'Refine the plane into a fuselage, wings and tail over the gesture lines.', plane, { phase: 'Ink', tool: 'liner' }),
        step('Shadow side', 'The blast lights the tank from the right, so hatch the long left side and the turret side.', join(hatchPoly(leftSide, 70, 16), hatchPoly(turretLeft, 70, 14)), { phase: 'Shading', tool: 'liner' }),
        step('Cast shadow', 'The shadow falls away from the explosion, onto the ground at the left.', join(poly(castPts), hatchPoly(castPts, 0, 12)), { phase: 'Shading', tool: 'liner' }),
      ],
    });
  }

  {
    const hullPts = [[300, 640], [292, 584], [700, 576], [1150, 562], [1290, 538], [1250, 640]];
    const ss1 = [[620, 578], [620, 522], [930, 522], [930, 572]];
    const ss2 = [[690, 522], [690, 460], [870, 460], [870, 522]];
    const ss3 = [[740, 460], [740, 400], [830, 400], [830, 460]];
    const funnel = [[950, 570], [962, 460], [1016, 460], [1024, 566]];
    const turA = [[1150, 562], [1162, 530], [1238, 530], [1250, 552]];
    const turB = [[1020, 566], [1032, 530], [1110, 530], [1122, 564]];
    const turC = [[390, 582], [402, 548], [478, 548], [490, 580]];
    const flashC = [1340, 520];
    const flash = smooth(burst(flashC[0], flashC[1], 80, 40, 8, 0), true, 0.6);
    const splash = (x, h) => smooth([[x - 34, 470], [x - 30, 470 - h * 0.6], [x - 18, 470 - h], [x - 4, 470 - h * 0.75], [x + 8, 470 - h * 1.05], [x + 22, 470 - h * 0.7], [x + 30, 470]]);
    const hullBand = [[296, 640], [294, 612], [1272, 596], [1250, 640]];
    const plane = join(smooth([[520, 120], [560, 150], [640, 210], [660, 232], [630, 220], [548, 168]], true), poly([[530, 200], [600, 170], [640, 150], [580, 192]], true));
    add({
      id: 'scene-naval-battle',
      category: 'Full Scenes',
      title: 'Battle Scene: Naval Engagement',
      difficulty: 3,
      summary: 'Sketch, block in, ink and shade a battleship firing on a distant enemy under attack from the air.',
      steps: [
        step('Horizon', 'Sketch the sea horizon a little above the middle of the page.', line(40, 470, 1560, 470), { phase: 'Sketch', tool: 'pencil' }),
        step('Hull mass', 'One long wedge for the hull: low at the stern, rising to a sharp bow.', poly(hullPts, true), { phase: 'Sketch', tool: 'pencil' }),
        step('Superstructure stack', 'Stack the boxes of the superstructure in the middle third of the hull.', join(poly(ss1), poly(ss2), poly(ss3)), { phase: 'Sketch', tool: 'pencil' }),
        step('Enemy ship and plane', 'A small wedge on the horizon and a cross in the sky set the scale of the scene.', join(poly([[1360, 470], [1380, 452], [1500, 452], [1520, 470]]), line(520, 120, 660, 232), line(530, 200, 640, 150)), { phase: 'Sketch', tool: 'pencil' }),
        step('Flash and splash shapes', 'Mark the muzzle flash at the bow and the shell splashes falling short of the enemy.', join(ellipse(flashC[0], flashC[1], 70, 44, 0, 200), ellipse(1300, 420, 34, 60, 0, 270), ellipse(1430, 410, 30, 66, 0, 270)), { phase: 'Sketch', tool: 'pencil' }),
        step('Turrets and guns', 'Build the turrets on the deck line and aim the forward guns at the enemy.', join(poly(turA), poly(turB), poly(turC), line(1238, 540, 1300, 524), line(1110, 540, 1170, 528), line(402, 562, 300, 556)), { phase: 'Block-in', tool: 'pencil' }),
        step('Funnel and mast', 'Add the funnel behind the bridge and a tall mast with a yard.', join(poly(funnel), line(785, 400, 785, 250), line(750, 280, 820, 280)), { phase: 'Block-in', tool: 'pencil' }),
        step('Ink the hull', 'Switch to the liner and ink the hull over the sketch with a smooth deck line.', join(line(300, 640, 1250, 640), line(300, 640, 292, 584), smooth([[292, 584], [700, 576], [1150, 562], [1290, 538]]), line(1290, 538, 1250, 640)), { phase: 'Ink', tool: 'liner' }),
        step('Ink the superstructure', 'Ink each box with crisp corners; the sketch lines underneath stay faint.', join(poly(ss1), poly(ss2), poly(ss3), poly(funnel), line(785, 400, 785, 250)), { phase: 'Ink', tool: 'liner' }),
        step('Ink the flash and splashes', 'Spiky edges for the flash and ragged tops for the splash columns.', join(flash, splash(1300, 100), splash(1430, 112)), { phase: 'Ink', tool: 'liner' }),
        step('Ink the aircraft', 'Ink the diving plane over the gesture cross.', plane, { phase: 'Ink', tool: 'liner' }),
        step('Hull shading', 'The flash lights the bow; hatch the lower band of the hull to make it heavy and wet.', hatchPoly(hullBand, 80, 14), { phase: 'Shading', tool: 'liner' }),
        step('Water and reflections', 'Short level dashes under the hull and across the sea make the water.', join(line(320, 660, 520, 660), line(600, 662, 820, 662), line(900, 660, 1150, 660), line(380, 690, 600, 690), line(700, 694, 980, 694), line(1060, 690, 1240, 690), line(240, 730, 440, 730), line(560, 734, 840, 734), line(980, 730, 1300, 730), line(1300, 650, 1460, 650), line(1360, 690, 1520, 690)), { phase: 'Shading', tool: 'liner' }),
      ],
    });
  }
}
