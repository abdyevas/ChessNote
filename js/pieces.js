/* Плоские SVG-фигуры: заливка + тёмный контур. viewBox 0 0 100 100. */
(function (root) {
  'use strict';

  const COLORS = {
    w: { fill: '#f9f9f9', stroke: '#3b3a38', detail: '#3b3a38' },
    b: { fill: '#565352', stroke: '#272625', detail: '#e9e9e9' },
  };

  // Части фигуры рисуются по порядку, от задних к передним.
  const SHAPES = {
    p: `
      <rect x="23" y="76" width="54" height="12" rx="5"/>
      <path d="M37 77 Q38 60 43 52 L57 52 Q62 60 63 77 Z"/>
      <rect x="33" y="45" width="34" height="10" rx="5"/>
      <circle cx="50" cy="31" r="13"/>`,
    r: `
      <rect x="18" y="78" width="64" height="12" rx="5"/>
      <rect x="24" y="69" width="52" height="11" rx="4"/>
      <path d="M31 70 L34 41 L66 41 L69 70 Z"/>
      <path d="M24 20 L34 20 L34 28 L44 28 L44 20 L56 20 L56 28 L66 28 L66 20 L76 20 L76 36 Q76 42 70 42 L30 42 Q24 42 24 36 Z"/>`,
    n: `
      <rect x="20" y="78" width="62" height="12" rx="5"/>
      <path d="M72 79 L32 79 Q30 66 42 57 Q50 51 49 45 Q40 51 31 55 Q22 59 18 52 Q15 46 21 40 L42 21 Q44 13 51 10 L54 17 Q75 22 79 47 Q81 66 72 79 Z"/>
      <circle class="detail" cx="45" cy="30" r="3.5"/>
      <path class="line" d="M24 48 Q26 47 27 45" fill="none"/>`,
    b: `
      <rect x="20" y="80" width="60" height="10" rx="5"/>
      <path d="M30 81 Q35 72 41 70 L59 70 Q65 72 70 81 Z"/>
      <rect x="33" y="61" width="34" height="10" rx="5"/>
      <circle cx="50" cy="13" r="6"/>
      <path d="M50 18 C34 30 29 44 33 54 Q35 62 42 62 L58 62 Q65 62 67 54 C71 44 66 30 50 18 Z"/>
      <path class="line" d="M60 31 L49 44" fill="none"/>`,
    q: `
      <rect x="17" y="80" width="66" height="10" rx="5"/>
      <path d="M25 80 L14 38 L31 57 L33 30 L45 53 L50 25 L55 53 L67 30 L69 57 L86 38 L75 80 Z"/>
      <rect x="23" y="69" width="54" height="11" rx="4"/>
      <circle cx="14" cy="34" r="6"/>
      <circle cx="33" cy="26" r="6"/>
      <circle cx="50" cy="21" r="6"/>
      <circle cx="67" cy="26" r="6"/>
      <circle cx="86" cy="34" r="6"/>`,
    k: `
      <rect x="17" y="80" width="66" height="10" rx="5"/>
      <path d="M46.5 8 L53.5 8 L53.5 14 L59.5 14 L59.5 21 L53.5 21 L53.5 30 L46.5 30 L46.5 21 L40.5 21 L40.5 14 L46.5 14 Z"/>
      <rect x="18" y="80" width="64" height="11" rx="4"/>
      <path d="M25 66 C11 56 13 35 30 35 C40 35 46 41 50 50 C54 41 60 35 70 35 C87 35 89 56 75 66 Z"/>
      <path d="M50 51 C42 42 41 32 50 27 C59 32 58 42 50 51 Z"/>
      <rect x="24" y="63" width="52" height="18" rx="3"/>
      <path class="line" d="M25 72 L75 72" fill="none"/>`,
  };

  function pieceSVG(p) {
    const c = COLORS[p[0]];
    const shapes = SHAPES[p[1]]
      .replace(/class="detail"/g, `fill="${c.detail}" stroke="none"`)
      .replace(/class="line"/g, `stroke="${c.detail}"`);
    return `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" class="piece-svg">`
      + `<g fill="${c.fill}" stroke="${c.stroke}" stroke-width="4" stroke-linejoin="round" stroke-linecap="round">${shapes}</g></svg>`;
  }

  root.pieceSVG = pieceSVG;
})(window);
