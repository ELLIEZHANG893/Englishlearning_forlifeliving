// 用 Canvas 画单词卡海报，750 x 1200。移植自小程序 utils/poster.js，底部把小程序码换成网址
export const W = 750;
export const H = 1200;
const PAD = 48;
const COLORS = { bg: '#FFF8F0', card: '#FFFFFF', text: '#2B2420', muted: '#8A7F75', accent: '#E8603C', line: '#F0E6DC' };
const FONT = '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Helvetica Neue", sans-serif';

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// 按宽度折行，最多 maxLines 行，超出加省略号
function wrap(ctx, text, maxWidth, maxLines) {
  const tokens = /[一-鿿]/.test(text) ? text.split('') : text.split(/(\s+)/);
  const lines = [];
  let line = '';
  for (const t of tokens) {
    const next = line + t;
    if (ctx.measureText(next).width > maxWidth && line.trim()) {
      lines.push(line.trim());
      line = t.trimStart();
    } else {
      line = next;
    }
  }
  if (line.trim()) lines.push(line.trim());
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    let last = kept[maxLines - 1];
    while (last && ctx.measureText(last + '…').width > maxWidth) last = last.slice(0, -1);
    kept[maxLines - 1] = last + '…';
    return kept;
  }
  return lines;
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

function drawCover(ctx, img, x, y, w, h) {
  const scale = Math.max(w / img.width, h / img.height);
  const sw = w / scale;
  const sh = h / scale;
  ctx.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, x, y, w, h);
}

export async function drawPoster(canvas, { card, siteUrl }) {
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = COLORS.bg;
  ctx.fillRect(0, 0, W, H);

  const photoH = 520;
  if (card.photoUrl) {
    try {
      const img = await loadImage(card.photoUrl);
      ctx.save();
      roundRect(ctx, PAD, PAD, W - PAD * 2, photoH, 28);
      ctx.clip();
      drawCover(ctx, img, PAD, PAD, W - PAD * 2, photoH);
      ctx.restore();
    } catch (e) { /* 照片加载失败就留空 */ }
  }

  const cardY = PAD + photoH + 32;
  const cardH = H - cardY - 200;
  ctx.fillStyle = COLORS.card;
  roundRect(ctx, PAD, cardY, W - PAD * 2, cardH, 28);
  ctx.fill();

  const x = PAD + 40;
  const maxW = W - PAD * 2 - 80;
  let y = cardY + 84;
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = COLORS.text;
  ctx.font = `bold 64px ${FONT}`;
  wrap(ctx, card.en, maxW, 1).forEach((l) => ctx.fillText(l, x, y));

  y += 50;
  ctx.font = `30px ${FONT}`;
  ctx.fillStyle = COLORS.muted;
  const ph = (card.phonetic && card.phonetic.us) || '';
  ctx.fillText(`${ph}${ph ? '   ' : ''}${card.zh || ''}`, x, y);

  const ex = card.examples && card.examples[0];
  if (ex) {
    y += 30;
    ctx.fillStyle = COLORS.line;
    ctx.fillRect(x, y, maxW, 2);
    y += 56;
    ctx.fillStyle = COLORS.text;
    ctx.font = `32px ${FONT}`;
    wrap(ctx, ex.en, maxW, 2).forEach((l) => { ctx.fillText(l, x, y); y += 44; });
    ctx.fillStyle = COLORS.muted;
    ctx.font = `28px ${FONT}`;
    wrap(ctx, ex.zh, maxW, 1).forEach((l) => { ctx.fillText(l, x, y); y += 40; });
  }

  const footY = H - 170;
  ctx.fillStyle = COLORS.accent;
  ctx.font = `bold 40px ${FONT}`;
  ctx.fillText('随手拍英语', PAD, footY + 60);
  ctx.fillStyle = COLORS.muted;
  ctx.font = `26px ${FONT}`;
  ctx.fillText('看到不会说的东西，拍一下就知道', PAD, footY + 106);
  ctx.fillStyle = COLORS.text;
  ctx.font = `bold 28px ${FONT}`;
  wrap(ctx, siteUrl.replace(/^https?:\/\//, ''), W - PAD * 2, 1).forEach((l) => ctx.fillText(l, PAD, footY + 148));
}
