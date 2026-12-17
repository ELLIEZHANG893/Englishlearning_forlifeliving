// 画「下馆子点餐」探索场景的插画（SVG）。每个可点物品画在 content/explore/restaurant.json 里它的 rect 位置，
// 改了位置重新跑一遍即可：  node scripts/draw-restaurant.js
const { rr, rect, ell, poly, line, text, build } = require('./svg-kit');

const RED = '#A8322D';
const INK = '#3A2A1E';
const SERIF = 'Georgia, Times New Roman, serif';
const CHALK = 'Chalkboard SE, Comic Sans MS, cursive';

// ---------------- 门口 ----------------

function entranceBackground() {
  let s = rect(0, 0, 1600, 700, '#F3E2C7');
  // 往里看到的用餐区
  s += rect(560, 230, 480, 470, '#E3C9A2') + rect(560, 230, 480, 470, 'none', 'stroke="#6B3A22" stroke-width="14"');
  s += rect(610, 280, 160, 120, '#CFE6F2') + [0, 1, 2, 3, 4, 5].map((k) => line(612, 290 + k * 20, 768, 290 + k * 20, '#B9D3E2', 3)).join('');
  s += rect(830, 290, 170, 110, '#F7EEDB', 'rx="4"') + text(915, 335, 'PIE', 26, RED, { font: SERIF }) + text(915, 370, 'OF THE DAY', 16, INK, { font: SERIF });
  [[600, 520], [800, 520]].forEach(([x, y]) => {
    s += rect(x, y, 40, 120, '#9E2F2A', 'rx="10"') + rect(x + 150, y, 40, 120, '#9E2F2A', 'rx="10"') + rect(x + 50, y + 40, 90, 10, '#EDE6D8') + rect(x + 90, y + 50, 10, 70, '#666');
  });
  // 护墙板
  s += rect(0, 560, 560, 140, '#8A4B2F') + rect(1040, 560, 560, 140, '#8A4B2F') + rect(0, 552, 560, 12, '#6B3A22') + rect(1040, 552, 560, 12, '#6B3A22');
  for (let x = 20; x < 1600; x += 130) if (x < 520 || x > 1050) s += rect(x, 580, 100, 100, 'none', 'stroke="#6E3A23" stroke-width="3" rx="4"');
  // 吊灯
  [300, 1100].forEach((x) => { s += line(x, 0, x, 80, '#555', 2) + poly([[x - 45, 130], [x + 45, 130], [x + 22, 80], [x - 22, 80]], RED) + ell(x, 132, 20, 7, '#FFE9A8'); });
  // 黑白格地砖（透视）
  s += rect(0, 700, 1600, 300, '#F2EDE3');
  const ys = [700, 728, 764, 812, 876, 960, 1000];
  const X = (k, y) => 800 + k * 120 * ((y - 400) / 600);
  for (let r = 0; r < ys.length - 1; r++) {
    for (let k = -16; k < 16; k++) {
      if ((k + r) % 2 === 0) continue;
      s += poly([[X(k, ys[r]), ys[r]], [X(k + 1, ys[r]), ys[r]], [X(k + 1, ys[r + 1]), ys[r + 1]], [X(k, ys[r + 1]), ys[r + 1]]], '#3A3A3A');
    }
  }
  return s;
}

function hostStand([x, y, w, h]) {
  return ell(x + w / 2, y + h - 4, w * 0.48, 16, '#000', 'opacity="0.15"') +
    poly([[x + 20, y + 14], [x + w - 20, y + 14], [x + w - 40, y + h - 20], [x + 40, y + h - 20]], '#7A4429') +
    poly([[x + 50, y + 50], [x + w - 50, y + 50], [x + w - 64, y + h - 50], [x + 64, y + h - 50]], 'none', 'stroke="#5E321D" stroke-width="4"') +
    text(x + w / 2, y + 150, 'HOST', 30, '#F3E2C7', { font: SERIF, spacing: 6 }) +
    rect(x + 30, y + h - 22, w - 60, 20, '#5A3220', 'rx="4"') + rect(x - 10, y - 4, w + 20, 24, '#5A3220', 'rx="6"') +
    // 订位本
    poly([[x + 200, y - 4], [x + 270, y - 4], [x + 266, y - 28], [x + 206, y - 28]], '#FFFFFF', 'stroke="#CCC"') +
    poly([[x + 270, y - 4], [x + 340, y - 4], [x + 334, y - 28], [x + 274, y - 28]], '#FFFFFF', 'stroke="#CCC"') +
    [0, 1, 2].map((k) => line(x + 212, y - 22 + k * 6, x + 262, y - 22 + k * 6, '#999', 1.5) + line(x + 280, y - 22 + k * 6, x + 328, y - 22 + k * 6, '#999', 1.5)).join('');
}

function pager([x, y, w, h]) {
  const cx = x + w / 2;
  let s = ell(cx, y + h - 10, w / 2, 14, '#555');
  [y + h - 22, y + h - 36, y + h - 50].forEach((cy, k) => {
    s += rect(cx - w / 2 + 6, cy - 6, w - 12, 12, '#222') + ell(cx, cy - 6, w / 2 - 6, 13, k === 2 ? '#333' : '#2A2A2A');
    for (let i = -2; i <= 2; i++) s += `<circle cx="${cx + i * 20}" cy="${cy + 3}" r="3" fill="#FF4A3D"/>`;
  });
  return s + text(cx, y + h - 52, 'BUZZ', 13, '#FF7A6E');
}

function waitSign([x, y, w, h]) {
  const cx = x + w / 2;
  return ell(cx, y + h - 10, 60, 12, '#333') + rect(cx - 6, y + 150, 12, h - 160, '#555') +
    rect(x + 10, y, w - 20, 150, RED, 'rx="10"') + rect(x + 16, y + 6, w - 32, 138, 'none', 'rx="7" stroke="#F3E2C7" stroke-width="2"') +
    text(cx, y + 46, 'PLEASE WAIT', 22, '#FFFFFF') + text(cx, y + 80, 'TO BE', 22, '#FFFFFF') + text(cx, y + 118, 'SEATED', 28, '#FFFFFF');
}

function specialsBoard([x, y, w, h]) {
  return line(x + 60, y + h, x + 110, y + 40, '#6B3A22', 10) + line(x + w - 60, y + h, x + w - 110, y + 40, '#6B3A22', 10) + line(x + w / 2, y + h - 10, x + w / 2, y + 300, '#6B3A22', 8) +
    rect(x + 10, y + 10, w - 20, 330, '#7A4429', 'rx="6"') + rect(x + 22, y + 22, w - 44, 306, '#2E3B33') +
    text(x + w / 2, y + 80, "Today's", 34, '#FFFFFF', { font: CHALK, weight: 'normal' }) + text(x + w / 2, y + 120, 'Specials', 34, '#FFF3B0', { font: CHALK, weight: 'normal' }) +
    line(x + 80, y + 136, x + w - 80, y + 136, '#FFFFFF', 2, 'opacity="0.7"') +
    text(x + 44, y + 182, 'Meatloaf', 22, '#FFFFFF', { font: CHALK, weight: 'normal', anchor: 'start' }) + text(x + w - 44, y + 182, '$13', 22, '#FFFFFF', { font: CHALK, weight: 'normal', anchor: 'end' }) +
    text(x + 44, y + 222, 'Clam Chowder', 22, '#FFFFFF', { font: CHALK, weight: 'normal', anchor: 'start' }) + text(x + w - 44, y + 222, '$7', 22, '#FFFFFF', { font: CHALK, weight: 'normal', anchor: 'end' }) +
    text(x + 44, y + 262, 'Peach Pie', 22, '#FFFFFF', { font: CHALK, weight: 'normal', anchor: 'start' }) + text(x + w - 44, y + 262, '$5', 22, '#FFFFFF', { font: CHALK, weight: 'normal', anchor: 'end' }) +
    text(x + w / 2, y + 306, '★ ★ ★', 18, '#FFB3A7', { weight: 'normal' });
}

function booth([x, y, w, h]) {
  let s = '';
  // 左右两排靠背 + 中间桌子
  [x + 20, x + w - 80].forEach((bx, k) => {
    s += rect(bx, y + 30, 60, h - 60, '#B5302B', 'rx="16"') + line(bx + 30, y + 50, bx + 30, y + h - 140, '#8E211D', 3);
    s += rect(k ? bx - 110 : bx, y + h - 130, 170, 50, '#C23A33', 'rx="12"') + rect(k ? bx - 110 : bx, y + h - 84, 170, 54, '#7A1F1B', 'rx="6"');
  });
  s += rect(x + 110, y + h - 200, 120, 16, '#EDE6D8', 'rx="4"') + rect(x + 164, y + h - 184, 12, 60, '#777');
  s += rect(x + 150, y + h - 232, 40, 32, '#C9CED3', 'rx="3"') + rect(x + 156, y + h - 226, 28, 6, '#FFFFFF');
  return s;
}

function highChair([x, y, w, h]) {
  return line(x + 30, y + h - 10, x + 62, y + 90, '#9A6640', 10) + line(x + w - 30, y + h - 10, x + w - 62, y + 90, '#9A6640', 10) +
    line(x + 44, y + h - 70, x + w - 44, y + h - 70, '#9A6640', 6) +
    rect(x + 45, y + 10, w - 90, 80, '#B07A4F', 'rx="10"') + rect(x + 55, y + 20, w - 110, 60, 'none', 'stroke="#8A5A36" stroke-width="3" rx="6"') +
    rect(x + 40, y + 88, w - 80, 18, '#9A6640', 'rx="4"') + rect(x + 10, y + 60, w - 20, 16, '#E9D3B0', 'rx="6"');
}

// ---------------- 餐桌 ----------------

function woodTable() {
  let s = rect(0, 0, 1600, 1000, '#B07A4F');
  for (let y = 125; y < 1000; y += 125) s += line(0, y, 1600, y, '#946238', 3);
  for (let k = 0; k < 40; k++) {
    const y = rr(10, 990);
    const x = rr(-100, 1500);
    s += `<path d="M${x.toFixed(0)},${y.toFixed(0)} q${rr(60, 120).toFixed(0)},${rr(-8, 8).toFixed(0)} ${rr(160, 300).toFixed(0)},0" stroke="#A06D44" stroke-width="2" fill="none" opacity="0.7"/>`;
  }
  return s;
}

function tableBackground() {
  return woodTable() + rect(440, 410, 760, 440, '#F4ECD8', 'rx="6"') + rect(452, 422, 736, 416, 'none', `rx="4" stroke="${RED}" stroke-width="3"`);
}

function closedMenu([x, y, w, h]) {
  return rect(x + 18, y + 18, w - 20, h - 20, '#000', 'opacity="0.18" rx="10"') + rect(x + 6, y + 6, w - 20, h - 20, RED, 'rx="10"') +
    rect(x + 6, y + 6, 26, h - 20, '#86241F', 'rx="6"') + rect(x + 46, y + 22, w - 76, h - 52, 'none', 'stroke="#E9C46A" stroke-width="2" rx="6"') +
    text(x + w / 2 + 10, y + 110, 'THE CORNER', 32, '#F6E7C1', { font: SERIF, spacing: 3 }) + text(x + w / 2 + 10, y + 160, 'DINER', 46, '#F6E7C1', { font: SERIF, spacing: 4 }) +
    text(x + w / 2 + 10, y + 222, 'MENU', 22, '#E9C46A', { spacing: 8 });
}

function plate([x, y, w, h]) {
  const cx = x + w / 2;
  const cy = y + h / 2;
  return ell(cx + 8, cy + 10, w / 2 - 6, h / 2 - 8, '#000', 'opacity="0.12"') + ell(cx, cy, w / 2 - 6, h / 2 - 8, '#FFFFFF', 'stroke="#DDD8CC" stroke-width="2"') +
    ell(cx, cy, w / 2 - 60, h / 2 - 52, '#F6F4EE', 'stroke="#ECE7DB" stroke-width="2"');
}

const METAL = '#C9CED3';
function fork([x, y, w, h]) {
  const cx = x + w / 2;
  let s = rect(cx - 9, y + 120, 18, h - 140, METAL, 'rx="9"') + rect(cx - 17, y + 50, 34, 80, METAL, 'rx="12"');
  for (let k = 0; k < 4; k++) s += rect(cx - 17 + k * 9.5, y + 8, 5, 60, METAL, 'rx="2.5"');
  return s + line(cx - 4, y + 180, cx - 4, y + h - 40, '#FFFFFF', 3, 'opacity="0.6"');
}
function knife([x, y, w, h]) {
  const cx = x + w / 2;
  return `<path d="M${cx - 10},${y + 200} L${cx - 10},${y + 20} Q${cx + 14},${y + 30} ${cx + 12},${y + 200}Z" fill="${METAL}" stroke="#AEB5BB" stroke-width="2"/>` +
    rect(cx - 13, y + 200, 26, h - 220, '#B8BEC4', 'rx="11"') + line(cx - 4, y + 40, cx - 4, y + 190, '#FFFFFF', 3, 'opacity="0.7"');
}
function spoon([x, y, w, h]) {
  const cx = x + w / 2;
  return ell(cx, y + 60, 26, 46, METAL, 'stroke="#AEB5BB" stroke-width="2"') + ell(cx - 6, y + 50, 10, 22, '#FFFFFF', 'opacity="0.55"') + rect(cx - 7, y + 100, 14, h - 120, METAL, 'rx="7"');
}
function napkin([x, y, w, h]) {
  return rect(x + 12, y + 14, w - 16, h - 18, '#000', 'opacity="0.1" rx="4"') + rect(x + 6, y + 6, w - 16, h - 18, '#FFFFFF', 'rx="4" stroke="#E3E3E3"') +
    line(x + w / 2 - 2, y + 10, x + w / 2 - 2, y + h - 16, '#E6E6E6', 3) + rect(x + 6, y + h - 46, w - 16, 10, RED, 'opacity="0.75"');
}
function waterGlass([x, y, w, h]) {
  let s = ell(x + w / 2 + 6, y + h - 8, 52, 12, '#000', 'opacity="0.15"');
  s += poly([[x + 15, y + 60], [x + w - 15, y + 60], [x + w - 35, y + h - 10], [x + 35, y + h - 10]], '#BFE3F2', 'opacity="0.75"');
  [[x + 50, y + 90, 12], [x + 90, y + 110, -15], [x + 62, y + 150, 25]].forEach(([ix, iy, rot]) => { s += rect(ix, iy, 34, 30, '#F4FBFE', `rx="5" opacity="0.9" transform="rotate(${rot} ${ix + 17} ${iy + 15})"`); });
  s += poly([[x + 5, y + 20], [x + w - 5, y + 20], [x + w - 35, y + h - 10], [x + 35, y + h - 10]], 'none', 'stroke="#9DC3D6" stroke-width="3"');
  s += ell(x + w / 2, y + 20, w / 2 - 5, 13, 'none', 'stroke="#9DC3D6" stroke-width="3"');
  s += line(x + 26, y + 40, x + 46, y + h - 30, '#FFFFFF', 4, 'opacity="0.7"');
  return s + `<circle cx="${x + w - 18}" cy="${y + 26}" r="22" fill="#F7E26B" stroke="#E5C53A" stroke-width="3"/>` + line(x + w - 18, y + 8, x + w - 18, y + 44, '#E5C53A', 2) + line(x + w - 36, y + 26, x + w, y + 26, '#E5C53A', 2);
}
function straw([x, y, w, h]) {
  return line(x + 18, y + h - 18, x + w - 18, y + 22, '#000', 16, 'opacity="0.1" transform="translate(5 6)"') +
    line(x + 18, y + h - 18, x + w - 18, y + 22, '#FFFFFF', 16) + line(x + 18, y + h - 18, x + w - 18, y + 22, RED, 3, 'stroke-dasharray="10 12"') +
    line(x + w - 28, y + 40, x + w - 8, y + 2, '#F2F2F2', 10);
}
function shaker([x, y, w, h], fill, speck) {
  let s = ell(x + w / 2 + 5, y + h - 6, 40, 10, '#000', 'opacity="0.15"') + rect(x + 15, y + 40, w - 30, h - 50, '#EEF3F6', 'rx="16" stroke="#C3CDD4" stroke-width="2"');
  s += rect(x + 20, y + 80, w - 40, h - 96, fill, 'rx="12"');
  if (speck) for (let k = 0; k < 14; k++) s += `<circle cx="${rr(x + 26, x + w - 26).toFixed(1)}" cy="${rr(y + 86, y + h - 22).toFixed(1)}" r="1.8" fill="${speck}"/>`;
  s += rect(x + 15, y + 8, w - 30, 38, METAL, 'rx="10"');
  for (let k = 0; k < 3; k++) s += `<circle cx="${x + 36 + k * 14}" cy="${y + 22}" r="2.6" fill="#7A828A"/>`;
  return s + line(x + 26, y + 56, x + 26, y + h - 22, '#FFFFFF', 4, 'opacity="0.7"');
}
const saltShaker = (r) => shaker(r, '#FFFFFF');
const pepperShaker = (r) => shaker(r, '#3B3530', '#8C8178');
function ketchup([x, y, w, h]) {
  return ell(x + w / 2 + 5, y + h - 6, 44, 10, '#000', 'opacity="0.15"') + rect(x + 10, y + 60, w - 20, h - 64, '#C8231E', 'rx="24"') +
    rect(x + 22, y + 28, w - 44, 40, '#F2F2F2', 'rx="8"') + poly([[x + w / 2 - 8, y + 30], [x + w / 2 + 8, y + 30], [x + w / 2 + 3, y + 4], [x + w / 2 - 3, y + 4]], '#F2F2F2') +
    rect(x + 20, y + 120, w - 40, 56, '#FFFFFF', 'rx="6"') + text(x + w / 2, y + 146, 'TOMATO', 12, '#C8231E') + text(x + w / 2, y + 164, 'KETCHUP', 12, '#C8231E') +
    line(x + 24, y + 80, x + 24, y + h - 20, '#FFFFFF', 5, 'opacity="0.35"');
}
function check([x, y, w, h]) {
  let s = rect(x + 18, y + 18, w - 16, h - 16, '#000', 'opacity="0.18" rx="8"') + rect(x + 6, y + 6, w - 16, h - 16, '#1F1F1F', 'rx="8"') + line(x + w / 2 - 4, y + 12, x + w / 2 - 4, y + h - 16, '#333', 3);
  const rx = x + w / 2 + 6;
  const rw = w / 2 - 24;
  s += rect(rx, y + 20, rw, h - 44, '#FFFFFF');
  s += text(rx + rw / 2, y + 46, 'THE CORNER DINER', 9, INK);
  ['Subtotal', 'Tax', 'Total'].forEach((t, k) => {
    s += text(rx + 8, y + 76 + k * 22, t, 12, INK, { anchor: 'start', weight: k === 2 ? 'bold' : 'normal' });
    s += text(rx + rw - 8, y + 76 + k * 22, ['$31.50', '$3.00', '$34.50'][k], 12, INK, { anchor: 'end', weight: k === 2 ? 'bold' : 'normal' });
  });
  s += text(rx + 8, y + 160, 'Tip', 13, INK, { anchor: 'start' }) + line(rx + 36, y + 162, rx + rw - 8, y + 162, '#999', 1.5);
  s += text(rx + 8, y + 186, 'Total', 13, INK, { anchor: 'start' }) + line(rx + 44, y + 188, rx + rw - 8, y + 188, '#999', 1.5);
  return s + rect(x + 24, y + 30, w / 2 - 44, 70, '#2B2B2B', 'rx="4"') + text(x + w / 4, y + 140, 'Thank you!', 14, '#BBBBBB', { font: SERIF, italic: true, weight: 'normal' });
}
function toGoBox([x, y, w, h]) {
  return ell(x + w / 2 + 6, y + h - 8, w / 2 - 6, 14, '#000', 'opacity="0.15"') +
    rect(x + 15, y + 100, w - 30, h - 110, '#FAFAFA', 'rx="12" stroke="#DADADA" stroke-width="2"') +
    poly([[x + 25, y + 20], [x + w - 25, y + 20], [x + w - 15, y + 104], [x + 15, y + 104]], '#F2F2F2', 'stroke="#DADADA" stroke-width="2"') +
    line(x + 40, y + 50, x + w - 40, y + 50, '#E2E2E2', 3) + line(x + 34, y + 76, x + w - 34, y + 76, '#E2E2E2', 3) + rect(x + w / 2 - 15, y + 96, 30, 14, '#E8E8E8', 'rx="3"');
}

// ---------------- 菜单 ----------------

function menuBackground() {
  let s = woodTable();
  s += rect(76, 50, 1460, 930, '#000', 'opacity="0.2" rx="8"');
  s += rect(90, 40, 710, 920, '#FBF4E4') + rect(800, 40, 710, 920, '#F8EFDC');
  s += rect(110, 60, 670, 880, 'none', `stroke="${RED}" stroke-width="3"`) + rect(820, 60, 670, 880, 'none', `stroke="${RED}" stroke-width="3"`);
  s += rect(786, 40, 28, 920, '#000', 'opacity="0.06"');
  s += text(445, 128, 'THE CORNER DINER', 40, RED, { font: SERIF, spacing: 2 }) + line(300, 148, 590, 148, RED, 2);
  const header = (cx, y, label) => text(cx, y, label, 24, RED, { font: SERIF, spacing: 4 }) + line(cx - 230, y - 8, cx - 30 - label.length * 9, y - 8, '#D9B9A0', 2) + line(cx + 30 + label.length * 9, y - 8, cx + 230, y - 8, '#D9B9A0', 2);
  s += header(450, 205, 'APPETIZERS') + header(450, 365, 'ENTRÉES') + header(450, 627, 'SIDES') + header(450, 837, 'DRINKS');
  s += text(1160, 160, 'HOW WOULD YOU LIKE YOUR STEAK?', 24, RED, { font: SERIF, spacing: 1 });
  s += header(1160, 412, 'EGGS ANY STYLE') + header(1160, 642, 'SALAD DRESSINGS');
  return s;
}

const MINOR = new Set(['of', 'and', 'the', 'a', 'on']);
const titleCase = (s) => s.split(' ').map((w, i) => (i && MINOR.has(w) ? w : w[0].toUpperCase() + w.slice(1))).join(' ');

function menuItem([x, y, w, h], hs) {
  const name = titleCase(hs.en);
  const nameEnd = x + 24 + name.length * 12.5;
  return text(x + 24, y + 32, name, 24, INK, { font: SERIF, anchor: 'start', weight: 'normal' }) +
    line(nameEnd + 12, y + 30, x + w - 120, y + 30, '#B9A58C', 2, 'stroke-dasharray="1 9"') +
    text(x + w - 24, y + 32, hs.price, 24, INK, { font: SERIF, anchor: 'end' });
}
function menuNote([x, y, w, h], hs) {
  return text(x + w / 2, y + h * 0.64, hs.text, 22, '#7A5A3A', { font: SERIF, italic: true, weight: 'normal' });
}

// 牛排切面：外面一圈焦壳，往里按熟度一层层上色
function steak(layers) {
  return ([x, y, w, h]) => {
    const cx = x + w / 2;
    const cy = y + h / 2 + 4;
    let s = ell(cx, cy + 34, 58, 18, '#FFFFFF', 'stroke="#E2DCCD" stroke-width="3"') + rect(cx - 52, cy - 37, 104, 74, '#5B2F1C', 'rx="24"');
    for (const [color, i] of layers) s += rect(cx - 52 + i, cy - 37 + i, 104 - 2 * i, 74 - 2 * i, color, `rx="${Math.max(6, 24 - i)}"`);
    return s;
  };
}

// 鸡蛋都放在小盘子上
function eggPlate(x, y, w, h) {
  return ell(x + w / 2, y + h / 2, 56, 52, '#EAF0F2', 'stroke="#D5DEE2" stroke-width="3"');
}
function eggWhite(cx, cy, r) {
  const pts = [];
  for (let k = 0; k < 14; k++) {
    const a = (k / 14) * Math.PI * 2;
    const rad = r * rr(0.8, 1.05);
    pts.push([cx + Math.cos(a) * rad, cy + Math.sin(a) * rad * 0.9]);
  }
  return poly(pts, '#FFFFFF', 'stroke="#E9D3A8" stroke-width="4" stroke-linejoin="round"');
}
function eggSunny([x, y, w, h]) {
  const cx = x + w / 2;
  const cy = y + h / 2;
  return eggPlate(x, y, w, h) + eggWhite(cx, cy, 40) + `<circle cx="${cx + 4}" cy="${cy - 2}" r="15" fill="#F5B915"/>` + ell(cx, cy - 7, 5, 3, '#FFF3C4');
}
function eggOverEasy([x, y, w, h]) {
  const cx = x + w / 2;
  const cy = y + h / 2;
  return eggPlate(x, y, w, h) + eggWhite(cx, cy, 40) + `<circle cx="${cx + 2}" cy="${cy}" r="16" fill="#F2C94C"/><circle cx="${cx + 2}" cy="${cy}" r="18" fill="#FFFFFF" opacity="0.6"/>` +
    ell(cx - 24, cy + 14, 8, 4, '#D9A55B', 'opacity="0.6"') + ell(cx + 22, cy - 18, 7, 3, '#D9A55B', 'opacity="0.6"');
}
function eggScrambled([x, y, w, h]) {
  const cx = x + w / 2;
  const cy = y + h / 2;
  let s = eggPlate(x, y, w, h);
  for (let k = 0; k < 12; k++) s += ell(cx + rr(-30, 30), cy + rr(-24, 24), rr(9, 15), rr(7, 11), k % 3 ? '#F6D365' : '#F0C24B');
  for (let k = 0; k < 6; k++) s += `<circle cx="${(cx + rr(-30, 30)).toFixed(1)}" cy="${(cy + rr(-24, 24)).toFixed(1)}" r="2" fill="#4E8B3A"/>`;
  return s;
}
function eggPoached([x, y, w, h]) {
  const cx = x + w / 2;
  const cy = y + h / 2;
  return eggPlate(x, y, w, h) + rect(cx - 36, cy - 26, 72, 60, '#D9A55B', 'rx="12" stroke="#B07A3A" stroke-width="4"') +
    ell(cx, cy, 30, 24, '#FFFDF6', 'stroke="#EFE6D0" stroke-width="2"') + ell(cx - 18, cy + 14, 12, 7, '#FFFDF6') + ell(cx + 2, cy + 2, 12, 9, '#F8E3A0', 'opacity="0.7"');
}
function eggHardBoiled([x, y, w, h]) {
  const cx = x + w / 2;
  const cy = y + h / 2;
  return eggPlate(x, y, w, h) + [cx - 20, cx + 20].map((ex) => ell(ex, cy, 18, 27, '#FFFFFF', 'stroke="#E5DCC8" stroke-width="2"') + `<circle cx="${ex}" cy="${cy + 2}" r="10" fill="#F4D35E"/>`).join('');
}

// 小酱料碟
function dressing(color, toppings) {
  return ([x, y, w, h]) => {
    const cx = x + w / 2;
    const top = y + 54;
    let s = ell(cx + 4, top + 72, 46, 9, '#000', 'opacity="0.12"') +
      poly([[cx - 52, top], [cx + 52, top], [cx + 42, top + 68], [cx - 42, top + 68]], '#FFFFFF', 'stroke="#D8D2C4" stroke-width="2"') +
      ell(cx, top, 52, 26, '#F2EEE6', 'stroke="#D8D2C4" stroke-width="2"') + ell(cx, top + 3, 45, 20, color);
    for (const [c, n, r] of toppings) for (let k = 0; k < n * 2; k++) s += ell(cx + rr(-32, 32), top + 3 + rr(-11, 11), r, r * 0.7, c);
    return s;
  };
}

build('restaurant', {
  signColor: RED,
  art: {
    hostStand, pager, waitSign, specialsBoard, booth, highChair,
    closedMenu, plate, fork, knife, spoon, napkin, waterGlass, straw, saltShaker, pepperShaker, ketchup, check, toGoBox,
    menuItem, menuNote,
    steakRare: steak([['#9A6B57', 5], ['#B01E2E', 10]]),
    steakMediumRare: steak([['#94705C', 6], ['#C9404C', 13], ['#B32638', 24]]),
    steakMedium: steak([['#93725F', 8], ['#D86A78', 18], ['#DE8A93', 28]]),
    steakMediumWell: steak([['#8E705E', 8], ['#A88675', 20], ['#DDA9A4', 30]]),
    steakWellDone: steak([['#8A6A57', 6], ['#94745F', 22]]),
    eggSunny, eggOverEasy, eggScrambled, eggPoached, eggHardBoiled,
    dressingRanch: dressing('#F4F1E6', [['#5E9E4A', 8, 1.6]]),
    dressingItalian: dressing('#E9B85A', [['#C0392B', 6, 1.8], ['#4E8B3A', 6, 1.6], ['#F6D98E', 4, 4]]),
    dressingBlueCheese: dressing('#F1EEE4', [['#8FA3B5', 7, 3]]),
    dressingHoneyMustard: dressing('#E3A72F', [['#F3C969', 3, 6]])
  },
  bg: { entrance: entranceBackground, table: tableBackground, menu: menuBackground }
});
