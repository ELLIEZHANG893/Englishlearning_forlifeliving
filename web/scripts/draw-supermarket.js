// 画「逛超市」探索场景的插画（SVG）。每个可点物品画在 content/explore/supermarket.json 里它的 rect 位置，
// 所以改了位置重新跑一遍即可，插画和可点区域始终对得上。
//   node scripts/draw-supermarket.js
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const place = JSON.parse(fs.readFileSync(path.join(ROOT, 'content/explore/supermarket.json'), 'utf8'));
const OUT = path.join(ROOT, 'public/explore/supermarket');
const FONT = 'Helvetica, Arial, sans-serif';

// 固定种子的随机数，保证每次生成的图一样
let seed = 7;
const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
const rr = (a, b) => a + rand() * (b - a);
const f = (n) => Math.round(n * 10) / 10;

const rect = (x, y, w, h, fill, extra = '') => `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" fill="${fill}" ${extra}/>`;
const ell = (cx, cy, rx, ry, fill, extra = '') => `<ellipse cx="${f(cx)}" cy="${f(cy)}" rx="${f(rx)}" ry="${f(ry)}" fill="${fill}" ${extra}/>`;
const poly = (pts, fill, extra = '') => `<polygon points="${pts.map((p) => p.map(f).join(',')).join(' ')}" fill="${fill}" ${extra}/>`;
const line = (x1, y1, x2, y2, stroke, w = 2, extra = '') => `<line x1="${f(x1)}" y1="${f(y1)}" x2="${f(x2)}" y2="${f(y2)}" stroke="${stroke}" stroke-width="${w}" stroke-linecap="round" ${extra}/>`;
const text = (x, y, s, size, fill, opts = {}) => `<text x="${f(x)}" y="${f(y)}" font-family="${FONT}" font-size="${size}" fill="${fill}" text-anchor="${opts.anchor || 'middle'}" font-weight="${opts.weight || 'bold'}"${opts.spacing ? ` letter-spacing="${opts.spacing}"` : ''}>${s.replace(/&/g, '&amp;')}</text>`;
const g = (inner, transform) => `<g transform="${transform}">${inner}</g>`;

// ---------------- 通用部件 ----------------

function sign([x, y, w, h], label) {
  return [
    line(x + w * 0.2, y - 120, x + w * 0.2, y, '#6B6B6B', 2),
    line(x + w * 0.8, y - 120, x + w * 0.8, y, '#6B6B6B', 2),
    rect(x, y, w, h, '#2F5D50', 'rx="8"'),
    rect(x + 4, y + 4, w - 8, h - 8, 'none', 'rx="6" stroke="#CFE3D9" stroke-width="2"'),
    text(x + w / 2, y + h * 0.66, label, Math.min(h * 0.5, 34), '#FFFFFF', { spacing: 2 })
  ].join('');
}

// ---------------- 肉 ----------------

function tray(x, y, w, h) {
  return rect(x, y, w, h, '#C9D1D6', 'rx="10"') + rect(x + 7, y + 7, w - 14, h - 14, '#EEF2F4', 'rx="8"');
}
function inner([x, y, w, h]) { return { x: x + 14, y: y + 14, w: w - 28, h: h - 28 }; }

function marbling(cx, cy, rx, ry, n, color = '#F6E3D2') {
  let s = '';
  for (let i = 0; i < n; i++) {
    const a = rr(0, Math.PI * 2);
    const d = rr(0.1, 0.7);
    const x1 = cx + Math.cos(a) * rx * d;
    const y1 = cy + Math.sin(a) * ry * d;
    const len = rr(6, 16);
    const b = rr(0, Math.PI * 2);
    s += `<path d="M${f(x1)},${f(y1)} q${f(Math.cos(b) * len)},${f(Math.sin(b) * len * 0.4 - 4)} ${f(Math.cos(b) * len * 1.6)},${f(Math.sin(b) * len)}" stroke="${color}" stroke-width="${f(rr(1.2, 2.6))}" fill="none" stroke-linecap="round" opacity="0.85"/>`;
  }
  return s;
}

function garnish(x, y) {
  return ell(x, y, 9, 5, '#5E9E4A', `transform="rotate(-30 ${x} ${y})"`) + ell(x + 9, y + 3, 8, 4.5, '#6FB257', `transform="rotate(20 ${x + 9} ${y + 3})"`);
}

const MEAT = {
  ribeye(r) {
    const i = inner(r);
    let s = tray(...r);
    [0.28, 0.72].forEach((t) => {
      const cx = i.x + i.w * t;
      const cy = i.y + i.h * 0.52;
      const rx = i.w * 0.24;
      const ry = i.h * 0.4;
      s += ell(cx, cy, rx + 5, ry + 5, '#F2DEC8');
      s += ell(cx, cy, rx, ry, '#A93331');
      s += ell(cx - rx * 0.15, cy + ry * 0.1, rx * 0.5, ry * 0.45, '#8F2626');
      s += `<path d="M${f(cx - rx * 0.6)},${f(cy - ry * 0.3)} q${f(rx * 0.5)},${f(-ry * 0.5)} ${f(rx * 1.1)},${f(-ry * 0.1)}" stroke="#F4E2CF" stroke-width="4" fill="none"/>`;
      s += marbling(cx, cy, rx, ry, 9);
    });
    return s;
  },
  sirloin(r) {
    const i = inner(r);
    let s = tray(...r);
    [0.3, 0.72].forEach((t, k) => {
      const cx = i.x + i.w * t;
      const cy = i.y + i.h * (0.5 + k * 0.05);
      const rx = i.w * 0.25;
      const ry = i.h * 0.3;
      s += g(ell(0, 0, rx, ry, '#B13836') + `<path d="M${f(-rx * 0.95)},${f(-ry * 0.25)} A${f(rx)},${f(ry)} 0 0 1 ${f(rx * 0.95)},${f(-ry * 0.25)}" stroke="#F3E1CB" stroke-width="7" fill="none"/>` + marbling(0, 0, rx, ry, 4), `translate(${f(cx)} ${f(cy)}) rotate(-12)`);
    });
    return s;
  },
  tenderloin(r) {
    const i = inner(r);
    let s = tray(...r);
    [0.2, 0.5, 0.8].forEach((t) => {
      const cx = i.x + i.w * t;
      const cy = i.y + i.h * 0.5;
      const rx = i.w * 0.15;
      const ry = i.h * 0.28;
      s += ell(cx, cy + 9, rx, ry, '#7E2121');
      s += rect(cx - rx, cy, rx * 2, 9, '#7E2121');
      s += ell(cx, cy, rx, ry, '#B83E3B');
      s += ell(cx - rx * 0.3, cy - ry * 0.3, rx * 0.35, ry * 0.25, '#C95250', 'opacity="0.7"');
    });
    return s;
  },
  tbone(r) {
    const i = inner(r);
    const cx = i.x + i.w * 0.5;
    const cy = i.y + i.h * 0.52;
    const rx = i.w * 0.42;
    const ry = i.h * 0.42;
    return tray(...r) + ell(cx, cy, rx + 5, ry + 5, '#F2DEC8') + ell(cx, cy, rx, ry, '#AD3533') +
      ell(cx + rx * 0.45, cy + ry * 0.1, rx * 0.4, ry * 0.6, '#B94340') + marbling(cx, cy, rx, ry, 6) +
      line(cx + rx * 0.05, cy - ry * 0.95, cx + rx * 0.05, cy + ry * 0.75, '#F1EADF', 9) +
      line(cx - rx * 0.55, cy - ry * 0.75, cx + rx * 0.6, cy - ry * 0.75, '#F1EADF', 9);
  },
  flank(r) {
    const i = inner(r);
    const cx = i.x + i.w / 2;
    const cy = i.y + i.h / 2;
    let s = rect(-i.w * 0.46, -i.h * 0.22, i.w * 0.92, i.h * 0.44, '#A6302E', 'rx="18"');
    for (let k = -5; k <= 5; k++) s += line(k * 10 - 12, -i.h * 0.18, k * 10 + 12, i.h * 0.18, '#7F2222', 2, 'opacity="0.55"');
    return tray(...r) + g(s, `translate(${f(cx)} ${f(cy)}) rotate(-8)`);
  },
  shortRibs(r) {
    const i = inner(r);
    let s = tray(...r);
    [0.18, 0.5, 0.82].forEach((t) => {
      const w = i.w * 0.26;
      const x = i.x + i.w * t - w / 2;
      const y = i.y + i.h * 0.12;
      const h = i.h * 0.76;
      s += rect(x, y, w, 13, '#EFE5D4', 'rx="4"');
      s += rect(x, y + 11, w, h - 11, '#9B2D2B', 'rx="6"');
      s += line(x + 4, y + h * 0.45, x + w - 4, y + h * 0.4, '#F1DCC7', 3);
      s += marbling(x + w / 2, y + h * 0.65, w * 0.4, h * 0.2, 2);
    });
    return s;
  },
  brisket(r) {
    const i = inner(r);
    const x = i.x + 4;
    const y = i.y + i.h * 0.12;
    const w = i.w - 8;
    const h = i.h * 0.76;
    let s = tray(...r) + rect(x, y, w, h, '#A2302D', 'rx="14"') + rect(x, y, w, h * 0.28, '#F1DFC7', 'rx="14"') + rect(x, y + h * 0.2, w, h * 0.1, '#F1DFC7');
    for (let k = 0; k < 9; k++) s += line(x + 14 + k * (w - 28) / 8, y + h * 0.38, x + 4 + k * (w - 28) / 8, y + h - 8, '#7E2323', 2, 'opacity="0.5"');
    return s;
  },
  groundBeef(r) {
    const i = inner(r);
    let s = tray(...r);
    [0.27, 0.73].forEach((t) => {
      const w = i.w * 0.44;
      const h = i.h * 0.8;
      const x = i.x + i.w * t - w / 2;
      const y = i.y + i.h * 0.1;
      s += rect(x, y, w, h, '#FBFBFB', 'rx="8" stroke="#D9DEE2" stroke-width="2"');
      s += rect(x + 7, y + 7, w - 14, h - 14, '#C2504F', 'rx="10"');
      for (let k = 0; k < 40; k++) s += `<circle cx="${f(rr(x + 10, x + w - 10))}" cy="${f(rr(y + 10, y + h - 10))}" r="${f(rr(1.5, 3))}" fill="${rand() < 0.5 ? '#E28383' : '#9C3536'}"/>`;
      s += poly([[x + 8, y + 8], [x + w * 0.45, y + 8], [x + 8, y + h * 0.5]], '#FFFFFF', 'opacity="0.35"');
      s += rect(x + w - 40, y + h - 26, 34, 18, '#FFF1A6', 'rx="3"') + text(x + w - 23, y + h - 13, '80/20', 10, '#5A4A10');
    });
    return s;
  },
  stewMeat(r) {
    const i = inner(r);
    let s = tray(...r);
    for (let k = 0; k < 16; k++) {
      const x = rr(i.x + 8, i.x + i.w - 34);
      const y = rr(i.y + 8, i.y + i.h - 30);
      s += rect(x, y, rr(22, 30), rr(19, 25), rand() < 0.5 ? '#A33331' : '#B94542', `rx="6" transform="rotate(${f(rr(-25, 25))} ${f(x + 12)} ${f(y + 10)})"`);
      if (rand() < 0.5) s += line(x + 3, y + 4, x + 18, y + 4, '#F0DAC2', 3);
    }
    return s;
  },
  chickenBreast(r) {
    const i = inner(r);
    let s = tray(...r);
    [0.2, 0.5, 0.8].forEach((t, k) => {
      const cx = i.x + i.w * t;
      const cy = i.y + i.h * 0.5;
      const w = i.w * 0.15;
      const h = i.h * 0.42;
      const shape = `M0,${f(-h)} C${f(w * 1.5)},${f(-h * 0.6)} ${f(w * 1.3)},${f(h)} 0,${f(h)} C${f(-w * 1.3)},${f(h)} ${f(-w * 1.5)},${f(-h * 0.6)} 0,${f(-h)}Z`;
      s += g(`<path d="${shape}" fill="#F2B9A9"/><path d="M${f(-w * 0.4)},${f(-h * 0.5)} q${f(w * 0.3)},${f(h * 0.6)} 0,${f(h * 1.1)}" stroke="#F9D6CB" stroke-width="5" fill="none" stroke-linecap="round"/>`, `translate(${f(cx)} ${f(cy)}) rotate(${k % 2 ? 12 : -10})`);
    });
    return s;
  },
  wings(r) {
    const i = inner(r);
    let s = tray(...r);
    [[0.25, 0.32], [0.7, 0.3], [0.28, 0.72], [0.72, 0.7]].forEach(([tx, ty], k) => {
      const cx = i.x + i.w * tx;
      const cy = i.y + i.h * ty;
      // 翅中（扁）+ 翅根（一头粗）连成 V 形
      const wing = `<path d="M-4,4 C-14,-10 -34,-8 -36,4 C-38,16 -16,18 -4,10Z" fill="#EEC79E" stroke="#D29E6C" stroke-width="2"/>` +
        `<path d="M-2,8 C6,-6 22,-20 32,-16 C42,-10 30,6 18,10 C10,14 2,14 -2,8Z" fill="#E9BF95" stroke="#D29E6C" stroke-width="2"/>` +
        `<circle cx="-2" cy="8" r="6" fill="#F3D3AF" stroke="#D29E6C" stroke-width="2"/>`;
      s += g(wing, `translate(${f(cx)} ${f(cy)}) rotate(${k * 30 - 25})`);
    });
    return s;
  },
  porkChops(r) {
    const i = inner(r);
    let s = tray(...r);
    [0.3, 0.72].forEach((t) => {
      const cx = i.x + i.w * t;
      const cy = i.y + i.h * 0.52;
      const rx = i.w * 0.22;
      const ry = i.h * 0.36;
      s += ell(cx, cy, rx, ry, '#E5A09D', 'stroke="#F6E6D5" stroke-width="7"');
      s += `<path d="M${f(cx - rx * 0.9)},${f(cy - ry * 0.2)} q${f(-12)},${f(ry * 0.6)} ${f(6)},${f(ry * 0.9)}" stroke="#F3ECE2" stroke-width="8" fill="none" stroke-linecap="round"/>`;
      s += ell(cx + rx * 0.15, cy, rx * 0.45, ry * 0.4, '#D98986', 'opacity="0.7"');
    });
    return s;
  },
  porkBelly(r) {
    const i = inner(r);
    let s = tray(...r);
    [0.26, 0.74].forEach((t) => {
      const w = i.w * 0.42;
      const x = i.x + i.w * t - w / 2;
      const y = i.y + i.h * 0.18;
      const h = i.h * 0.64;
      const bands = ['#F4E4D4', '#C9615D', '#F2DFCC', '#B9504D', '#F4E4D4', '#C45B57'];
      bands.forEach((c, k) => { s += rect(x, y + (h / bands.length) * k, w, h / bands.length + 0.5, c); });
      s += rect(x, y, w, h, 'none', 'rx="4" stroke="#C99C82" stroke-width="2"');
    });
    return s;
  },
  spareRibs(r) {
    const i = inner(r);
    const x = i.x + 2;
    const y = i.y + i.h * 0.18;
    const w = i.w - 4;
    const h = i.h * 0.64;
    let s = tray(...r) + rect(x, y, w, h, '#C76B5E', 'rx="16"') + rect(x + 6, y + h * 0.55, w - 12, h * 0.35, '#B45A4E', 'rx="10"');
    for (let k = 1; k < 7; k++) s += line(x + (w / 7) * k, y + 6, x + (w / 7) * k - 4, y + h - 6, '#EFE3D2', 6);
    return s;
  }
};

function priceTag([x, y, w, h], price) {
  return rect(x + w / 2 - 46, y + h + 6, 92, 26, '#FFFFFF', 'rx="4" stroke="#D0D6DA"') + text(x + w / 2, y + h + 24, price, 15, '#C0392B');
}

function ticketDispenser([x, y, w, h]) {
  return rect(x + w / 2 - 6, y + 90, 12, h - 90, '#8C8C8C') + rect(x + w / 2 - 30, y + h - 8, 60, 8, '#6E6E6E', 'rx="3"') +
    rect(x, y, w, 100, '#D23B2F', 'rx="12"') + text(x + w / 2, y + 30, 'TAKE A', 15, '#FFFFFF') + text(x + w / 2, y + 50, 'NUMBER', 15, '#FFFFFF') +
    rect(x + 30, y + 62, w - 60, 10, '#3A3A3A', 'rx="3"') + rect(x + 40, y + 68, w - 80, 34, '#FFFFFF', 'stroke="#DDD"') + text(x + w / 2, y + 92, '28', 16, '#333');
}

function nowServing([x, y, w, h]) {
  return rect(x, y, w, h, '#1F1F1F', 'rx="8"') + text(x + w / 2, y + 26, 'NOW SERVING', 16, '#F5F5F5', { spacing: 1 }) + text(x + w / 2, y + h - 12, '27', 44, '#FF4A3D');
}

function scale([x, y, w, h]) {
  return rect(x + 10, y + h * 0.55, w - 20, h * 0.42, '#B8C0C6', 'rx="8"') + rect(x, y + h * 0.42, w, 22, '#DCE2E6', 'rx="6"') +
    rect(x + 30, y, w - 60, h * 0.4, '#2B2B2B', 'rx="6"') + rect(x + 40, y + 10, w - 80, h * 0.4 - 20, '#9AD08B', 'rx="3"') + text(x + w / 2, y + h * 0.31, '1.25 lb', 20, '#1E3A14');
}

function meatBackground() {
  let s = rect(0, 0, 1600, 1000, '#F3E8D9');
  for (let y = 0; y < 560; y += 40) s += line(0, y, 1600, y, '#E8D9C4', 1);
  for (let x = 0; x < 1600; x += 80) s += line(x, 0, x, 560, '#E8D9C4', 1);
  s += rect(520, 40, 560, 90, '#B5432C', 'rx="10"') + text(800, 102, 'MEAT & SEAFOOD', 46, '#FFFFFF', { spacing: 3 });
  // 后面的操作台
  s += rect(0, 470, 1600, 110, '#C4CCD1') + rect(0, 460, 1600, 16, '#E2E7EA');
  s += rect(560, 380, 200, 90, '#F1E7D6', 'rx="4"') + text(660, 432, 'BUTCHER PAPER', 13, '#9A8A70', { weight: 'normal' });
  s += ell(560, 425, 18, 45, '#E3D6BF');
  // 柜台本体
  s += rect(40, 585, 1520, 415, '#5E6B73', 'rx="14"') + rect(60, 600, 1480, 380, '#DDE4E8', 'rx="8"');
  s += rect(60, 780, 1480, 30, '#C6CED3');
  return s;
}
function meatForeground() {
  let s = rect(60, 600, 1480, 380, '#BFE3F2', 'opacity="0.12" rx="8"');
  for (let k = 0; k < 6; k++) s += poly([[180 + k * 260, 600], [260 + k * 260, 600], [140 + k * 260, 980], [60 + k * 260, 980]], '#FFFFFF', 'opacity="0.07"');
  return s + rect(40, 575, 1520, 18, '#8C989F', 'rx="6"');
}

// ---------------- 入口 ----------------

function shelvesSide(mirror) {
  const X = (x) => (mirror ? 1600 - x : x);
  // 左侧货架：从画面边缘 (0, y) 收拢到后墙 (600, 300 + 0.26y)
  const P = (t, y) => [X(600 * t), y + t * (300 + 0.26 * y - y)];
  let s = poly([P(0, 140), P(1, 140), P(1, 1000), P(0, 1000)].map((p) => p), mirror ? '#DCC9AE' : '#E2D0B6');
  const boards = [140, 330, 520, 710, 900];
  const colors = ['#E07A5F', '#F2CC8F', '#81B29A', '#3D405B', '#E9C46A', '#F4A261', '#2A9D8F', '#B5838D', '#E76F51', '#90BE6D'];
  for (let b = 0; b < boards.length - 1; b++) {
    const y0 = boards[b] + 14;
    const y1 = boards[b + 1];
    let t = 0;
    let k = b * 3;
    while (t < 0.96) {
      const step = 0.07 + 0.05 * (1 - t);
      const t2 = Math.min(0.98, t + step * 0.8);
      const hFrac = rr(0.55, 0.95);
      const yt0 = y1 - (y1 - y0) * hFrac;
      s += poly([P(t, yt0), P(t2, yt0), P(t2, y1), P(t, y1)], colors[k++ % colors.length]);
      t += step;
    }
    s += poly([P(0, boards[b + 1]), P(1, boards[b + 1]), P(1, boards[b + 1] + 14), P(0, boards[b + 1] + 14)], '#B9A586');
  }
  return s;
}

function entranceBackground() {
  let s = rect(0, 0, 1600, 1000, '#EDE6DA');
  s += poly([[0, 0], [1600, 0], [1000, 300], [600, 300]], '#F4EFE7');
  for (let k = 0; k < 5; k++) {
    const t = k / 5;
    const y = 30 + 250 * t;
    const half = 520 - 320 * t;
    s += rect(800 - half * 0.4, y, half * 0.8, 10 - 6 * t, '#FFFFFF', 'opacity="0.9"');
  }
  s += poly([[0, 1000], [1600, 1000], [1000, 560], [600, 560]], '#D8CAB2');
  for (let k = 1; k < 8; k++) {
    const y = 560 + 440 * Math.pow(k / 8, 1.8);
    const t = (y - 560) / 440;
    s += line(600 - 600 * t, y, 1000 + 600 * t, y, '#CBBBA0', 2);
  }
  for (let k = -4; k <= 4; k++) s += line(800 + k * 60, 560, 800 + k * 420, 1000, '#CBBBA0', 2);
  s += rect(600, 300, 400, 260, '#E9DCC8');
  s += rect(620, 420, 360, 140, '#5E6B73', 'rx="6"') + rect(632, 432, 336, 116, '#DDE4E8') + rect(650, 445, 300, 30, '#B9504D', 'opacity="0.6"') + rect(650, 495, 300, 30, '#E3A3A0', 'opacity="0.6"');
  s += shelvesSide(false) + shelvesSide(true);
  return s;
}

function aisleMarker([x, y, w, h]) {
  return line(x + w / 2, y - 200, x + w / 2, y, '#6B6B6B', 3) + rect(x, y, w, h, '#2C5F9E', 'rx="8"') +
    text(x + w / 2, y + 62, '1', 56, '#FFFFFF') + text(x + w / 2, y + 90, 'BREAD', 15, '#DCE8F7') + text(x + w / 2, y + 110, 'CEREAL', 15, '#DCE8F7');
}

function cart([x, y, w, h]) {
  const bx = x + 70;
  const by = y + 40;
  let s = poly([[bx, by], [x + w - 10, by + 10], [x + w - 50, by + h * 0.55], [bx + 40, by + h * 0.55]], '#C8D0D6', 'opacity="0.55" stroke="#8E989F" stroke-width="5"');
  for (let k = 1; k < 9; k++) {
    const t = k / 9;
    s += line(bx + (x + w - 10 - bx) * t, by + 10 * t, bx + 40 + (x + w - 50 - bx - 40) * t, by + h * 0.55, '#8E989F', 2);
  }
  for (let k = 1; k < 4; k++) {
    const t = k / 4;
    s += line(bx + 40 * t, by + h * 0.55 * t, x + w - 10 - 40 * t, by + 10 + (h * 0.55 - 10) * t, '#8E989F', 2);
  }
  s += line(x, y + 10, bx + 10, by, '#8E989F', 6) + line(x - 6, y + 6, x + 40, y + 2, '#D23B2F', 12);
  s += line(bx + 40, by + h * 0.55, bx + 20, y + h - 40, '#8E989F', 6) + line(x + w - 50, by + h * 0.55, x + w - 60, y + h - 40, '#8E989F', 6);
  s += line(bx + 10, y + h - 40, x + w - 50, y + h - 40, '#8E989F', 6);
  [bx + 20, x + w - 60].forEach((cx) => { s += `<circle cx="${f(cx)}" cy="${f(y + h - 20)}" r="18" fill="#333"/><circle cx="${f(cx)}" cy="${f(y + h - 20)}" r="7" fill="#999"/>`; });
  return s;
}

function basketShape(x, y, w, h) {
  let s = poly([[x, y], [x + w, y], [x + w - 18, y + h], [x + 18, y + h]], '#D23B2F', 'stroke="#A82B21" stroke-width="3"');
  for (let k = 1; k < 6; k++) s += rect(x + 10 + k * (w - 20) / 6 - 6, y + 14, 12, h - 30, '#A82B21', 'rx="4"');
  return s;
}
function baskets([x, y, w, h]) {
  let s = '';
  for (let k = 2; k >= 0; k--) s += basketShape(x + 20, y + 40 + k * 30, w - 40, h - 110);
  s += `<path d="M${f(x + 40)},${f(y + 45)} Q${f(x + w / 2)},${f(y - 40)} ${f(x + w - 40)},${f(y + 45)}" stroke="#2B2B2B" stroke-width="7" fill="none"/>`;
  return s;
}

function saleSign([x, y, w, h]) {
  return poly([[x + 10, y + h], [x + w / 2, y], [x + w - 10, y + h]], '#8C8C8C') + rect(x, y + 10, w, h - 40, '#FFD43B', 'rx="10" stroke="#E0A800" stroke-width="4"') +
    text(x + w / 2, y + 78, 'SALE', 46, '#D62828') + text(x + w / 2, y + 120, 'BUY 1', 26, '#333') + text(x + w / 2, y + 150, 'GET 1', 26, '#333') + text(x + w / 2, y + 186, 'FREE', 30, '#D62828');
}

// ---------------- 收银台 ----------------

function checkoutBackground() {
  let s = rect(0, 0, 1600, 1000, '#EFE7DA') + rect(0, 560, 1600, 440, '#D9CCB6');
  for (let x = 0; x < 1600; x += 100) s += line(x, 560, x - 120, 1000, '#CDBFA6', 2);
  // 收银通道号灯
  s += line(1080, 0, 1080, 160, '#777', 4) + rect(1040, 160, 80, 80, '#2B2B2B', 'rx="10"') + `<circle cx="1080" cy="200" r="30" fill="#3DBE6B"/>` + text(1080, 214, '3', 40, '#FFFFFF');
  // 收银台本体
  s += rect(40, 690, 920, 310, '#8B6A50', 'rx="6"') + rect(940, 640, 620, 360, '#9C785B', 'rx="6"') + rect(940, 630, 620, 20, '#C9AE93', 'rx="4"');
  for (let k = 0; k < 4; k++) s += rect(80 + k * 220, 740, 180, 220, 'none', 'stroke="#7A5C45" stroke-width="4" rx="6"');
  return s;
}

function selfCheckout([x, y, w, h]) {
  let s = text(x + w / 2, y + 26, 'SELF CHECKOUT', 22, '#2F5D50', { spacing: 1 });
  [0, 1].forEach((k) => {
    const kx = x + 20 + k * (w / 2);
    const kw = w / 2 - 40;
    s += rect(kx, y + 60, kw, h - 60, '#C9CFD4', 'rx="10"') + rect(kx + 15, y + 80, kw - 30, 110, '#2C5F9E', 'rx="6"') + rect(kx + 25, y + 92, kw - 50, 86, '#5B8BD0', 'rx="4"') +
      text(kx + kw / 2, y + 140, 'Scan', 18, '#FFFFFF') + rect(kx + 15, y + 210, kw - 30, 26, '#3A3A3A', 'rx="4"') + `<circle cx="${f(kx + kw - 16)}" cy="${f(y + 72)}" r="7" fill="#3DBE6B"/>`;
  });
  return s;
}

function belt([x, y, w, h]) {
  let s = rect(x, y, w, h, '#2E2E2E', 'rx="10"') + rect(x, y - 8, w, 10, '#B8C0C6', 'rx="4"') + rect(x, y + h - 2, w, 10, '#B8C0C6', 'rx="4"');
  for (let k = 1; k < 22; k++) s += line(x + k * (w / 22), y + 6, x + k * (w / 22), y + h - 6, '#3C3C3C', 3);
  // 传送带上的东西
  s += rect(x + 80, y - 70, 60, 100, '#FFFFFF', 'stroke="#BBB" stroke-width="2"') + poly([[x + 80, y - 70], [x + 110, y - 95], [x + 140, y - 70]], '#E9F1FB', 'stroke="#BBB" stroke-width="2"') + rect(x + 80, y - 40, 60, 30, '#3B82C4') + text(x + 110, y - 19, 'MILK', 14, '#FFFFFF');
  s += ell(x + 260, y - 5, 80, 38, '#D9A55B') + `<path d="M${x + 195},${y - 15} q65,-35 130,0" stroke="#C48A3E" stroke-width="4" fill="none"/>`;
  for (let k = 0; k < 5; k++) s += `<circle cx="${x + 400 + (k % 3) * 34}" cy="${y - 10 - Math.floor(k / 3) * 30}" r="18" fill="#D63A3A"/>`;
  s += rect(x + 780, y - 110, 80, 130, '#F4A261', 'rx="4"') + text(x + 820, y - 60, 'OATS', 18, '#5A2E0B');
  return s;
}

function divider([x, y, w, h]) {
  return poly([[x, y + h], [x + 16, y], [x + w - 16, y], [x + w, y + h]], '#9AA3A9') + text(x + w / 2, y + h - 12, 'NEXT CUSTOMER', 13, '#FFFFFF');
}

function register([x, y, w, h]) {
  return rect(x + w / 2 - 10, y + h - 10, 20, 100, '#777') + rect(x, y, w, h - 20, '#2B2B2B', 'rx="10"') + rect(x + 12, y + 12, w - 24, h - 44, '#123B26', 'rx="4"') +
    text(x + w / 2, y + 60, 'TOTAL', 24, '#7CF29A') + text(x + w / 2, y + 108, '$23.45', 38, '#7CF29A');
}

function receipt([x, y, w, h]) {
  let s = `<path d="M${x + 20},${y + h - 60} L${x + 20},${y + 10} Q${x + 45},${y - 6} ${x + 70},${y + 10} L${x + 70},${y + h - 60}Z" fill="#FFFFFF" stroke="#CCC" stroke-width="2"/>`;
  for (let k = 0; k < 8; k++) s += line(x + 28, y + 30 + k * 14, x + 28 + rr(20, 36), y + 30 + k * 14, '#AAA', 2);
  return s + rect(x, y + h - 70, w, 70, '#3A3A3A', 'rx="8"') + rect(x + 14, y + h - 66, w - 28, 8, '#111', 'rx="3"');
}

function cardReader([x, y, w, h]) {
  let s = rect(x + w / 2 - 12, y + h - 50, 24, 50, '#777') + rect(x, y, w, h - 40, '#3A3F44', 'rx="14"') + rect(x + 14, y + 14, w - 28, 48, '#9FD3F0', 'rx="4"');
  s += text(x + w / 2, y + 45, 'TAP', 16, '#14445E');
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) s += rect(x + 18 + c * ((w - 36) / 3), y + 74 + r * 22, (w - 36) / 3 - 6, 16, '#5D646B', 'rx="3"');
  [10, 18, 26].forEach((rad) => { s += `<path d="M${x + w - 30},${y + 22 - rad / 2} a${rad},${rad} 0 0 1 0,${rad}" stroke="#14445E" stroke-width="2" fill="none"/>`; });
  return s;
}

function plasticBags([x, y, w, h]) {
  let s = line(x, y + 10, x + w, y + 10, '#888', 6);
  [0, 1].forEach((k) => {
    const bx = x + 10 + k * (w / 2);
    const bw = w / 2 - 20;
    s += `<path d="M${bx},${y + 10} L${bx + 16},${y + 50} L${bx + bw - 16},${y + 50} L${bx + bw},${y + 10}" stroke="#EDEDED" stroke-width="8" fill="none"/>`;
    s += `<path d="M${bx + 4},${y + 50} L${bx + bw - 4},${y + 50} L${bx + bw + 6},${y + h - 20} Q${bx + bw / 2},${y + h + 6} ${bx - 6},${y + h - 20}Z" fill="#F7F7F7" stroke="#D5D5D5" stroke-width="2" opacity="0.95"/>`;
    s += text(bx + bw / 2, y + h / 2 + 30, 'THANK YOU', 13, '#D23B2F');
  });
  return s;
}

function paperBag([x, y, w, h]) {
  return rect(x + 10, y + 40, w - 20, h - 40, '#C69C6D', 'rx="4"') + poly([[x + 10, y + 40], [x + 30, y + 10], [x + w - 30, y + 10], [x + w - 10, y + 40]], '#D8B285') +
    `<path d="M${x + 10},${y + 40} l15,30 -15,30" stroke="#A97F52" stroke-width="3" fill="none"/>` + line(x + 20, y + h - 30, x + w - 20, y + h - 30, '#A97F52', 3) +
    rect(x + 40, y - 30, 30, 70, '#6FB257', 'rx="10"') + ell(x + w - 70, y + 10, 34, 24, '#F2D16B');
}

// ---------------- 组装 ----------------

const ART = Object.assign({}, MEAT, { ticketDispenser, nowServing, scale, aisleMarker, cart, baskets, saleSign, selfCheckout, belt, divider, register, receipt, cardReader, plasticBags, paperBag, none: () => '' });
const BG = { entrance: entranceBackground, meat: meatBackground, checkout: checkoutBackground };
const FG = { meat: meatForeground };

fs.mkdirSync(OUT, { recursive: true });
for (const view of place.views) {
  let body = BG[view.id]();
  for (const h of view.hotspots) {
    if (h.art === 'sign') body += sign(h.rect, h.sign);
    else if (ART[h.art]) body += ART[h.art](h.rect);
    else throw new Error(`没有画法：${h.art}`);
    if (h.price) body += priceTag(h.rect, h.price);
  }
  if (FG[view.id]) body += FG[view.id]();
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${view.width} ${view.height}" width="${view.width}" height="${view.height}">${body}</svg>\n`;
  fs.writeFileSync(path.join(OUT, `${view.id}.svg`), svg);
  console.log(`${view.id}.svg  ${(svg.length / 1024).toFixed(0)} KB`);
}
