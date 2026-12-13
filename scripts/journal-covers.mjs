// Draws the Journal's cover illustrations: one 640×360 SVG per company story,
// written to public/blog/covers/<slug>.svg and named by the post's `cover:`
// frontmatter. Each drawing is hand-made for its post (the company's product
// or the post's picture); the shared helpers only keep line weight, palette
// and backdrop identical across covers.
//
//   node scripts/journal-covers.mjs            # write every cover
//   node scripts/journal-covers.mjs --sheet    # also write a contact sheet to /tmp
//
// New post: add an entry to COVERS (slug → [tone, drawing]), run this, then
// add `cover: "/blog/covers/<slug>.svg"` to the post's frontmatter.

import fs from "node:fs";
import path from "node:path";

const OUT_DIR = path.join(process.cwd(), "public/blog/covers");

// bg = backdrop tint, d = line + dark fill, m = mid fill, l = light fill, a = the one accent.
const TONES = {
  blue: { bg: "#dcecfb", d: "#12395c", m: "#7cc4f5", l: "#c3e4fb", a: "#c2571a" },
  violet: { bg: "#e7e0fb", d: "#3a1f8a", m: "#7044e6", l: "#d3c7f8", a: "#e07a1f" },
  green: { bg: "#cdf5dd", d: "#0e4a37", m: "#5fd3a0", l: "#aeedcb", a: "#c2571a" },
  amber: { bg: "#fbe8c6", d: "#5f3606", m: "#eda63a", l: "#f8d792", a: "#0f766e" },
  rose: { bg: "#fadcdc", d: "#74202b", m: "#ea7c88", l: "#f6bcc2", a: "#12395c" },
  teal: { bg: "#cdf0ee", d: "#0c484d", m: "#4ec4c0", l: "#a9e6e2", a: "#c2571a" },
  slate: { bg: "#e1e7ee", d: "#1f2a3a", m: "#93a3b8", l: "#cbd5e1", a: "#c2571a" },
};

// --- primitives -------------------------------------------------------------
// `cls` is a space-separated list: s = line, then one fill (w white, l, m, d, a)
// or none; t = thin line, sa = accent line, sm = mid line, dash = dashed.
const R = (x, y, w, h, rx = 0, cls = "s w") =>
  `<rect class="${cls}" x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}"/>`;
const C = (cx, cy, r, cls = "s w") => `<circle class="${cls}" cx="${cx}" cy="${cy}" r="${r}"/>`;
const E = (cx, cy, rx, ry, cls = "s w") =>
  `<ellipse class="${cls}" cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}"/>`;
const L = (x1, y1, x2, y2, cls = "s") =>
  `<line class="${cls}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`;
const P = (d, cls = "s") => `<path class="${cls}" d="${d}"/>`;
const G = (x, y, body, scale = 1) =>
  `<g transform="translate(${x} ${y})${scale === 1 ? "" : ` scale(${scale})`}">${body}</g>`;
const range = (n) => Array.from({ length: n }, (_, i) => i);
const f = (n) => Number(n.toFixed(1));

function gear(cx, cy, r, teeth = 12, cls = "s l") {
  const inner = r * 0.8;
  const step = (Math.PI * 2) / teeth;
  let d = "";
  for (const i of range(teeth)) {
    const a = i * step;
    const pts = [
      [inner, a - step * 0.28],
      [r, a - step * 0.16],
      [r, a + step * 0.16],
      [inner, a + step * 0.28],
    ].map(([rad, ang]) => `${f(cx + rad * Math.cos(ang))} ${f(cy + rad * Math.sin(ang))}`);
    d += `${i ? "L" : "M"}${pts.join(" L")} `;
  }
  return P(`${d}Z`, cls) + C(cx, cy, r * 0.45, "s w") + C(cx, cy, r * 0.16, "s d");
}

function fan(cx, cy, r) {
  const spokes = range(8)
    .map((i) => {
      const a = (i * Math.PI) / 4;
      return L(cx, cy, f(cx + r * Math.cos(a)), f(cy + r * Math.sin(a)), "s t sm");
    })
    .join("");
  return (
    C(cx, cy, r, "s l") +
    C(cx, cy, r * 0.68, "s t sm") +
    C(cx, cy, r * 0.38, "s t sm") +
    spokes +
    C(cx, cy, r, "s") +
    C(cx, cy, 6, "s d")
  );
}

// --- reusable objects (drawn around their own origin) -----------------------
const flask = (liquid = "m") =>
  P("M-18 -90 h36 v58 l50 104 a14 14 0 0 1 -13 20 h-110 a14 14 0 0 1 -13 -20 l50 -104 z", "s w") +
  P(`M-41 16 h82 l27 56 a14 14 0 0 1 -13 20 h-110 a14 14 0 0 1 -13 -20 z`, `s ${liquid}`) +
  L(-26, -90, 26, -90) +
  C(-10, 50, 5, "s w") +
  C(14, 66, 3.5, "s w");

const cup = (fill = "l") =>
  P("M-52 -30 h104 v34 a52 52 0 0 1 -104 0 z", `s ${fill}`) +
  P("M52 -18 h14 a18 18 0 0 1 0 36 h-20", "s") +
  L(-66, 66, 66, 66) +
  P("M-22 -48 q-10 -14 0 -28 q10 -14 0 -28", "s t") +
  P("M12 -48 q-10 -14 0 -28 q10 -14 0 -28", "s t");

const reel = (fill = "l") =>
  C(0, 0, 78, `s ${fill}`) +
  C(0, 0, 54, "s w") +
  range(6)
    .map((i) => {
      const a = (i * Math.PI) / 3;
      return C(f(34 * Math.cos(a)), f(34 * Math.sin(a)), 8, "s l");
    })
    .join("") +
  C(0, 0, 13, "s d");

const serverUnit = (y) =>
  R(-102, y, 204, 36, 4, "s l") +
  range(5)
    .map((i) => R(-92 + i * 22, y + 9, 15, 18, 2, "s t w"))
    .join("") +
  C(36, y + 12, 3, "d") +
  C(36, y + 25, 3, "a") +
  L(54, y + 11, 90, y + 11, "s t") +
  L(54, y + 18, 90, y + 18, "s t") +
  L(54, y + 25, 90, y + 25, "s t");

const rack = (units = 4) =>
  R(-120, -125, 240, units * 52 + 42, 8, "s w") + range(units).map((i) => serverUnit(-107 + i * 52)).join("");

const chip = () =>
  range(4)
    .map((i) => L(-18 + i * 12, -38, -18 + i * 12, 38, "s t"))
    .join("") +
  range(4)
    .map((i) => L(-38, -18 + i * 12, 38, -18 + i * 12, "s t"))
    .join("") +
  R(-28, -28, 56, 56, 6, "s w") +
  R(-13, -13, 26, 26, 3, "s m");

const cnc = () =>
  R(-110, -80, 220, 150, 10, "s w") +
  R(-92, -62, 120, 96, 6, "s l") +
  R(-44, -62, 24, 34, 2, "s d") +
  P("M-32 -28 v16", "s") +
  R(-62, 8, 60, 14, 2, "s w") +
  R(44, -62, 50, 62, 4, "s w") +
  R(52, -54, 34, 22, 2, "s m") +
  C(58, -16, 4, "d") +
  C(72, -16, 4, "a") +
  C(86, -16, 4, "d") +
  L(-110, 46, 110, 46) +
  R(-96, 70, 30, 10, 2, "s d") +
  R(66, 70, 30, 10, 2, "s d");

const pipeEnd = (cx, cy, r, fill = "l") => C(cx, cy, r, `s ${fill}`) + C(cx, cy, r * 0.62, "s w");

const vat = (level) =>
  P("M-34 -70 h68 v112 a34 20 0 0 1 -68 0 z", "s w") +
  P(`M-34 ${42 - level} h68 v${level} a34 20 0 0 1 -68 0 z`, "s m") +
  E(0, -70, 34, 10, "s l") +
  L(-46, 70, -30, 54) +
  L(46, 70, 30, 54);

// --- the covers --------------------------------------------------------------
const COVERS = {
  // Neuland — the mix shift: a flask beside bars that step up.
  "product-mix-shift-neuland": [
    "teal",
    G(250, 150, flask()) +
      R(370, 176, 30, 66, 3, "s l") +
      R(412, 132, 30, 110, 3, "s m") +
      R(454, 76, 30, 166, 3, "s d") +
      L(356, 242, 500, 242),
  ],
  // CarTrade — a car with a price tag on it.
  "cartrade-more-from-each-user": [
    "rose",
    P("M170 200 v-34 a12 12 0 0 1 10 -12 l44 -8 l40 -44 a12 12 0 0 1 9 -4 h92 a12 12 0 0 1 9 4 l44 46 l38 8 a12 12 0 0 1 10 12 v32 z", "s l") +
      P("M246 144 l30 -32 h44 v32 z", "s w") +
      P("M336 112 h34 l30 32 h-64 z", "s w") +
      L(160, 200, 480, 200) +
      C(232, 200, 28, "s w") +
      C(232, 200, 11, "s d") +
      C(404, 200, 28, "s w") +
      C(404, 200, 11, "s d") +
      G(470, 80, P("M0 0 h44 l22 22 l-22 22 h-44 a6 6 0 0 1 -6 -6 v-32 a6 6 0 0 1 6 -6 z", "s w") + C(42, 22, 5, "s a") + L(8, 16, 24, 16, "s t") + L(8, 28, 24, 28, "s t")),
  ],
  // Aeroflex — the skid: a frame carrying a tank, a pump and pipe runs.
  "aeroflex-skid-capacity": [
    "slate",
    R(170, 222, 300, 16, 3, "s d") +
      L(190, 238, 190, 256) +
      L(450, 238, 450, 256) +
      P("M190 222 v-150 h260 v150", "s") +
      R(212, 110, 84, 112, 14, "s l") +
      L(212, 142, 296, 142, "s t") +
      C(360, 190, 30, "s w") +
      C(360, 190, 10, "s d") +
      P("M296 160 h34 v6", "s") +
      P("M390 190 h34 v-92 h-170 v12", "s sa") +
      C(424, 130, 12, "s w") +
      L(424, 130, 430, 122, "s t"),
  ],
  // Neuland — the peptide bet: a chain of beads, and the vial it ends in.
  "neuland-peptide-bet": [
    "teal",
    P("M150 190 L200 120 L250 190 L300 120 L350 190 L400 120", "s") +
      [150, 250, 350].map((x) => C(x, 190, 20, "s m")).join("") +
      [200, 300].map((x) => C(x, 120, 20, "s l")).join("") +
      C(400, 120, 20, "s a") +
      G(476, 150, R(-24, -60, 48, 126, 10, "s w") + R(-24, 4, 48, 62, 10, "s l") + R(-28, -78, 56, 20, 4, "s d")),
  ],
  // Venus Pipes — a stack of tubes and the gauge that rates them.
  "venuspipes-pressure-rating-leaks": [
    "blue",
    [190, 254, 318].map((x) => pipeEnd(x, 222, 30)).join("") +
      [222, 286].map((x) => pipeEnd(x, 167, 30)).join("") +
      pipeEnd(254, 112, 30) +
      G(440, 130, C(0, 0, 58, "s w") + P("M-40 16 a43 43 0 1 1 80 0", "s t sm") + L(0, 0, 26, -28, "s sa") + C(0, 0, 7, "s d") + R(-10, 58, 20, 22, 2, "s l")),
  ],
  // Vintage Coffee — the instant-coffee jar and the cup it fills.
  "vincofe-ghost-kitchen": [
    "amber",
    G(250, 150, R(-50, -50, 100, 140, 16, "s w") + R(-50, 0, 100, 90, 16, "s m") + R(-36, 14, 72, 44, 4, "s w") + R(-42, -78, 84, 30, 6, "s d")) +
      G(410, 176, cup()),
  ],
  // Coforge — the speed dial it stopped quoting, over a line of code.
  "coforge-speed-fuel": [
    "violet",
    G(320, 190, P("M-120 0 a120 120 0 0 1 240 0 z", "s w") +
      P("M-92 0 a92 92 0 0 1 184 0", "s t sm") +
      range(7).map((i) => { const a = Math.PI + (i * Math.PI) / 6; return L(f(104 * Math.cos(a)), f(104 * Math.sin(a)), f(118 * Math.cos(a)), f(118 * Math.sin(a)), "s t"); }).join("") +
      L(0, 0, 62, -66, "s sa") +
      C(0, 0, 12, "s d")) +
      R(232, 212, 176, 40, 8, "s l") +
      L(250, 232, 290, 232, "s t") +
      L(302, 232, 362, 232, "s t") +
      C(388, 232, 4, "a"),
  ],
  // Shilpa Medicare — the vial, the syringe and the date that keeps moving.
  "shilpamed-guest-list-late": [
    "rose",
    G(230, 160, R(-34, -40, 68, 120, 10, "s w") + R(-34, 20, 68, 60, 10, "s l") + R(-22, -62, 44, 22, 3, "s w") + R(-28, -78, 56, 18, 4, "s d") + R(-22, -18, 44, 26, 2, "s t w")) +
      G(420, 150, R(-70, -64, 140, 132, 10, "s w") + R(-70, -64, 140, 34, 10, "s m") + L(-40, -78, -40, -52) + L(40, -78, 40, -52) +
        range(8).map((i) => R(-52 + (i % 4) * 28, -16 + Math.floor(i / 4) * 32, 18, 18, 3, i === 6 ? "s a" : "s t w")).join("")),
  ],
  // CCL — the road it built and the toll boom across it.
  "ccl-toll-road": [
    "amber",
    P("M150 262 L262 110 h116 L490 262 z", "s l") +
      L(320, 122, 320, 150, "s w") +
      L(320, 176, 320, 208, "s w") +
      L(320, 234, 320, 262, "s w") +
      R(196, 130, 26, 74, 4, "s d") +
      P("M214 146 L440 112", "s sa") +
      P("M214 146 L440 112", "s w dash") +
      G(450, 76, R(-28, -28, 56, 56, 8, "s w") + C(0, 0, 13, "s m") + P("M-5 -9 q10 9 0 18", "s t")),
  ],
  // CCL vs Vintage — two cups, one large and one small, on one counter.
  "ccl-vs-vintage": [
    "amber",
    G(236, 170, cup("m"), 1.15) + G(430, 190, cup("l"), 0.8) + L(150, 246, 500, 246),
  ],
  // HFCL — the cable drum, and the fibre it now draws itself.
  "hfcl-bricklayer-brickworks": [
    "blue",
    G(270, 150, reel()) +
      P("M270 228 h110 q40 0 40 -40 v-60", "s sa") +
      G(420, 96, range(5).map((i) => L(0, 0, -24 + i * 12, -44, "s t")).join("") + range(5).map((i) => C(-24 + i * 12, -48, 4, i === 2 ? "a" : "m")).join("")) +
      L(170, 238, 400, 238),
  ],
  // Laurus Labs — the reactor it now runs for other people's molecules.
  "lauruslabs-one-dish-other-chefs": [
    "green",
    G(280, 160, P("M-60 -60 h120 v90 a60 44 0 0 1 -120 0 z", "s w") + P("M-60 0 h120 v30 a60 44 0 0 1 -120 0 z", "s m") + E(0, -60, 60, 14, "s l") + L(0, -100, 0, 30) + R(-12, -116, 24, 18, 3, "s d") + P("M-26 30 h52", "s") + L(-74, 96, -48, 62) + L(74, 96, 48, 62)) +
      G(440, 120, P("M-34 0 a22 22 0 0 1 22 -22 h24 a22 22 0 0 1 0 44 h-24 a22 22 0 0 1 -22 -22 z", "s w") + P("M0 -22 h12 a22 22 0 0 1 0 44 h-12 z", "s a")) +
      G(440, 200, C(0, 0, 22, "s l") + L(-22, 0, 22, 0, "s t")),
  ],
  // Sterlite Tech — a fibre cable seen end-on, wired into a data hall.
  "stltech-signed-lease-rent": [
    "violet",
    G(240, 150, C(0, 0, 80, "s l") + C(0, 0, 60, "s w") + range(6).map((i) => { const a = (i * Math.PI) / 3; return C(f(36 * Math.cos(a)), f(36 * Math.sin(a)), 14, i % 2 ? "s m" : "s l"); }).join("") + C(0, 0, 12, "s d")) +
      P("M320 150 h46", "s sa") +
      G(450, 150, R(-72, -84, 144, 168, 6, "s w") + range(3).map((i) => R(-56, -68 + i * 48, 112, 34, 3, "s l") + C(38, -51 + i * 48, 4, i === 1 ? "a" : "d") + L(-44, -51 + i * 48, 10, -51 + i * 48, "s t")).join("")),
  ],
  // TD Power — the generator: a finned barrel on its bed, shaft out one end.
  "tdpowersys-booked-kitchen": [
    "slate",
    R(200, 86, 210, 136, 22, "s l") +
      range(7).map((i) => L(232 + i * 24, 86, 232 + i * 24, 222, "s t")).join("") +
      R(410, 126, 26, 56, 4, "s w") +
      R(436, 144, 60, 20, 3, "s d") +
      R(254, 54, 66, 32, 4, "s w") +
      C(287, 70, 6, "a") +
      R(176, 222, 258, 16, 3, "s d") +
      L(200, 238, 200, 256) +
      L(410, 238, 410, 256) +
      P("M164 110 q-18 20 0 40", "s t") +
      P("M150 98 q-28 32 0 64", "s t"),
  ],
  // Netweb — the server it builds, and the keys it hands over.
  "netweb-keeps-quoting-a-year": [
    "blue",
    G(260, 160, R(-70, -110, 140, 210, 8, "s w") + range(3).map((i) => R(-54, -94 + i * 40, 108, 28, 3, "s l") + C(38, -80 + i * 40, 3.5, "d") + L(-42, -80 + i * 40, 10, -80 + i * 40, "s t")).join("") + R(-54, 34, 108, 50, 3, "s t w") + range(5).map((i) => L(-42 + i * 21, 42, -42 + i * 21, 76, "s t sm")).join("")) +
      G(440, 150, C(0, -30, 30, "s w") + C(0, -38, 9, "s a") + P("M-8 0 h16 v86 h-16 z", "s l") + P("M8 44 h18 M8 64 h24", "s")),
  ],
  // Sterlite vs HFCL — two cable drums, side by side.
  "stltech-vs-hfcl": [
    "violet",
    G(232, 156, reel("m")) + G(424, 176, reel("l"), 0.74) + L(140, 236, 500, 236),
  ],
  // Aarti Pharmalabs — three vats; only the first is full.
  "aartipharm-fill-the-vats": [
    "teal",
    G(210, 160, vat(96)) + G(320, 160, vat(52)) + G(430, 160, vat(16)) + P("M210 66 v-22 h220 v22 M320 44 v22", "s sa"),
  ],
  // MTAR — a machined precision part, with a clock running beside it.
  "mtartech-order-book-clock": [
    "slate",
    G(240, 160, gear(0, 0, 80, 10, "s l")) +
      G(440, 150, C(0, 0, 62, "s w") + range(12).map((i) => { const a = (i * Math.PI) / 6; return L(f(50 * Math.cos(a)), f(50 * Math.sin(a)), f(56 * Math.cos(a)), f(56 * Math.sin(a)), "s t"); }).join("") + L(0, 0, 0, -38) + L(0, 0, 26, 14, "s sa") + C(0, 0, 6, "s d") + R(-8, -78, 16, 16, 2, "s d")),
  ],
  // MTAR — the fuel-cell hot box it ships most of, beside a liquid-propulsion engine nozzle.
  "mtartech-trains-ran-on-time": [
    "slate",
    R(170, 82, 160, 148, 8, "s l") +
      R(186, 98, 128, 88, 4, "s w") +
      range(7).map((i) => L(200 + i * 17, 106, 200 + i * 17, 178, "s t sm")).join("") +
      R(228, 58, 44, 24, 4, "s m") +
      R(186, 196, 128, 22, 4, "s w") +
      C(296, 207, 7, "s a") +
      R(182, 230, 22, 12, 2, "s d") +
      R(296, 230, 22, 12, 2, "s d") +
      R(416, 42, 32, 16, 4, "s d") +
      R(404, 58, 56, 60, 10, "s w") +
      L(404, 78, 460, 78, "s t sm") +
      L(404, 98, 460, 98, "s t sm") +
      P("M414 118 C414 152 386 204 372 252 L492 252 C478 204 450 152 450 118 Z", "s m") +
      P("M432 120 C432 160 418 210 410 252", "s t") +
      P("M396 210 H468", "s t"),
  ],
  // E2E — the rack, and the GPU that fills it.
  "e2e-hotel-new-wing": ["violet", G(300, 165, rack(4)) + G(476, 96, chip())],
  // Sansera — the connecting rod it is known for, and the gear it is betting on.
  "sansera-parts-that-never-see-an-engine": [
    "green",
    P("M196 98 L246 216 L286 200 L228 86 z", "s w") +
      L(214, 104, 258, 198, "s t sm") +
      C(208, 82, 28, "s w") +
      C(208, 82, 13, "s l") +
      C(272, 226, 44, "s w") +
      C(272, 226, 26, "s l") +
      gear(440, 124, 62, 12, "s m") +
      R(352, 232, 150, 16, 8, "s w") +
      R(376, 212, 30, 56, 6, "s w") +
      R(450, 212, 30, 56, 6, "s w") +
      C(391, 240, 5, "s l") +
      C(465, 240, 5, "s l"),
  ],
  // Aimtron — a populated board; one trace still has a gap in it.
  "aimtron-bridge-one-span": [
    "green",
    R(170, 60, 300, 190, 10, "s l") +
      [[186, 76], [454, 76], [186, 234], [454, 234]].map(([x, y]) => C(x, y, 5, "s w")).join("") +
      G(300, 150, chip()) +
      P("M338 138 h50 v-42 h34", "s") +
      P("M338 162 h30 M392 162 h30", "s sa") +
      P("M262 150 h-40 v60 h60", "s") +
      R(408, 82, 34, 26, 3, "s w") +
      R(422, 150, 28, 24, 3, "s w") +
      C(292, 210, 9, "s w") +
      range(4).map((i) => R(208 + i * 16, 84, 9, 30, 2, "s d")).join(""),
  ],
  // DEE Development — a piping spool: flanges, an elbow, a wider run.
  "deedev-wider-pipe-line-fill": [
    "slate",
    P("M150 196 h170 a60 60 0 0 0 60 -60 v-76 h60 v76 a120 120 0 0 1 -120 120 h-170 z", "s l") +
      R(196, 184, 18, 84, 3, "s d") +
      R(280, 184, 18, 84, 3, "s d") +
      R(368, 96, 84, 18, 3, "s d") +
      R(360, 44, 100, 18, 3, "s w") +
      P("M150 226 h100", "s t dash") +
      C(470, 220, 30, "s w") +
      C(470, 220, 17, "s m") +
      L(470, 190, 470, 172, "s sa"),
  ],
  // E2E vs Netweb — the rack that is rented out, and the box that is sold.
  "e2e-vs-netweb": [
    "violet",
    G(240, 176, rack(3), 0.92) +
      G(450, 170, R(-60, -90, 120, 180, 8, "s w") + range(3).map((i) => R(-46, -74 + i * 36, 92, 24, 3, "s l") + C(32, -62 + i * 36, 3.5, i ? "d" : "a")).join("") + range(4).map((i) => L(-36 + i * 24, 44, -36 + i * 24, 74, "s t sm")).join("")),
  ],
  // Shree Refrigerations — the marine chiller: two fans and a coil.
  "shreeref-stores-resupply": [
    "blue",
    R(170, 60, 300, 180, 12, "s w") +
      L(196, 80, 444, 80, "s t sm dash") +
      fan(250, 160, 50) +
      fan(390, 160, 50) +
      range(4).map((i) => P(`M470 ${84 + i * 36} a14 14 0 0 1 0 28`, "s sa")).join("") +
      R(196, 240, 34, 12, 2, "s d") +
      R(410, 240, 34, 12, 2, "s d") +
      P("M312 228 l16 0 M320 220 l0 16 M314 222 l12 12 M326 222 l-12 12", "s t sm"),
  ],
  // Gravita — the scrap battery that goes in and the ingots that come out.
  "gravita-toll-and-traffic": [
    "teal",
    G(230, 160, R(-70, -40, 140, 110, 8, "s w") + R(-70, -40, 140, 30, 8, "s l") + R(-50, -60, 26, 20, 3, "s d") + R(24, -60, 26, 20, 3, "s d") + P("M-14 14 h28 M0 0 v28", "s") + P("M-46 44 h28", "s")) +
      P("M316 150 h36 m-12 -12 l12 12 l-12 12", "s sa") +
      [[372, 208], [436, 208], [404, 164]].map(([x, y]) => P(`M${x} ${y + 40} l12 -40 h64 l12 40 z`, "s m") + P(`M${x + 12} ${y} h64`, "s")).join(""),
  ],
  // Shivalik Bimetal — the strip of two bonded metals, and the part cut from it.
  "sbcl-flour-to-bread": [
    "amber",
    P("M150 226 q150 -150 300 -112 l-6 26 q-134 -30 -274 106 z", "s m") +
      P("M170 246 q140 -136 274 -106 l-6 26 q-124 -22 -248 100 z", "s w") +
      G(440, 214, R(-56, -18, 112, 36, 4, "s l") + R(-56, -18, 30, 36, 4, "s d") + R(26, -18, 30, 36, 4, "s d") + L(-14, -18, -14, 18, "s t") + L(14, -18, 14, 18, "s t")) +
      C(206, 96, 28, "s w") +
      L(206, 96, 222, 82, "s sa") +
      C(206, 96, 5, "d"),
  ],
  // Azad — the turbine wheel: a hub ringed with aerofoil blades.
  "azad-workshop-for-every-client": [
    "blue",
    G(320, 150, range(14).map((i) => `<g transform="rotate(${f((i * 360) / 14)})">${P("M-9 -52 q-8 -34 10 -56 q14 26 8 56 z", "s l")}</g>`).join("") + C(0, 0, 54, "s w") + C(0, 0, 34, "s t sm") + range(6).map((i) => { const a = (i * Math.PI) / 3; return C(f(44 * Math.cos(a)), f(44 * Math.sin(a)), 3.5, "d"); }).join("") + C(0, 0, 16, "s a")),
  ],
  // Jyoti CNC — the machining centre.
  "jyoticnc-machines-hold-tolerance": ["slate", G(320, 150, cnc(), 1.15)],
  // Jyoti vs Macpower — two machines on one floor, one much the larger.
  "jyoticnc-vs-macpower": ["slate", G(244, 146, cnc(), 1.05) + G(458, 186, cnc(), 0.6) + L(110, 242, 540, 242)],
  // Macpower — the lathe chuck, three jaws on a bar.
  "macpower-every-table-booked": [
    "rose",
    G(270, 150, C(0, 0, 88, "s l") + C(0, 0, 66, "s t sm") + range(3).map((i) => `<g transform="rotate(${i * 120})">${R(-13, -82, 26, 50, 3, "s w")}${L(-13, -62, 13, -62, "s t")}${L(-13, -48, 13, -48, "s t")}</g>`).join("") + C(0, 0, 24, "s w") + C(0, 0, 10, "s d")) +
      R(294, 136, 150, 28, 3, "s w") +
      P("M444 136 l34 14 l-34 14 z", "s d") +
      G(470, 214, R(-30, -18, 60, 36, 4, "s w") + P("M-30 -18 l-20 -22", "s sa")),
  ],
  // KSH — the spool of winding wire, sold by weight.
  "kshintl-charges-by-the-gram": [
    "amber",
    G(260, 150, R(-70, -96, 140, 20, 6, "s d") + R(-70, 76, 140, 20, 6, "s d") + R(-52, -76, 104, 152, 4, "s m") + range(9).map((i) => L(-52, -60 + i * 17, 52, -68 + i * 17, "s t")).join("") + P("M52 40 q60 10 70 60", "s")) +
      G(450, 170, P("M-60 30 h120 l-14 26 h-92 z", "s w") + L(0, 30, 0, -50) + L(-50, -50, 50, -50) + P("M-70 -6 a20 12 0 0 0 40 0 z", "s l") + P("M30 -6 a20 12 0 0 0 40 0 z", "s l") + P("M-50 -50 l-20 44 M-50 -50 l20 44 M50 -50 l-20 44 M50 -50 l20 44", "s t") + C(0, -50, 6, "s a")),
  ],
  // Welspun Corp — line pipe: big bore, spiral seam.
  "welcorp-stitching-promise-holds": [
    "slate",
    P("M196 96 h250 v120 h-250 z", "s l") +
      range(5).map((i) => P(`M${236 + i * 46} 96 q26 60 0 120`, "s t")).join("") +
      E(446, 156, 26, 60, "s l") +
      E(196, 156, 26, 60, "s w") +
      E(196, 156, 15, 42, "s m") +
      P("M300 60 l10 22 l10 -22", "s sa") +
      L(310, 40, 310, 60, "s sa") +
      L(150, 240, 500, 240),
  ],
  // Entero — the chemist's shop it keeps buying.
  "entero-bought-the-shops": [
    "green",
    R(190, 110, 260, 140, 4, "s w") +
      P("M176 110 l24 -50 h240 l24 50 z", "s l") +
      range(5).map((i) => P(`M${176 + i * 57.6} 110 a28.8 22 0 0 0 57.6 0`, i % 2 ? "s w" : "s m")).join("") +
      R(214, 160, 110, 62, 3, "s l") +
      L(269, 160, 269, 222, "s t") +
      R(356, 160, 62, 90, 3, "s w") +
      C(406, 208, 4, "d") +
      G(320, 84, C(0, 0, 20, "s w") + P("M-10 0 h20 M0 -10 v20", "s sa")) +
      L(160, 250, 480, 250),
  ],
  // Laurus vs Neuland — two flasks, one filling up to the other's line.
  "lauruslabs-vs-neuland": ["green", G(236, 160, flask("l")) + G(420, 160, flask("m")) + L(140, 256, 500, 256)],
  // Acutaas — the molecule that paid for the rest.
  "acutaas-crop-paid-for-fields": [
    "violet",
    G(260, 150, P("M0 -70 L60.6 -35 V35 L0 70 L-60.6 35 V-35 Z", "s w") + P("M0 -50 L43 -25 M43 25 L0 50 M-43 25 V-25", "s t sm") + L(60.6, -35, 112, -65) + L(60.6, 35, 112, 65) + L(-60.6, 35, -108, 62) + C(112, -65, 15, "s m") + C(112, 65, 15, "s a") + C(-108, 62, 15, "s l")) +
      G(456, 170, flask(), 0.72),
  ],
  // Aeroflex — the corrugated hose, a fitting on each end, on a cooling loop.
  "aeroflex-pipe-fitter-contractor": [
    "blue",
    range(11).map((i) => R(204 + i * 22, 120, 16, 60, 8, i % 2 ? "s l" : "s w")).join("") +
      R(160, 126, 40, 48, 4, "s d") +
      R(140, 136, 22, 28, 3, "s w") +
      R(448, 126, 40, 48, 4, "s d") +
      R(486, 136, 22, 28, 3, "s w") +
      P("M150 196 v34 h348 v-34", "s sa") +
      P("M300 222 l14 8 l-14 8", "s sa") +
      P("M240 86 q10 -14 0 -28 M320 86 q10 -14 0 -28 M400 86 q10 -14 0 -28", "s t sm"),
  ],
  // KRN — the fin-and-tube coil.
  "krn-hall-six-times": [
    "teal",
    R(190, 60, 260, 190, 6, "s w") +
      range(15).map((i) => L(204 + i * 16.6, 60, 204 + i * 16.6, 250, "s t sm")).join("") +
      P("M170 88 h280 a16 16 0 0 1 0 32 h-260 a16 16 0 0 0 0 32 h260 a16 16 0 0 1 0 32 h-260 a16 16 0 0 0 0 32 h280", "s sa") +
      R(150, 78, 22, 20, 3, "s d") +
      R(468, 206, 22, 20, 3, "s d"),
  ],
  // ideaForge — the surveillance quadcopter: four rotors, a body, legs and the camera under it.
  "ideaforge-farms-on-armys-rain": [
    "rose",
    E(236, 92, 40, 7, "s t w") +
      E(404, 92, 40, 7, "s t w") +
      L(282, 128, 236, 96) +
      L(358, 128, 404, 96) +
      R(226, 90, 20, 10, 3, "s d") +
      R(394, 90, 20, 10, 3, "s d") +
      L(274, 142, 190, 118) +
      L(366, 142, 450, 118) +
      R(178, 110, 24, 14, 3, "s d") +
      R(438, 110, 24, 14, 3, "s d") +
      E(190, 104, 50, 9, "s l") +
      E(450, 104, 50, 9, "s l") +
      L(190, 95, 190, 104, "s t") +
      L(450, 95, 450, 104, "s t") +
      R(268, 126, 104, 44, 14, "s m") +
      P("M288 126 a32 20 0 0 1 64 0", "s w") +
      C(320, 148, 4, "a") +
      P("M290 170 l-24 52 M350 170 l24 52", "s") +
      L(244, 222, 290, 222) +
      L(350, 222, 396, 222) +
      L(320, 170, 320, 180) +
      C(320, 194, 15, "s w") +
      C(320, 194, 6, "s a") +
      P("M220 252 q100 -26 200 0", "s t sm dash"),
  ],
  // Unimech — what it makes: a jet engine held in an engine-handling stand, clamped by a ring.
  "unimech-hangar-twice-its-fleet": [
    "amber",
    P("M230 78 L430 100 Q458 104 458 130 L458 150 Q458 176 430 180 L230 202 Z", "s l") +
      P("M458 124 L500 140 L458 156", "s w") +
      E(230, 140, 30, 62, "s w") +
      E(230, 140, 20, 44, "s m") +
      range(6)
        .map((i) => {
          const a = (i * Math.PI) / 3;
          return L(230, 140, f(230 + 18 * Math.cos(a)), f(140 + 40 * Math.sin(a)), "s t");
        })
        .join("") +
      C(230, 140, 8, "s d") +
      P("M340 89 Q354 140 340 191", "s sa") +
      L(300, 196, 300, 236) +
      L(404, 184, 404, 236) +
      R(282, 190, 36, 10, 3, "s d") +
      R(386, 178, 36, 10, 3, "s d") +
      R(180, 236, 300, 14, 4, "s w") +
      C(206, 260, 9, "s d") +
      C(454, 260, 9, "s d"),
  ],
  // Pondy Oxides — what it makes: a rotary furnace charged with scrap batteries, tapping lead into a mould, ingots stacked in front.
  "pocl-lead-press-ran-slow": [
    "slate",
    L(160, 240, 500, 240) +
      R(170, 186, 80, 54, 6, "s l") +
      R(170, 186, 80, 12, 3, "s w") +
      R(184, 176, 12, 10, 2, "s d") +
      R(224, 176, 12, 10, 2, "s d") +
      L(184, 214, 236, 214, "s t") +
      L(184, 224, 222, 224, "s t") +
      P("M250 194 Q268 132 288 134", "s t sm dash") +
      R(300, 100, 140, 68, 8, "s l") +
      L(336, 100, 336, 168, "s t") +
      L(404, 100, 404, 168, "s t") +
      P("M440 112 L480 126 L480 142 L440 156 Z", "s m") +
      R(480, 130, 22, 8, 2, "s d") +
      E(300, 134, 12, 34, "s w") +
      C(300, 134, 6, "s d") +
      L(345, 194, 345, 240) +
      L(415, 194, 415, 240) +
      C(345, 182, 12, "s w") +
      C(345, 182, 4, "s d") +
      C(415, 182, 12, "s w") +
      C(415, 182, 4, "s d") +
      C(458, 152, 4, "s d") +
      L(458, 158, 458, 222, "s sa") +
      R(438, 222, 40, 18, 3, "s w") +
      R(442, 228, 32, 8, 1, "a") +
      [262, 296, 330].map((x) => P(`M${x} 240 l5 -18 h22 l5 18 z`, "s m")).join("") +
      [279, 313].map((x) => P(`M${x} 222 l5 -18 h22 l5 18 z`, "s m")).join("") +
      P("M296 204 l5 -18 h22 l5 18 z", "s m"),
  ],
  // Bhagyanagar — what it makes: a coil of copper strip unrolling into a flat bar, bus bars stacked on a bench, rods bundled in front.
  "bhagyangr-five-paise-of-every-copper-rupee": [
    "blue",
    L(160, 240, 500, 240) +
      C(228, 140, 60, "s l") +
      P("M222 140 a6 6 0 0 0 12 0 a12 12 0 0 0 -24 0 a18 18 0 0 0 36 0 a24 24 0 0 0 -48 0 a30 30 0 0 0 60 0 a36 36 0 0 0 -72 0 a42 42 0 0 0 84 0 a48 48 0 0 0 -96 0 a54 54 0 0 0 54 54", "s sa") +
      R(228, 194, 120, 8, 2, "s a") +
      [168, 182, 196].map((y) =>
        P(`M380 ${y} h90 l20 -12 h-90 z`, "s w") +
        P(`M470 ${y} l20 -12 v14 l-20 12 z`, "s l") +
        R(380, y, 90, 14, 0, "s a")
      ).reverse().join("") +
      R(370, 210, 130, 10, 2, "s w") +
      L(380, 220, 380, 240) +
      L(490, 220, 490, 240) +
      C(312, 230, 10, "s a") +
      C(334, 230, 10, "s a") +
      C(323, 213, 10, "s a"),
  ],
  // EMS sector map — the product every name in the piece makes: one board, one chip, the traces
  // between. Kept to the centre column so the Desk hero's centre crop still shows the chip.
  "ems-chain-two-cohorts": [
    "teal",
    R(220, 60, 200, 200, 10, "s l") +
      [[232, 72], [408, 72], [232, 248], [408, 248]].map(([x, y]) => C(x, y, 5, "s w")).join("") +
      // traces first so the chip and pads sit on top of them
      P("M300 120 V96 H252", "s t") +
      P("M336 120 V84 H388", "s t") +
      P("M360 152 H394 V112", "s t") +
      P("M280 176 H248 V218", "s t") +
      P("M324 200 V234 H374", "s t") +
      C(252, 96, 5, "s w") +
      C(388, 84, 5, "s w") +
      C(394, 112, 5, "s w") +
      C(248, 218, 5, "s w") +
      C(374, 234, 5, "s a") +
      // small parts: two capacitors, one resistor
      R(240, 130, 12, 22, 3, "s w") +
      R(256, 130, 12, 22, 3, "s w") +
      R(378, 170, 28, 12, 3, "s m") +
      // the chip: legs, body, the lid mark
      range(4).map((i) => L(300 + i * 12, 120, 300 + i * 12, 132) + L(300 + i * 12, 188, 300 + i * 12, 200)).join("") +
      range(4).map((i) => L(280, 140 + i * 12, 292, 140 + i * 12) + L(348, 140 + i * 12, 360, 140 + i * 12)).join("") +
      R(292, 132, 56, 56, 4, "s d") +
      C(302, 142, 4, "s a"),
  ],
  // Avalon vs Centum — each one's product, anchor on the left: Avalon's box build (an enclosure with the board,
  // its connectors and a cable out); Centum's design-led work, a satellite with its panels and antenna.
  "avalon-vs-centum": [
    "slate",
    L(120, 236, 340, 236) +
      R(140, 104, 190, 132, 10, "s w") +
      R(158, 122, 104, 76, 4, "s l") +
      range(4).map((i) => L(172 + i * 22, 122, 172 + i * 22, 198, "s t")).join("") +
      R(190, 140, 40, 40, 4, "s d") +
      C(198, 148, 3.5, "s a") +
      [138, 164, 190].map((y) => R(280, y - 8, 30, 16, 3, "s m")).join("") +
      R(158, 210, 104, 12, 3, "s w") +
      P("M310 190 C356 190 346 236 372 236", "s") +
      L(392, 66, 392, 220, "s t dash") +
      R(456, 128, 56, 56, 6, "s m") +
      C(484, 156, 9, "s w") +
      R(400, 140, 52, 32, 3, "s l") +
      L(426, 140, 426, 172, "s t") +
      L(400, 156, 452, 156, "s t") +
      R(516, 140, 52, 32, 3, "s l") +
      L(542, 140, 542, 172, "s t") +
      L(516, 156, 568, 156, "s t") +
      L(484, 128, 484, 100) +
      P("M466 92 a18 10 0 0 0 36 0", "s w") +
      C(484, 86, 5, "s a"),
  ],
  // Pine Labs — what it makes: a card terminal printing a receipt with a card in its slot, beside a QR soundbox.
  "pinelabs-toll-booths-rides-free": [
    "rose",
    P("M276 70 V40 l6 -4 l6 4 l6 -4 l6 4 l6 -4 l6 4 l6 -4 l6 4 l6 -4 l6 4 V70", "s w") +
      L(286, 50, 324, 50, "s t") +
      L(286, 58, 314, 58, "s t") +
      R(248, 66, 114, 178, 16, "s l") +
      R(262, 82, 86, 56, 6, "s w") +
      L(272, 98, 320, 98, "s t") +
      L(272, 110, 334, 110, "s t") +
      R(272, 120, 30, 8, 2, "a") +
      range(4)
        .map((r) => range(3).map((c) => R(268 + c * 26, 150 + r * 18, 20, 12, 3, r === 3 && c === 2 ? "s a" : "s w")).join(""))
        .join("") +
      R(272, 222, 66, 42, 4, "s m") +
      L(272, 234, 338, 234, "s d") +
      P("M232 112 q-10 14 0 28", "s sa") +
      P("M220 104 q-18 22 0 44", "s sa") +
      R(398, 112, 100, 132, 16, "s w") +
      R(418, 128, 60, 60, 4, "s l") +
      [[422, 132], [458, 132], [422, 168]].map(([x, y]) => R(x, y, 16, 16, 2, "s d")).join("") +
      [[446, 148], [452, 162], [462, 172], [442, 174], [466, 154]].map(([x, y]) => R(x, y, 6, 6, 1, "d")).join("") +
      range(4).map((i) => L(418, 204 + i * 9, 478, 204 + i * 9, "s t")).join("") +
      P("M508 150 q10 14 0 28", "s sa") +
      P("M520 142 q18 22 0 44", "s sa"),
  ],
};

// Yash Highvoltage — a ribbed transformer bushing and a cutaway condenser core.
// The mounting flange, terminal and graded layers are the product, not the story's metaphor.
COVERS["yashhvolt-two-opening-days"] = [
  "rose",
  L(156, 250, 510, 250) +
    // mounting flange and transformer-side insulated tail
    R(206, 198, 94, 18, 5, "s l") +
    E(253, 198, 58, 12, "s w") +
    [213, 293].map((x) => C(x, 198, 4, "s a")).join("") +
    R(240, 216, 26, 28, 3, "s w") +
    // central housing, with the sheds widening toward the flange
    P("M240 76 h26 l12 112 h-50 z", "s w") +
    range(8).map((i) => {
      const y = 86 + i * 13;
      const half = 20 + i * 2;
      return P(`M${253-half} ${y} q${half} -8 ${half*2} 0 l-5 7 h-${half*2-10} z`, "s m");
    }).join("") +
    R(245, 50, 16, 25, 3, "s a") +
    R(237, 71, 32, 8, 2, "s l") +
    L(249, 57, 257, 57, "s t") +
    // a second product view: the concentric grading layers around its conductor
    P("M384 92 h54 l14 126 h-82 z", "s l") +
    P("M391 95 h40 l10 117 h-60 z", "s w") +
    P("M399 98 h24 l7 108 h-38 z", "s m") +
    P("M407 72 h8 v153 h-8 z", "s a") +
    [119, 148, 177].map((y) => L(387, y, 435, y, "s t")).join("") +
    E(411, 218, 47, 10, "s w") +
    R(397, 228, 28, 16, 3, "s l"),
];

// Sterlite Tech — glass at one end, a plug at the other: the preform necking down into the fibre it is
// drawn into, the fibre looped once, and the pre-terminated connector it ends in.
COVERS["stltech-tenants-moved-in"] = [
  "violet",
  L(140, 250, 540, 250) +
    // the glass preform with its core, tapering to the drawn fibre
    R(170, 44, 48, 146, 10, "s l") +
    L(194, 56, 194, 182, "s t sm") +
    P("M170 186 L190 226 h8 L218 186", "s l") +
    // the draw furnace ringing the neck
    R(156, 196, 76, 14, 4, "s m") +
    C(194, 230, 5, "a") +
    // the fibre, looped once on its way to the connector
    P("M194 236 C206 262 254 262 276 236 C296 212 272 192 254 210 C238 228 268 252 322 238 L370 210", "s") +
    // boot, connector body with its latch, ferrule and the fibre ends in it
    P("M370 196 L400 186 v44 L370 222 z", "s m") +
    R(400, 176, 94, 64, 6, "s w") +
    R(420, 164, 42, 12, 3, "s l") +
    L(414, 208, 480, 208, "s t") +
    R(494, 190, 30, 36, 3, "s l") +
    range(4).map((i) => L(524, 196 + i * 8, 536, 196 + i * 8, i === 1 ? "s sa" : "s t")).join(""),
];

// Steel Strips Wheels — the two wheels it makes, side by side: a pressed steel wheel with its vent holes and
// lug nuts, and the cast alloy wheel with open spokes that now carries the growth.
COVERS["sswl-sign-says-steel"] = [
  "green",
  L(140, 250, 540, 250) +
    // steel wheel: rim, pressed disc, six vent holes, five lug holes, centre bore
    C(240, 146, 98, "s l") +
    C(240, 146, 84, "s w") +
    C(240, 146, 70, "s m") +
    range(6).map((i) => {
      const a = (i * Math.PI) / 3 + Math.PI / 6;
      return C(f(240 + 48 * Math.cos(a)), f(146 + 48 * Math.sin(a)), 11, "s w");
    }).join("") +
    C(240, 146, 26, "s l") +
    range(5).map((i) => {
      const a = (i * 2 * Math.PI) / 5 - Math.PI / 2;
      return C(f(240 + 17 * Math.cos(a)), f(146 + 17 * Math.sin(a)), 3.5, "s d");
    }).join("") +
    C(240, 146, 8, "s w") +
    // alloy wheel: rim, five open spokes from the hub, accent centre cap
    C(442, 146, 98, "s l") +
    C(442, 146, 84, "s w") +
    range(5).map((i) => {
      const a = (i * 2 * Math.PI) / 5 - Math.PI / 2;
      const pt = (r, da) => `${f(442 + r * Math.cos(a + da))} ${f(146 + r * Math.sin(a + da))}`;
      return P(`M${pt(22, -0.32)} L${pt(82, -0.12)} A82 82 0 0 1 ${pt(82, 0.12)} L${pt(22, 0.32)} Z`, "s m");
    }).join("") +
    C(442, 146, 26, "s l") +
    C(442, 146, 11, "s a"),
];

// Ather Energy — the product in side view: a family electric scooter with its flat floorboard, the battery pack
// slung beneath it, the long seat over the rear panel, the leg shield and handlebar, and the headlamp.
COVERS["atherenerg-queue-out-the-door"] = [
  "blue",
  L(140, 250, 540, 250) +
    // rear and front fenders behind the wheels
    P("M168 204 A46 46 0 0 1 260 204", "s t") +
    P("M412 204 A46 46 0 0 1 504 204", "s t") +
    // wheels: tyre, rim, hub
    [214, 458].map((x) => C(x, 212, 38, "s d") + C(x, 212, 24, "s l") + C(x, 212, 7, "s w")).join("") +
    // rear body panel and the long seat over it
    P("M170 172 C172 140 210 126 258 128 L334 132 L344 180 L252 186 C224 186 196 182 170 172 Z", "s m") +
    P("M194 126 C208 108 298 106 326 116 L330 132 L196 134 Z", "s d") +
    // flat floorboard and the battery pack beneath it
    R(262, 174, 142, 14, 4, "s l") +
    R(284, 188, 98, 16, 3, "s d") +
    range(3).map((i) => L(306 + i * 26, 191, 306 + i * 26, 201, "s t")).join("") +
    // leg shield up to the handlebar, the fork down to the front wheel
    P("M394 188 L404 100 C406 86 420 80 432 88 L446 188 Z", "s w") +
    L(436, 150, 458, 212) +
    L(418, 84, 424, 60) +
    L(398, 58, 450, 58) +
    R(388, 54, 12, 8, 2, "s d") +
    R(448, 54, 12, 8, 2, "s d") +
    // headlamp
    C(440, 104, 7, "s a"),
];

// Acutaas Chemicals (Q2 FY27) — where the intermediates are made: a jacketed reactor with its agitator, the batch
// run off through a valve into drums.
COVERS["acutaas-farm-raised-forecast"] = [
  "amber",
  L(150, 252, 520, 252) +
    // legs, jacket, the vessel inside it and the batch
    L(234, 226, 222, 252) +
    L(326, 226, 338, 252) +
    P("M214 96 h132 v104 a66 38 0 0 1 -132 0 z", "s l") +
    P("M226 104 h108 v96 a54 30 0 0 1 -108 0 z", "s w") +
    P("M226 168 h108 v32 a54 30 0 0 1 -108 0 z", "s m") +
    E(280, 96, 66, 14, "s l") +
    // motor and gearbox on the head, the shaft and two impellers
    R(262, 42, 36, 32, 4, "s d") +
    R(270, 74, 20, 14, 2, "s w") +
    L(280, 88, 280, 204) +
    P("M256 200 l24 -8 l24 8", "s") +
    P("M262 150 l18 -6 l18 6", "s t") +
    R(314, 70, 12, 18, 2, "s w") +
    // the run-off line, its valve, and the drums it fills
    P("M280 238 v6 h96 v-40 h14", "s sa") +
    C(376, 222, 7, "s a") +
    R(390, 150, 56, 98, 6, "s w") +
    E(418, 150, 28, 6, "s l") +
    L(390, 178, 446, 178, "s t") +
    L(390, 222, 446, 222, "s t") +
    R(456, 172, 56, 76, 6, "s l") +
    E(484, 172, 28, 6, "s w") +
    L(456, 198, 512, 198, "s t") +
    L(456, 228, 512, 228, "s t"),
];

// Aarti Pharmalabs, Q2 FY27 — the Xanthine reactors nearly full, on one feed header, and the drums of product
// stacked beside them.
COVERS["aartipharm-vats-filling-till-not"] = [
  "teal",
  L(140, 252, 540, 252) +
    G(188, 172, vat(92)) +
    G(288, 172, vat(84)) +
    G(388, 172, vat(74)) +
    // feed header across the vessel heads, with its valve
    P("M188 92 v-22 h200 v22 M288 70 v22", "s") +
    C(338, 70, 7, "s a") +
    // run-off from the last vessel to the drums
    P("M388 226 v12 h56", "s sa") +
    // two drums on the floor, one on top
    R(446, 196, 44, 56, 6, "s w") +
    E(468, 196, 22, 5, "s l") +
    L(446, 218, 490, 218, "s t") +
    R(494, 196, 44, 56, 6, "s l") +
    E(516, 196, 22, 5, "s w") +
    L(494, 218, 538, 218, "s t") +
    R(470, 138, 44, 56, 6, "s m") +
    E(492, 138, 22, 5, "s l") +
    L(470, 160, 514, 160, "s t"),
];

// Navin Fluorine — what it makes: a distillation column on its skirt, its overhead line running through a valve
// to a tall returnable refrigerant cylinder (shoulder band, neck valve, foot ring), beside a squat refrigerant can
// with its handle collar and label.
COVERS["navinfluor-theatres-opened-late"] = [
  "violet",
  G(-18, 0, L(160, 252, 530, 252) +
    // the column: skirt, shell, alternating trays, a manway
    P("M200 252 l6 -24 h36 l6 24 z", "s d") +
    R(198, 52, 52, 178, 24, "s l") +
    range(6).map((i) => (i % 2 ? L(210, 82 + i * 22, 250, 82 + i * 22, "s t") : L(198, 82 + i * 22, 238, 82 + i * 22, "s t"))).join("") +
    C(224, 210, 7, "s w") +
    // overhead line through a valve to the cylinder's side outlet
    P("M224 52 V36 H382 V70 H354", "s") +
    C(300, 36, 7, "s a") +
    // tall returnable cylinder: domed body, shoulder band, neck, valve, foot ring
    P("M310 116 a30 30 0 0 1 60 0 V236 a8 8 0 0 1 -8 8 h-44 a8 8 0 0 1 -8 -8 Z", "s w") +
    R(310, 126, 60, 18, 0, "s m") +
    R(332, 76, 16, 12, 2, "s l") +
    R(328, 62, 24, 14, 3, "s d") +
    E(340, 58, 14, 4, "s a") +
    R(314, 240, 52, 12, 3, "s d") +
    // squat refrigerant can: body, handle collar with its opening, label, foot ring
    P("M412 176 q0 -14 40 -16 q40 2 40 16 v62 q0 10 -10 10 h-60 q-10 0 -10 -10 z", "s m") +
    P("M424 166 v-30 a6 6 0 0 1 6 -6 h44 a6 6 0 0 1 6 6 v30", "s w") +
    R(436, 138, 32, 10, 5, "s l") +
    R(412, 196, 80, 24, 0, "s w") +
    L(424, 204, 470, 204, "s t") +
    L(424, 212, 458, 212, "s t") +
    R(416, 244, 72, 8, 3, "s d")),
];

// Quality Power — what it makes: air-core reactors (the HVDC / FACTS coils), each a wound cylinder with its spider
// arms on top and a terminal pad, standing on ribbed post insulators; the big one bussed to a smaller one.
const airCoreReactor = (cx, yt, yb, rx, ry, insX) =>
  // post insulators from the bottom spider to the plinth, ribs over the stem
  insX
    .map((x) => R(x - 5, yb + ry + 10, 10, 244 - (yb + ry + 10), 2, "s l") +
      range(Math.floor((244 - (yb + ry + 18)) / 8)).map((i) => E(x, yb + ry + 20 + i * 8, i % 2 ? 7 : 12, i % 2 ? 2 : 3, "s w")).join(""))
    .join("") +
  R(cx - rx - 6, yb + ry, 2 * rx + 12, 10, 3, "s d") +
  // the winding: body, bands following the front of the cylinder, spacer sticks
  P(`M${cx - rx} ${yt} V${yb} A${rx} ${ry} 0 0 0 ${cx + rx} ${yb} V${yt}`, "s w") +
  range(Math.floor((yb - yt) / 14)).map((i) => P(`M${cx - rx} ${yt + 14 + i * 14} A${rx} ${ry} 0 0 0 ${cx + rx} ${yt + 14 + i * 14}`, "s t")).join("") +
  [-0.55, 0, 0.55].map((k) => L(f(cx + k * rx), yt + ry + 2, f(cx + k * rx), yb + ry * 0.8, "s t sm")).join("") +
  // top: the spider arms across the open end, hub
  E(cx, yt, rx, ry, "s l") +
  range(6).map((i) => { const a = (i * Math.PI) / 3; return L(cx, yt, f(cx + rx * Math.cos(a)), f(yt + ry * Math.sin(a)), "s t"); }).join("") +
  C(cx, yt, 5, "s d");

COVERS["qpower-smallest-workshop-best-margin"] = [
  "slate",
  L(150, 252, 530, 252) +
    R(194, 244, 152, 8, 2, "s m") +
    R(400, 244, 96, 8, 2, "s m") +
    airCoreReactor(270, 60, 166, 72, 16, [214, 270, 326]) +
    airCoreReactor(448, 122, 182, 44, 10, [420, 476]) +
    // terminal pads and the bus between them
    R(342, 74, 18, 9, 2, "s a") +
    R(386, 128, 18, 8, 2, "s a") +
    P("M360 78 H372 V132 H386", "s sa"),
];

// Shree Refrigerations H1 FY27 — what it makes: a naval chiller plant on its skid. Two shells (evaporator over
// condenser), the oil-free magnetic-bearing compressor on top, the control panel cabinet beside it.
COVERS["shreeref-four-crates-out"] = [
  "green",
  // skid and its feet
  R(176, 236, 280, 12, 3, "s d") +
    R(188, 248, 16, 10, 2, "s d") +
    R(428, 248, 16, 10, 2, "s d") +
    // condenser (lower) and evaporator (upper) shells, tube sheets at each end
    R(190, 176, 252, 52, 26, "s l") +
    L(222, 176, 222, 228, "s t") +
    L(410, 176, 410, 228, "s t") +
    R(204, 118, 224, 48, 24, "s w") +
    L(234, 118, 234, 166, "s t") +
    L(398, 118, 398, 166, "s t") +
    L(258, 166, 258, 176) +
    L(374, 166, 374, 176) +
    // water nozzles on the shell ends
    P("M190 196 H170 M190 210 H170", "s sm") +
    P("M204 136 H184 M204 150 H184", "s sm") +
    // compressor: motor body and volute, suction from the evaporator, discharge to the condenser
    R(250, 70, 84, 40, 12, "s m") +
    C(346, 90, 22, "s l") +
    C(346, 90, 8, "s d") +
    L(292, 110, 292, 118) +
    P("M368 90 H420 V176", "s sa") +
    // control panel cabinet: screen, three buttons, vents
    R(470, 92, 64, 144, 6, "s w") +
    R(482, 106, 40, 26, 3, "s l") +
    C(489, 148, 5, "s a") +
    C(502, 148, 5, "s d") +
    C(515, 148, 5, "s d") +
    range(4).map((i) => L(484, 176 + i * 12, 520, 176 + i * 12, "s t sm")).join("") +
    P("M470 120 H446 V176", "s t"),
];

// International Gemmological Institute — what it makes: a grading report. A brilliant-cut diamond on the stage of a
// grading microscope, and beside it the certificate it earns, with its seal.
COVERS["igil-toll-booth-never-raises"] = [
  "rose",
  G(32, -8,
  // microscope: base, pillar, arm, objective tube and lens over the stage
  R(170, 238, 180, 12, 4, "s d") +
    R(318, 76, 18, 162, 4, "s l") +
    P("M327 92 H252 V104", "s") +
    R(232, 52, 40, 52, 8, "s w") +
    R(240, 104, 24, 14, 3, "s m") +
    L(244, 64, 260, 64, "s t") +
    // stage
    R(196, 218, 112, 8, 2, "s m") +
    // the diamond: crown, girdle, pavilion, facet lines
    P("M206 164 L228 138 H276 L298 164 L252 212 Z", "s w") +
    L(206, 164, 298, 164) +
    P("M228 138 L240 164 L252 138 L264 164 L276 138", "s t") +
    P("M240 164 L252 212 L264 164", "s t") +
    P("M206 164 L252 212 L298 164", "s t") +
    // a glint from the lens to the stone
    L(252, 120, 252, 132, "s sa") +
    // the report card: header bar, a small stone, text lines, the seal
    R(378, 58, 150, 184, 8, "s w") +
    R(378, 58, 150, 28, 8, "s m") +
    P("M402 112 L410 102 H426 L434 112 L418 128 Z", "s l") +
    range(3).map((i) => L(448, 104 + i * 10, 510, 104 + i * 10, "s t")).join("") +
    range(4).map((i) => L(396, 146 + i * 14, 510, 146 + i * 14, "s t sm")).join("") +
    C(492, 214, 16, "s a") +
    C(492, 214, 9, "s w"),
  0.9),
];

// Goldiam International — what it makes: lab-grown diamond jewellery for retailers' windows. A display bust wearing a
// necklace with a brilliant-cut pendant, and beside it a solitaire ring on its cushion stand.
COVERS["goldiam-dresses-other-peoples-windows"] = [
  "violet",
  // the display bust: neck, shoulders, plinth
  P("M252 62 C252 42 292 42 292 62 L294 108 C336 118 360 150 364 196 L368 236 H176 L180 196 C184 150 208 118 250 108 Z", "s w") +
    R(166, 236, 212, 14, 4, "s d") +
    // the necklace chain, with small stones along it
    P("M238 112 Q246 158 272 170 Q298 158 306 112", "s sm") +
    range(5)
      .map((i) => {
        const t = (i + 1) / 6;
        const x = f((1 - t) * (1 - t) * 238 + 2 * (1 - t) * t * 246 + t * t * 272);
        const y = f((1 - t) * (1 - t) * 112 + 2 * (1 - t) * t * 158 + t * t * 170);
        return C(x, y, 3.5, "s l") + C(f(544 - x), y, 3.5, "s l");
      })
      .join("") +
    // the pendant: crown, girdle, pavilion, facet lines
    P("M254 182 L263 172 H281 L290 182 L272 206 Z", "s w") +
    L(254, 182, 290, 182) +
    P("M263 172 L268 182 L272 172 L276 182 L281 172", "s t") +
    P("M268 182 L272 206 L276 182", "s t") +
    L(272, 170, 272, 172, "s sa") +
    // the ring stand: cushion on a small box
    R(404, 206, 100, 30, 6, "s m") +
    R(396, 236, 116, 14, 4, "s d") +
    P("M424 206 Q454 190 484 206", "s l") +
    // the ring: band and a solitaire on its setting
    E(454, 178, 30, 24, "s") +
    E(454, 178, 22, 17, "s t") +
    P("M446 156 L450 150 H458 L462 156", "s t") +
    P("M438 134 L446 124 H462 L470 134 L454 152 Z", "s w") +
    L(438, 134, 470, 134) +
    P("M446 124 L450 134 L454 124 L458 134 L462 124", "s t") +
    // a glint on the stone
    P("M482 112 L486 104 L490 112 L486 120 Z", "s sa"),
];

// Timex Group India — what it makes: watches, assembled from piece parts at Baddi. A rectangular fashion watch, a
// round analog watch on its strap, and two meshed gears of the movement it puts together.
const watchTicks = (cx, cy, r1, r2) =>
  range(12)
    .map((i) => {
      const a = (i * Math.PI) / 6;
      return L(f(cx + r1 * Math.cos(a)), f(cy + r1 * Math.sin(a)), f(cx + r2 * Math.cos(a)), f(cy + r2 * Math.sin(a)), i % 3 ? "s t" : "s");
    })
    .join("");

COVERS["timex-someone-elses-sign"] = [
  "blue",
  // the fashion watch: straps, rectangular case and dial, crown, hands
  R(162, 58, 36, 50, 6, "s m") +
    R(162, 184, 36, 54, 6, "s m") +
    R(148, 104, 64, 84, 12, "s w") +
    R(156, 112, 48, 68, 7, "s l") +
    R(212, 139, 7, 14, 2, "s d") +
    L(180, 146, 180, 124) +
    L(180, 146, 192, 138) +
    C(180, 146, 3, "d") +
    // the round watch: straps, keeper, holes, case, dial, ticks, crown, hands
    R(270, 34, 68, 60, 8, "s l") +
    R(270, 206, 68, 62, 8, "s l") +
    R(266, 222, 76, 9, 3, "s w") +
    C(304, 246, 3, "d") +
    C(304, 258, 3, "d") +
    C(304, 150, 68, "s m") +
    C(304, 150, 56, "s w") +
    watchTicks(304, 150, 44, 51) +
    R(371, 141, 12, 18, 3, "s d") +
    L(304, 150, 282, 128) +
    L(304, 150, 326, 114) +
    L(304, 166, 304, 104, "s t sa") +
    C(304, 150, 5, "s d") +
    // the movement: two meshed gears
    gear(458, 108, 40, 14, "s l") +
    gear(484, 166, 26, 10, "s m"),
];

// Saregama — what it makes: recorded music, since 1902. A gramophone: the record on its turntable, the arm and
// soundbox, the horn, and two notes coming out of it.
COVERS["saregama-stock-the-jukebox"] = [
  "amber",
  // cabinet, front panel, feet, winding crank
  R(190, 196, 176, 52, 6, "s m") +
    R(204, 208, 148, 28, 4, "s t l") +
    R(198, 248, 16, 10, 2, "s d") +
    R(342, 248, 16, 10, 2, "s d") +
    P("M190 220 H172 V236", "s") +
    C(172, 240, 5, "s d") +
    // turntable platter and the record on it: grooves, label
    E(276, 192, 76, 14, "s l") +
    E(276, 188, 70, 13, "s d") +
    E(276, 188, 52, 9.5, "s t sm") +
    E(276, 188, 36, 6.5, "s t sm") +
    E(276, 188, 18, 3.5, "s a") +
    // the post and the horn: flared body, its rim, the throat
    R(350, 156, 12, 40, 3, "s d") +
    P("M462 44 Q402 112 352 146 L358 164 Q424 152 512 128 Z", "s l") +
    P("M462 44 A49 16 59.2 1 1 512 128 A49 16 59.2 1 1 462 44 Z", "s m") +
    P("M471.6 60.2 A30 9 59.2 1 1 502.4 111.8 A30 9 59.2 1 1 471.6 60.2 Z", "s d") +
    // the arm from the horn's neck down to the soundbox on the record
    P("M354 158 Q332 164 320 178", "s") +
    C(316, 184, 9, "s w") +
    C(316, 184, 3, "s d") +
    // two notes
    E(392, 84, 7, 5, "s d") +
    L(398, 83, 398, 56) +
    P("M398 56 q10 4 12 14", "s t") +
    E(420, 64, 6, 4.5, "s d") +
    L(425, 63, 425, 38) +
    P("M425 38 q10 4 12 14", "s t"),
];

// Action Construction Equipment — what it makes: the pick-and-carry crane. A side view: counterweight at the
// rear, chassis on four wheels, the cab up front, the telescopic boom raised on its ram, and the hook block
// (the accent) holding a crate.
COVERS["ace-crane-rated-twice-the-load"] = [
  "slate",
  // ground, counterweight, chassis, rating plate
  L(146, 262, 540, 262, "s t") +
    R(160, 172, 46, 30, 4, "s d") +
    R(176, 198, 296, 34, 6, "s m") +
    R(318, 207, 42, 14, 2, "s w") +
    // cab and its window
    R(398, 148, 72, 54, 8, "s l") +
    R(410, 158, 48, 24, 4, "s w") +
    // the ram that lifts the boom
    P("M284 200 L314 146 L324 151 L294 205 Z", "s d") +
    // boom: outer section, then the telescoped inner section
    P("M229.5 199.2 L503.5 65.2 L496.5 50.8 L222.5 184.8 Z", "s m") +
    P("M372.2 125.5 L502.2 62.5 L497.8 53.5 L367.8 116.5 Z", "s l") +
    C(226, 192, 7, "s d") +
    // rope, hook block (accent), hook, and the crate it carries
    L(500, 60, 500, 170, "s t") +
    R(489, 170, 22, 22, 4, "s a") +
    P("M500 192 v8 a7 7 0 1 1 -7 -7", "s") +
    R(480, 203, 40, 30, 3, "s w") +
    L(480, 218, 520, 218, "s t") +
    // wheels: tyre, rim, hub
    C(222, 238, 22, "s d") +
    C(222, 238, 9, "s w") +
    C(296, 238, 22, "s d") +
    C(296, 238, 9, "s w") +
    C(428, 238, 22, "s d") +
    C(428, 238, 9, "s w"),
];

// OBSC Perfection — what it makes: build-to-print steel parts. A machined flange (bore and six bolt holes, one in
// the accent), a shock-absorber rod with its eye end, and a stamped bracket below.
COVERS["obscp-kitchen-same-reservation-book"] = [
  "teal",
  L(146, 262, 540, 262, "s t") +
    // the flange: disc, bore, six bolt holes
    C(440, 138, 70, "s w") +
    C(440, 138, 28, "s m") +
    C(440, 138, 12, "s w") +
    range(6)
      .map((i) => {
        const a = (i * Math.PI) / 3 - Math.PI / 2;
        return C(f(440 + 48 * Math.cos(a)), f(138 + 48 * Math.sin(a)), 7, i === 0 ? "s a" : "s d");
      })
      .join("") +
    // the shock-absorber rod: eye, bush, rod, chamfered tip
    C(180, 110, 20, "s w") +
    C(180, 110, 8, "s d") +
    R(198, 101, 150, 18, 4, "s l") +
    P("M348 101 l10 4 v10 l-10 4", "s") +
    L(250, 101, 250, 119, "s t") +
    // the stamped bracket: an L with two punched holes
    P("M190 240 h140 v-16 h-118 v-50 h-22 z", "s m") +
    C(201, 194, 6, "s w") +
    C(296, 232, 5, "s w"),
];

// Aimtron Electronics — what it makes: boards and the boxes they go into. A populated circuit board (two chips,
// traces, mounting holes) cabled to a box-build enclosure with a panel, vents and one status light (the accent).
COVERS["aimtron-fixer-upper-two-more"] = [
  "green",
  L(146, 262, 540, 262, "s t") +
    // the board
    R(166, 72, 236, 162, 12, "s l") +
    C(186, 92, 6, "s w") +
    C(382, 92, 6, "s w") +
    C(186, 214, 6, "s w") +
    C(382, 214, 6, "s w") +
    P("M236 132 H300 V176 H330", "s t") +
    P("M236 132 V210 H360", "s t") +
    P("M210 100 H360", "s t") +
    G(236, 132, chip(), 0.8) +
    G(330, 176, chip(), 0.6) +
    C(300, 104, 7, "s m") +
    C(320, 104, 7, "s m") +
    // the cable to the enclosure
    P("M402 152 C 414 152 412 162 424 162", "s") +
    // the enclosure: body, panel, vents, status light
    R(424, 84, 112, 150, 10, "s w") +
    R(440, 102, 80, 42, 4, "s m") +
    range(4)
      .map((i) => L(442, 166 + i * 12, 500, 166 + i * 12, "s t"))
      .join("") +
    C(512, 210, 6, "s a"),
];

// Cohance Lifesciences — what it makes: chemistry for other companies' medicines. A stirred reactor (motor, shaft,
// impeller, the charge inside) piped through a valve to the drums the product ships in, one drum in the accent, with
// the ring of a molecule above them.
COVERS["cohance-cooking-from-the-pantry"] = [
  "rose",
  L(146, 262, 540, 262, "s t") +
    // reactor legs, body with its charge, dome
    L(216, 252, 228, 224) +
    L(304, 252, 292, 224) +
    P("M200 112 h120 v86 a60 30 0 0 1 -120 0 z", "s w") +
    P("M200 162 h120 v36 a60 30 0 0 1 -120 0 z", "s m") +
    E(260, 112, 60, 13, "s l") +
    // motor, shaft, impeller
    R(244, 62, 32, 36, 4, "s d") +
    L(260, 98, 260, 200) +
    P("M236 206 l24 -8 l24 8", "s") +
    // outlet pipe, valve, and down to the drums
    P("M320 140 h52 v28", "s") +
    P("M364 168 l16 16 h-16 l16 -16 z", "s l") +
    P("M372 184 v14 h38", "s") +
    // three drums: body, two hoops
    range(3)
      .map((i) => {
        const x = 410 + i * 46;
        const fill = i === 1 ? "s a" : i === 2 ? "s l" : "s w";
        return R(x, 182, 38, 70, 5, fill) + L(x, 206, x + 38, 206, "s t") + L(x, 230, x + 38, 230, "s t");
      })
      .join("") +
    // the molecule: an aromatic ring with two substituents
    G(
      470,
      104,
      P("M0 -30 L26 -15 V15 L0 30 L-26 15 V-15 Z", "s w") +
        C(0, 0, 13, "s t sm") +
        L(26, -15, 48, -28) +
        C(52, -30, 7, "s m") +
        L(-26, 15, -46, 27) +
        C(-50, 29, 7, "s d"),
    ),
];

// --- frame --------------------------------------------------------------------
function frame(tone, body, label) {
  const t = TONES[tone];
  const grid =
    range(15).map((i) => `<line x1="${(i + 1) * 40}" y1="0" x2="${(i + 1) * 40}" y2="360"/>`).join("") +
    range(8).map((i) => `<line x1="0" y1="${(i + 1) * 40}" x2="640" y2="${(i + 1) * 40}"/>`).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360" role="img" aria-label="${label}">
<style>.s{fill:none;stroke:${t.d};stroke-width:3.5;stroke-linecap:round;stroke-linejoin:round}.t{stroke-width:2}.sa{stroke:${t.a}}.sm{stroke:${t.m}}.dash{stroke-dasharray:14 12}.w{fill:#fff}.l{fill:${t.l}}.m{fill:${t.m}}.d{fill:${t.d}}.a{fill:${t.a}}</style>
<rect width="640" height="360" fill="${t.bg}"/>
<g stroke="${t.d}" stroke-opacity=".07" stroke-width="1">${grid}</g>
<g transform="translate(320 150) scale(1.12) translate(-320 -150)">${body}</g>
</svg>
`;
}

fs.mkdirSync(OUT_DIR, { recursive: true });
for (const [slug, [tone, body]] of Object.entries(COVERS)) {
  fs.writeFileSync(path.join(OUT_DIR, `${slug}.svg`), frame(tone, body, `Cover illustration for ${slug}`));
}
console.log(`wrote ${Object.keys(COVERS).length} covers to ${path.relative(process.cwd(), OUT_DIR)}`);

if (process.argv.includes("--sheet")) {
  const cells = Object.keys(COVERS)
    .map((slug) => `<figure><img src="file://${path.join(OUT_DIR, `${slug}.svg`)}"><figcaption>${slug}</figcaption></figure>`)
    .join("");
  const sheet = `<!doctype html><meta charset="utf-8"><style>body{margin:16px;display:grid;grid-template-columns:repeat(4,1fr);gap:12px;font:11px monospace}figure{margin:0}img{width:100%;display:block;border:1px solid #ccc}</style>${cells}`;
  fs.writeFileSync("/tmp/journal-covers-sheet.html", sheet);
  console.log("contact sheet: /tmp/journal-covers-sheet.html");
}
