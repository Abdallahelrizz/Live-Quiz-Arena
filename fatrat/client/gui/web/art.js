/* Fat-Rat artwork: the eight cheese symbols and Mr Fat Rat, drawn as inline SVG.

   Copied exactly from the design: docs/gui-design/Cheese.dc.html (shapes,
   colours, numbers) and docs/gui-design/Rat.dc.html (the rat's geometry).
   Inline SVG means no image files and nothing to download.

   The shape is the main cue (square, circle, wide wheel, triangle, diamond,
   drop, hexagon, star); the colour and the number 1-8 back it up, so the
   symbols can be told apart in greyscale and by colour-blind players. */

const CHEESES = [
  { n: 1, name: 'Cheddar', color: '#FF9F1C', shape: 'square' },
  { n: 2, name: 'Brie', color: '#FFF1D0', shape: 'circle' },
  { n: 3, name: 'Gouda', color: '#FF6B6B', shape: 'wide wheel' },
  { n: 4, name: 'Swiss', color: '#FFE14D', shape: 'triangle with holes' },
  { n: 5, name: 'Feta', color: '#9BE7C4', shape: 'diamond' },
  { n: 6, name: 'Mozzarella', color: '#E4D7FF', shape: 'drop' },
  { n: 7, name: 'Parmesan', color: '#D9B26F', shape: 'hexagon' },
  { n: 8, name: 'Blue', color: '#74B9FF', shape: 'star' },
];

function cheeseNumber(n, y, size) {
  return `<text x="50" y="${y}" text-anchor="middle" dominant-baseline="central" font-size="${size}" font-weight="900" fill="#24160A">${n}</text>`;
}

const CHEESE_SHAPES = {
  1: '<rect x="13" y="13" width="74" height="74" rx="9" fill="#FF9F1C" stroke="#24160A" stroke-width="6" stroke-linejoin="round"/>' +
     '<path d="M13 34h74" stroke="#24160A" stroke-width="3" opacity="0.35"/>' + cheeseNumber(1, 62, 40),
  2: '<circle cx="50" cy="50" r="40" fill="#FFF1D0" stroke="#24160A" stroke-width="6"/>' +
     '<circle cx="50" cy="50" r="29" fill="none" stroke="#C9AE72" stroke-width="3" stroke-dasharray="5 5"/>' + cheeseNumber(2, 52, 40),
  3: '<rect x="6" y="24" width="88" height="52" rx="26" fill="#FF6B6B" stroke="#24160A" stroke-width="6"/>' +
     '<path d="M22 30v40M78 30v40" stroke="#24160A" stroke-width="3" opacity="0.3"/>' + cheeseNumber(3, 52, 38),
  4: '<path d="M50 8 L94 88 L6 88 Z" fill="#FFE14D" stroke="#24160A" stroke-width="6" stroke-linejoin="round"/>' +
     '<circle cx="28" cy="78" r="4.5" fill="#24160A" opacity="0.4"/>' +
     '<circle cx="74" cy="76" r="5.5" fill="#24160A" opacity="0.4"/>' +
     '<circle cx="50" cy="32" r="4" fill="#24160A" opacity="0.4"/>' + cheeseNumber(4, 64, 34),
  5: '<path d="M50 5 L95 50 L50 95 L5 50 Z" fill="#9BE7C4" stroke="#24160A" stroke-width="6" stroke-linejoin="round"/>' + cheeseNumber(5, 52, 38),
  6: '<path d="M50 6 C56 18 86 44 86 62 A36 34 0 0 1 14 62 C14 44 44 18 50 6 Z" fill="#E4D7FF" stroke="#24160A" stroke-width="6" stroke-linejoin="round"/>' +
     cheeseNumber(6, 64, 36),
  7: '<path d="M50 6 L89 28 L89 72 L50 94 L11 72 L11 28 Z" fill="#D9B26F" stroke="#24160A" stroke-width="6" stroke-linejoin="round"/>' +
     '<path d="M28 30l4 3M70 66l4-3M66 28l3 4" stroke="#24160A" stroke-width="3" stroke-linecap="round" opacity="0.35"/>' + cheeseNumber(7, 52, 38),
  8: '<path d="M50 7 L62.5 37 L94.5 39.5 L70 60.5 L77.5 92 L50 75 L22.5 92 L30 60.5 L5.5 39.5 L37.5 37 Z" fill="#74B9FF" stroke="#24160A" stroke-width="6" stroke-linejoin="round"/>' +
     cheeseNumber(8, 58, 30),
};

/* One cheese symbol. n is 1-8 (the choice position + 1), size in pixels. */
function cheeseSvg(n, size) {
  const c = CHEESES[n - 1];
  return `<svg viewBox="0 0 100 100" width="${size}" height="${size}" role="img" aria-label="${n}, ${c.name}, ${c.shape}">${CHEESE_SHAPES[n]}</svg>`;
}

/* Mr Fat Rat. fat is 0 (thin) to 1 (very fat); size is the width in pixels.
   Only the body and head positions change with fat; the drawing is the design's. */
function ratSvg(fat, size, crown) {
  const f = Math.min(1, Math.max(0, Number(fat) || 0));
  const r = (v) => Math.round(v * 10) / 10;
  const rx = 26 + 18 * f, ry = 18 + 14 * f, cx = 56, cy = 84 - ry;
  const hx = cx + rx * 0.78, hy = cy - ry * 0.45, hr = 15 + 2 * f;
  const tx = cx - rx + 4, ty = cy + ry * 0.3;
  const tail = `M${r(tx)} ${r(ty)} C${r(tx - 14)} ${r(ty)} ${r(tx - 16)} ${r(ty - 22)} ${r(tx - 6)} ${r(ty - 26)}`;
  const whisk = `M${r(hx + 16)} ${r(hy + 5)} L${r(hx + 24)} ${r(hy + 1)} M${r(hx + 16)} ${r(hy + 6)} L${r(hx + 24)} ${r(hy + 9)}`;
  const crownPath = `M${r(hx - 11)} ${r(hy - hr + 1)} L${r(hx - 12)} ${r(hy - hr - 11)} L${r(hx - 5)} ${r(hy - hr - 5)} ` +
    `L${r(hx)} ${r(hy - hr - 14)} L${r(hx + 5)} ${r(hy - hr - 5)} L${r(hx + 12)} ${r(hy - hr - 11)} L${r(hx + 11)} ${r(hy - hr + 1)} Z`;
  return `<svg viewBox="0 0 120 92" width="${size}" height="${Math.round(size * 92 / 120)}" role="img" aria-label="Mr Fat Rat">
    <path d="${tail}" fill="none" stroke="#24160A" stroke-width="7" stroke-linecap="round"/>
    <path d="${tail}" fill="none" stroke="#F4A6B8" stroke-width="3.5" stroke-linecap="round"/>
    <ellipse cx="${r(cx - rx * 0.45)}" cy="86" rx="7" ry="4" fill="#F4A6B8" stroke="#24160A" stroke-width="3"/>
    <ellipse cx="${r(cx + rx * 0.35)}" cy="86" rx="7" ry="4" fill="#F4A6B8" stroke="#24160A" stroke-width="3"/>
    <ellipse cx="${cx}" cy="${r(cy)}" rx="${r(rx)}" ry="${r(ry)}" fill="#A79AA8" stroke="#24160A" stroke-width="3.5"/>
    <ellipse cx="${r(cx + rx * 0.15)}" cy="${r(cy + ry * 0.25)}" rx="${r(rx * 0.6)}" ry="${r(ry * 0.55)}" fill="#D9CFD9"/>
    <circle cx="${r(hx - 7)}" cy="${r(hy - 13)}" r="8.5" fill="#F4A6B8" stroke="#24160A" stroke-width="3"/>
    <circle cx="${r(hx)}" cy="${r(hy)}" r="${r(hr)}" fill="#A79AA8" stroke="#24160A" stroke-width="3.5"/>
    <ellipse cx="${r(hx + 13)}" cy="${r(hy + 4)}" rx="8" ry="6.5" fill="#BFB3C0" stroke="#24160A" stroke-width="3"/>
    <circle cx="${r(hx + 20)}" cy="${r(hy + 2)}" r="3.6" fill="#E35D7A" stroke="#24160A" stroke-width="1.5"/>
    <circle cx="${r(hx + 4)}" cy="${r(hy - 3)}" r="3.3" fill="#24160A"/>
    <circle cx="${r(hx + 5.2)}" cy="${r(hy - 4.3)}" r="1.1" fill="#FFFFFF"/>
    <circle cx="${r(hx + 4)}" cy="${r(hy + 7)}" r="3" fill="#F4A6B8" opacity="0.8"/>
    <path d="${whisk}" stroke="#24160A" stroke-width="1.6" stroke-linecap="round"/>
    ${crown ? `<path d="${crownPath}" fill="#FFD23F" stroke="#24160A" stroke-width="2.5" stroke-linejoin="round"/>` : ''}
  </svg>`;
}

/* How fat a rat is, from its total score compared with the leader's (the design's formula).
   Decoration only: it never changes a score. */
function fatFor(score, topScore) {
  if (!topScore || topScore <= 0) return 0.1;
  return Math.round((0.1 + 0.9 * score / topScore) * 100) / 100;
}
