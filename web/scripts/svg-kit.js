// 画探索场景插画的公用工具：SVG 基本图形、固定种子的随机数、指示牌，以及按内容 JSON 出图的 build()
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const FONT = 'Helvetica, Arial, sans-serif';

// 固定种子的随机数，保证每次生成的图一样
let seed = 7;
const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
const rr = (a, b) => a + rand() * (b - a);
const f = (n) => Math.round(n * 10) / 10;
const xml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const rect = (x, y, w, h, fill, extra = '') => `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" fill="${fill}" ${extra}/>`;
const ell = (cx, cy, rx, ry, fill, extra = '') => `<ellipse cx="${f(cx)}" cy="${f(cy)}" rx="${f(rx)}" ry="${f(ry)}" fill="${fill}" ${extra}/>`;
const poly = (pts, fill, extra = '') => `<polygon points="${pts.map((p) => p.map(f).join(',')).join(' ')}" fill="${fill}" ${extra}/>`;
const line = (x1, y1, x2, y2, stroke, w = 2, extra = '') => `<line x1="${f(x1)}" y1="${f(y1)}" x2="${f(x2)}" y2="${f(y2)}" stroke="${stroke}" stroke-width="${w}" stroke-linecap="round" ${extra}/>`;
const text = (x, y, s, size, fill, opts = {}) => `<text x="${f(x)}" y="${f(y)}" font-family="${opts.font || FONT}" font-size="${size}" fill="${fill}" text-anchor="${opts.anchor || 'middle'}" font-weight="${opts.weight || 'bold'}"${opts.spacing ? ` letter-spacing="${opts.spacing}"` : ''}${opts.italic ? ' font-style="italic"' : ''}>${xml(s)}</text>`;
const g = (inner, transform) => `<g transform="${transform}">${inner}</g>`;

// 吊在天花板上的指示牌
function sign([x, y, w, h], label, color = '#2F5D50') {
  return [
    line(x + w * 0.2, y - 120, x + w * 0.2, y, '#6B6B6B', 2),
    line(x + w * 0.8, y - 120, x + w * 0.8, y, '#6B6B6B', 2),
    rect(x, y, w, h, color, 'rx="8"'),
    rect(x + 4, y + 4, w - 8, h - 8, 'none', 'rx="6" stroke="#CFE3D9" stroke-width="2"'),
    text(x + w / 2, y + h * 0.66, label, Math.min(h * 0.5, 34), '#FFFFFF', { spacing: 2 })
  ].join('');
}

// 读 content/explore/<placeId>.json，按每个可点区域的 art 和 rect 出图，写到 public/explore/<placeId>/<视角>.svg
//   art:   { 画法名: (rect, hotspot) => svg }，'sign' 和 'none' 已内置
//   bg/fg: { 视角 id: () => svg }，背景先画、前景最后画
//   extra: (hotspot) => svg，每个区域画完后追加（比如价格签）
function build(placeId, { art, bg = {}, fg = {}, extra, signColor } = {}) {
  const place = JSON.parse(fs.readFileSync(path.join(ROOT, 'content/explore', `${placeId}.json`), 'utf8'));
  const out = path.join(ROOT, 'public/explore', placeId);
  const draw = Object.assign({ none: () => '', sign: (r, h) => sign(r, h.sign, signColor) }, art);
  fs.mkdirSync(out, { recursive: true });
  for (const view of place.views) {
    let body = bg[view.id] ? bg[view.id]() : '';
    for (const h of view.hotspots) {
      if (!draw[h.art]) throw new Error(`没有画法：${h.art}（${view.id}/${h.id}）`);
      body += draw[h.art](h.rect, h);
      if (extra) body += extra(h);
    }
    if (fg[view.id]) body += fg[view.id]();
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${view.width} ${view.height}" width="${view.width}" height="${view.height}">${body}</svg>\n`;
    fs.writeFileSync(path.join(out, `${view.id}.svg`), svg);
    console.log(`${placeId}/${view.id}.svg  ${(svg.length / 1024).toFixed(0)} KB`);
  }
}

module.exports = { FONT, rand, rr, f, xml, rect, ell, poly, line, text, g, sign, build };
