// Generates the guided-lesson curriculum into assets/lessons/*.json.
// Run with: npm run gen:lessons
// Every guide path lives in the app's 1600 × 1000 document space.
import { writeFileSync, mkdirSync, readdirSync, unlinkSync } from 'node:fs';
import {
  line, poly, ellipse, ellipseArc, circle, smooth, cubic, cubicAt, quad,
  towardAtX, intersect, capsule, join,
} from './geometry.mjs';
import { addExtraLessons } from './lessons-extra.mjs';

const OUT = new URL('../assets/lessons/', import.meta.url);
mkdirSync(OUT, { recursive: true });

const lessons = [];
const add = (l) => lessons.push(l);
const step = (title, tip, path, extra = {}) => ({ title, tip, path, ...extra });

// ───────────────────────── Fundamentals ─────────────────────────

add({
  id: 'ghosted-lines',
  category: 'Fundamentals',
  title: 'Ghosted Straight Lines',
  difficulty: 1,
  summary: 'Plan, ghost and commit to confident straight lines in every direction.',
  steps: [
    step('Long horizontal', 'Ghost the motion two or three times above the paper, then commit in one stroke from your shoulder.', line(200, 160, 1400, 160)),
    step('Vertical drop', 'Rotate your arm, not the wrist, and keep the speed steady from top to bottom.', line(200, 250, 200, 880)),
    step('Falling diagonal', 'Look at the end point, not the pen tip, while you pull the line.', line(320, 260, 860, 880)),
    step('Rising diagonal', 'Same diagonal mirrored: lock your wrist and let the elbow travel.', line(1400, 260, 940, 880)),
    step('Parallel hatching', 'Match spacing and angle; three even lines beat one perfect one.', join(line(500, 300, 1240, 300), line(500, 360, 1240, 360), line(500, 420, 1240, 420))),
    step('Point to point', 'Place your eyes on the far dot and fire the stroke without slowing down.', line(470, 560, 1290, 820)),
  ],
});

{
  const cx = 800;
  const rows = [
    { y: 250, ry: 26 },
    { y: 410, ry: 62 },
    { y: 570, ry: 98 },
    { y: 740, ry: 136 },
  ];
  const rx = 230;
  add({
    id: 'perspective-ellipses',
    category: 'Fundamentals',
    title: 'Ellipses in Perspective',
    difficulty: 1,
    summary: 'Stack ellipses on a minor axis and watch them open up as they drop below eye level.',
    steps: [
      step('Minor axis', 'The minor axis runs straight through the middle of every ellipse in a cylinder.', line(cx, 170, cx, 900)),
      step('Thin ellipse (near eye level)', 'Draw from the shoulder and go around twice; keep both ends round, never pointy.', ellipse(cx, rows[0].y, rx, rows[0].ry, 0, 180)),
      step('Opening up', 'Lower ellipses are fuller because you see more of the top plane.', ellipse(cx, rows[1].y, rx, rows[1].ry, 0, 180)),
      step('Wider still', 'Keep the width identical; only the minor-axis degree changes.', ellipse(cx, rows[2].y, rx, rows[2].ry, 0, 180)),
      step('Fullest ellipse', 'The ellipse farthest from eye level shows the most of its circle.', ellipse(cx, rows[3].y, rx, rows[3].ry, 0, 180)),
      step('Tangent sides', 'Connect the outer edges with straight sides to turn the stack into a cylinder.', join(line(cx - rx, rows[0].y, cx - rx, rows[3].y), line(cx + rx, rows[0].y, cx + rx, rows[3].y))),
    ],
  });
}

{
  const vpl = [70, 320];
  const vpr = [1530, 320];
  const ft = [760, 500];
  const fb = [760, 780];
  const xl = 470;
  const xr = 1110;
  const ltop = towardAtX(ft, vpl, xl);
  const lbot = towardAtX(fb, vpl, xl);
  const rtop = towardAtX(ft, vpr, xr);
  const rbot = towardAtX(fb, vpr, xr);
  const far = intersect(ltop, vpr, rtop, vpl);
  add({
    id: 'two-point-box',
    category: 'Fundamentals',
    title: '2-Point Perspective Box',
    difficulty: 2,
    summary: 'Build a box below eye level from a horizon line and two vanishing points.',
    steps: [
      step('Horizon line', 'Your eye level: both vanishing points sit on this line.', line(vpl[0], vpl[1], vpr[0], vpr[1])),
      step('Front corner', 'The closest vertical edge is the tallest; keep it truly vertical.', line(ft[0], ft[1], fb[0], fb[1])),
      step('Left receding edges', 'Aim both edges at the left vanishing point; they converge, never run parallel.', join(line(ft[0], ft[1], ltop[0], ltop[1]), line(fb[0], fb[1], lbot[0], lbot[1]))),
      step('Right receding edges', 'Now aim the top and bottom edges at the right vanishing point.', join(line(ft[0], ft[1], rtop[0], rtop[1]), line(fb[0], fb[1], rbot[0], rbot[1]))),
      step('Back verticals', 'Close each side with a vertical shorter than the front corner.', join(line(ltop[0], ltop[1], lbot[0], lbot[1]), line(rtop[0], rtop[1], rbot[0], rbot[1]))),
      step('Top plane', 'Cross lines to the opposite vanishing points to find the hidden far corner.', join(line(ltop[0], ltop[1], far[0], far[1]), line(rtop[0], rtop[1], far[0], far[1]))),
    ],
  });
}

{
  const T = [[260, 330], [520, 60], [820, 520], [1340, 220]];
  const B = [[260, 410], [500, 170], [820, 600], [1340, 300]];
  const F = [[260, 370], [510, 115], [820, 560], [1340, 260]];
  const cross = [0.18, 0.36, 0.55, 0.74, 0.9]
    .map((t) => {
      const a = cubicAt(...T, t);
      const b = cubicAt(...B, t);
      return line(a[0], a[1], b[0], b[1]);
    })
    .join(' ');
  // Bent cylinder in the lower half.
  const C = [[300, 760], [600, 600], [1000, 940], [1320, 720]];
  const w = 70;
  const side = (sign) => {
    const pts = [];
    for (let i = 0; i <= 20; i++) {
      const t = i / 20;
      const p = cubicAt(...C, t);
      const q = cubicAt(...C, Math.min(1, t + 0.01));
      const r = cubicAt(...C, Math.max(0, t - 0.01));
      const ang = Math.atan2(q[1] - r[1], q[0] - r[0]);
      pts.push([p[0] - Math.sin(ang) * w * sign, p[1] + Math.cos(ang) * w * sign]);
    }
    return smooth(pts);
  };
  const rings = [0.12, 0.5, 0.88]
    .map((t) => {
      const p = cubicAt(...C, t);
      const q = cubicAt(...C, t + 0.01);
      const r = cubicAt(...C, t - 0.01);
      const ang = (Math.atan2(q[1] - r[1], q[0] - r[0]) * 180) / Math.PI;
      return ellipse(p[0], p[1], w * 0.38, w, ang);
    })
    .join(' ');
  add({
    id: 'ribbons-cylinders',
    category: 'Fundamentals',
    title: 'Organic Ribbons & Cylinders',
    difficulty: 2,
    summary: 'Turn a single flow line into a twisting ribbon and a bending tube.',
    steps: [
      step('Ribbon flow line', 'One relaxed S-curve sets the rhythm for everything that follows.', cubic(...F)),
      step('Top edge', 'Follow the flow line but let the edges pinch together where the ribbon twists.', cubic(...T)),
      step('Bottom edge', 'Keep this edge roughly parallel to the top; it carries the same energy.', cubic(...B)),
      step('Cross contours', 'Short wraps across the form show which way the surface is facing.', cross),
      step('Bent tube', 'Two smooth sides at an even distance describe a tube of constant thickness.', join(side(1), side(-1))),
      step('Cross-section ellipses', 'Each ellipse sits perpendicular to the tube; it turns as the tube bends.', rings),
    ],
  });
}

// ───────────────────────── Heads & Portraits ─────────────────────────

{
  const c = [790, 420];
  const r = 200;
  add({
    id: 'loomis-three-quarter',
    category: 'Heads & Portraits',
    title: 'Loomis Head, 3/4 View',
    difficulty: 3,
    summary: 'Build a turned head from a ball, a sliced side plane and a jaw.',
    steps: [
      step('Cranium ball', 'Draw the ball lightly and go around a few times until it feels round.', circle(c[0], c[1], r, 270)),
      step('Side plane', 'Slice the side of the ball; the narrower the ellipse, the more the head is turned.', ellipse(870, 440, 82, 128, -8, 270)),
      step('Center line', 'The center line wraps over the ball and drops to the chin, following the turn.', smooth([[770, 222], [690, 330], [662, 470], [668, 640], [690, 805]])),
      step('Brow and nose lines', 'These lines wrap around the head like rings on a jar, curving with the form.', join(smooth([[600, 520], [700, 532], [820, 540], [935, 520]]), smooth([[628, 668], [720, 676], [830, 676], [920, 650]]))),
      step('Jaw and chin', 'Drop the jaw from the back of the side plane to the chin in one curve.', smooth([[925, 545], [905, 660], [830, 760], [740, 808], [690, 805], [660, 770]])),
      step('Ear', 'The ear sits just behind the side plane, between the brow and nose lines.', smooth([[950, 520], [992, 540], [998, 610], [968, 668], [940, 660]])),
    ],
  });
}

{
  const head = smooth([[800, 140], [990, 210], [1040, 420], [1000, 640], [900, 820], [800, 860], [700, 820], [600, 640], [560, 420], [610, 210]], true);
  const almond = (cx) =>
    join(
      smooth([[cx - 52, 502], [cx - 20, 476], [cx + 22, 476], [cx + 52, 498]]),
      smooth([[cx - 52, 502], [cx - 10, 522], [cx + 28, 518], [cx + 52, 498]])
    );
  add({
    id: 'front-face-proportions',
    category: 'Heads & Portraits',
    title: 'Front-View Face Proportions',
    difficulty: 2,
    summary: 'Place the features with the classic halves, thirds and five-eye rule.',
    steps: [
      step('Head shape', 'An egg, wider at the cranium and tapering to the chin.', head),
      step('Center and eye line', 'The eyes sit halfway down the whole head, not halfway down the face.', join(line(800, 140, 800, 860), line(570, 500, 1030, 500))),
      step('Brow and nose lines', 'Brow, nose base and chin split the face into roughly equal thirds.', join(line(640, 440, 960, 440), line(700, 650, 900, 650))),
      step('Eyes', 'The head is five eyes wide; leave exactly one eye-width between them.', join(almond(698), almond(902))),
      step('Nose base and mouth', 'Mouth corners line up under the pupils; the mouth sits a third below the nose.', join(smooth([[758, 640], [778, 656], [800, 660], [822, 656], [842, 640]]), smooth([[728, 726], [770, 736], [800, 732], [830, 736], [872, 726]]))),
      step('Ears', 'The ears span from the brow line down to the nose base.', join(smooth([[575, 445], [540, 470], [545, 600], [580, 648]]), smooth([[1025, 445], [1060, 470], [1055, 600], [1020, 648]]))),
    ],
  });
}

add({
  id: 'realistic-eye',
  category: 'Heads & Portraits',
  title: 'Realistic Eye Breakdown',
  difficulty: 2,
  summary: 'Lids first, then the ball underneath, then the details that sell it.',
  steps: [
    step('Upper lid', 'The upper lid peaks toward the inner third and drops faster at the outer corner.', smooth([[480, 540], [600, 400], [780, 340], [960, 370], [1110, 500]])),
    step('Lower lid', 'The lower lid is flatter and its low point sits toward the outer third.', smooth([[480, 540], [640, 610], [850, 620], [1010, 580], [1110, 500]])),
    step('Iris', 'The iris is a full circle that the upper lid always cuts off at the top.', circle(800, 480, 125, 270)),
    step('Pupil', 'Keep the pupil centered in the iris; it should look straight through the lids.', circle(800, 480, 46, 270)),
    step('Lid crease', 'The crease echoes the upper lid and shows the thickness of the lid fold.', smooth([[520, 455], [650, 315], [820, 262], [990, 300], [1120, 430]])),
    step('Brow', 'The brow arches above the crease and thins out past the outer corner.', smooth([[460, 300], [600, 180], [800, 140], [1000, 170], [1180, 290]])),
  ],
});

{
  const eye = (cx) => ellipse(cx, 590, 66, 84, 0, 270);
  add({
    id: 'anime-head',
    category: 'Heads & Portraits',
    title: 'Stylized Anime Head',
    difficulty: 2,
    summary: 'Big cranium, small jaw and low, large eyes.',
    steps: [
      step('Cranium', 'Start with a large circle; anime heads are mostly cranium.', circle(800, 420, 235, 270)),
      step('Jaw and chin', 'A short, tapered jaw drops to a small pointed chin.', smooth([[570, 470], [600, 640], [700, 780], [800, 840], [900, 780], [1000, 640], [1030, 470]])),
      step('Center and eye line', 'The eye line sits low, about halfway between the crown and chin or lower.', join(line(800, 185, 800, 840), line(600, 590, 1000, 590))),
      step('Eyes', 'Eyes are tall ovals sitting on the eye line, about one eye-width apart.', join(eye(690), eye(910))),
      step('Nose and mouth', 'Keep the nose a tiny tick and the mouth a short, soft curve.', join(line(800, 690, 806, 712), smooth([[768, 770], [800, 778], [832, 770]]))),
      step('Hair silhouette', 'Hair sits outside the skull; bangs fall in a few big clumps.', join(smooth([[530, 600], [520, 360], [620, 170], [800, 120], [980, 170], [1080, 360], [1070, 600]]), poly([[560, 440], [640, 360], [680, 470], [760, 330], [800, 450], [860, 340], [920, 470], [960, 370], [1040, 440]]))),
    ],
  });
}

// ───────────────────────── Anatomy & Gesture ─────────────────────────

{
  const knuckles = [[680, 498], [775, 486], [865, 490], [940, 506]];
  const tips = [[640, 238], [772, 182], [890, 214], [992, 300]];
  const fingerLine = (i) => {
    const a = knuckles[i];
    const b = tips[i];
    const mid = [(a[0] + b[0]) / 2 + (i - 1.5) * 6, (a[1] + b[1]) / 2];
    return quad(a, mid, b);
  };
  const at = (i, t) => [knuckles[i][0] + (tips[i][0] - knuckles[i][0]) * t, knuckles[i][1] + (tips[i][1] - knuckles[i][1]) * t];
  const joint = (t) => smooth([0, 1, 2, 3].map((i) => at(i, t)));
  const radius = [30, 32, 30, 25];
  add({
    id: 'hand-block-in',
    category: 'Anatomy & Gesture',
    title: 'Hand Block-In',
    difficulty: 3,
    summary: 'Simplify the hand into a palm box, a thumb wedge and finger cylinders.',
    steps: [
      step('Palm box', 'The palm is a slightly twisted box, about as long as the middle finger.', poly([[640, 520], [950, 500], [960, 830], [670, 870]], true)),
      step('Thumb wedge', 'The thumb grows from the side of the palm, not from its corner.', poly([[662, 800], [548, 690], [486, 568], [540, 546], [600, 652], [650, 680]])),
      step('Knuckle arc', 'Knuckles sit on an arc, highest at the middle finger.', smooth([[636, 512], ...knuckles, [962, 520]])),
      step('Finger gesture lines', 'Fingers fan out slightly; each one has its own gentle curve.', [0, 1, 2, 3].map(fingerLine).join(' ')),
      step('Joint arcs', 'Finger joints line up on curves that echo the knuckle arc.', join(joint(0.42), joint(0.72))),
      step('Finger cylinders', 'Wrap each gesture line in a simple tube; refine shapes later.', [0, 1, 2, 3].map((i) => capsule(knuckles[i], tips[i], radius[i])).join(' ')),
    ],
  });
}

add({
  id: 'gesture-line-of-action',
  category: 'Anatomy & Gesture',
  title: 'Dynamic Gesture & Line of Action',
  difficulty: 2,
  summary: 'Catch the energy of a pose before any anatomy.',
  steps: [
    step('Line of action', 'One sweeping curve from head to foot: exaggerate it more than feels safe.', cubic([760, 150], [920, 300], [960, 580], [700, 920])),
    step('Head', 'A simple oval sitting on top of the line of action.', ellipse(748, 168, 52, 66, -12, 270)),
    step('Shoulders and hips', 'Tilt the shoulder and hip lines in opposite directions for contrapposto.', join(line(690, 285, 900, 320), line(760, 540, 930, 500))),
    step('Torso bean', 'Connect shoulders to hips with a bean that squashes on one side and stretches on the other.', smooth([[690, 285], [760, 260], [900, 320], [960, 420], [930, 500], [840, 560], [760, 540], [720, 420]], true)),
    step('Arms', 'Arms are long gesture curves; one reaching, one trailing.', join(quad([690, 290], [590, 400], [560, 540]), quad([900, 320], [1040, 260], [1110, 140]))),
    step('Legs', 'The weight-bearing leg sits under the head; the free leg kicks out.', join(quad([775, 545], [735, 720], [700, 920]), quad([925, 505], [1030, 660], [1140, 760]))),
  ],
});

add({
  id: 'torso-bean',
  category: 'Anatomy & Gesture',
  title: 'Torso: Ribcage, Pelvis & Bean',
  difficulty: 3,
  summary: 'Two rigid masses joined by a flexible bean.',
  steps: [
    step('Ribcage egg', 'The ribcage is an egg, wider at the bottom, tilted with the pose.', ellipse(800, 360, 150, 195, -6, 270)),
    step('Thoracic arch', 'The rib opening is an upside-down V at the front of the egg.', smooth([[700, 500], [760, 448], [800, 418], [840, 448], [900, 500]])),
    step('Pelvis bowl', 'The pelvis is a flattened bowl, tipped opposite to the ribcage.', ellipse(810, 710, 160, 98, 6, 180)),
    step('Center line', 'The front center line flows through both masses and reveals the twist.', smooth([[792, 170], [780, 360], [790, 560], [812, 800]])),
    step('Bean sides', 'Join the masses: one side squashes, the other stretches.', join(smooth([[652, 410], [662, 520], [690, 600], [662, 690]]), smooth([[948, 400], [930, 520], [945, 610], [968, 700]]))),
    step('Shoulder girdle', 'Collarbones sit on top of the ribcage like a yoke and reach past its edges.', smooth([[590, 250], [700, 215], [800, 205], [900, 215], [1010, 250]])),
  ],
});

// ───────────────────────── Objects & Animals ─────────────────────────

add({
  id: 'coffee-mug',
  category: 'Objects & Animals',
  title: 'Coffee Mug',
  difficulty: 1,
  summary: 'A cylinder, a rim and a handle: every mug is built the same way.',
  steps: [
    step('Top ellipse', 'The top ellipse is narrow because it is closest to eye level.', ellipse(760, 320, 220, 58, 0, 180)),
    step('Bottom ellipse', 'The bottom ellipse is a little fuller than the top.', ellipse(760, 800, 220, 74, 0, 180)),
    step('Sides', 'Connect the widest points of both ellipses with straight sides.', join(line(540, 320, 540, 800), line(980, 320, 980, 800))),
    step('Inner rim', 'The rim has thickness: a second ellipse just inside the first.', ellipse(760, 324, 198, 46, 0, 180)),
    step('Handle outside', 'The handle grows out of the side and returns lower down.', cubic([980, 420], [1190, 410], [1210, 700], [980, 700])),
    step('Handle inside', 'The inner curve repeats the outer one, keeping the handle thickness even.', cubic([980, 485], [1110, 480], [1120, 640], [980, 640])),
  ],
});

add({
  id: 'sitting-cat',
  category: 'Objects & Animals',
  title: 'Sitting Cat',
  difficulty: 2,
  summary: 'Circles and a pear shape become a cat in six moves.',
  steps: [
    step('Head', 'Start with a circle for the skull; the muzzle comes later.', circle(690, 300, 92, 270)),
    step('Ears', 'Ears are triangles set wide on the skull, tilted slightly outward.', join(poly([[620, 250], [612, 150], [680, 210]]), poly([[715, 208], [778, 142], [770, 250]]))),
    step('Body pear', 'The body is a pear: narrow at the chest, heavy at the base.', smooth([[735, 380], [820, 450], [960, 620], [990, 800], [850, 870], [700, 860], [650, 700], [650, 520]])),
    step('Haunch', 'The folded back leg makes a big circle at the base of the pear.', circle(865, 720, 135, 270)),
    step('Front legs', 'Front legs drop straight from the chest like two columns.', join(line(675, 480, 665, 860), line(735, 500, 745, 865))),
    step('Tail', 'The tail wraps around the base and ends near the front paws.', smooth([[985, 800], [1090, 820], [1080, 890], [920, 905], [780, 890]])),
  ],
});

add({
  id: 'stylized-skull',
  category: 'Objects & Animals',
  title: 'Stylized Skull',
  difficulty: 2,
  summary: 'A big cranium, a narrow face block and deep holes.',
  steps: [
    step('Cranium', 'The cranium is a large ball; the face hangs below it.', circle(800, 380, 230, 270)),
    step('Face and jaw block', 'The jaw is narrower than the cranium and squared at the bottom.', poly([[628, 520], [660, 700], [700, 780], [900, 780], [940, 700], [972, 520]])),
    step('Eye sockets', 'Sockets are large, slightly squared and tilted down at the outer corners.', join(ellipse(712, 540, 72, 62, 8, 270), ellipse(888, 540, 72, 62, -8, 270))),
    step('Nasal cavity', 'An upside-down heart shape sits between and below the sockets.', smooth([[800, 600], [776, 640], [768, 680], [800, 670], [832, 680], [824, 640]], true)),
    step('Cheekbones', 'Cheekbones sweep out and back from under each socket.', join(smooth([[650, 590], [612, 610], [600, 650]]), smooth([[950, 590], [988, 610], [1000, 650]]))),
    step('Teeth row', 'Treat the teeth as one band before you ever draw single teeth.', join(line(706, 722, 894, 722), line(712, 762, 888, 762), line(760, 722, 760, 762), line(800, 722, 800, 762), line(840, 722, 840, 762))),
  ],
});

addExtraLessons(add, step);

// Write files (one per lesson, ordered).
for (const f of readdirSync(OUT)) if (f.endsWith('.json')) unlinkSync(new URL(f, OUT));
lessons.forEach((l, i) => {
  const data = { order: i + 1, ...l, steps: l.steps.map((s) => ({ ...s, path: s.path.replace(/\s+/g, ' ').trim() })) };
  const name = `${String(i + 1).padStart(2, '0')}-${l.id}.json`;
  writeFileSync(new URL(name, OUT), JSON.stringify(data, null, 2) + '\n');
});
console.log(`Wrote ${lessons.length} lessons, ${lessons.reduce((n, l) => n + l.steps.length, 0)} steps.`);
