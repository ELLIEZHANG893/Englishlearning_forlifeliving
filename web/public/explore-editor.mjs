// 标注模式（页面地址加 ?edit=1）：换成实景照片后，在图上拖动框出可点区域，生成 JSON 贴回 content/explore/<场景>.json
// 只在浏览器本地运行，不会上传照片或保存任何东西
import { esc, toast } from './js/util.js';

export function startEditor({ root, place, getView, rerender }) {
  const stage = root.querySelector('.stage');
  const panel = document.createElement('section');
  panel.className = 'card editor';
  root.querySelector('.stage-wrap').after(panel);
  let counter = 1;

  const draw = () => {
    const v = getView();
    panel.innerHTML = `
      <h2 class="section-title">✏️ 标注模式 · ${esc(v.title)}</h2>
      <ol class="muted editor-help">
        <li>（可选）选一张实景照片，只在本机预览，不会上传</li>
        <li>选要框的物品，在图上按住拖动画框；选「新区域」会新增一个</li>
        <li>把下面的 JSON 替换到 <code>content/explore/${esc(place.id)}.json</code> 里 id 为 <code>${esc(v.id)}</code> 的视角；照片放到 <code>public/explore/${esc(place.id)}/</code>，把 image 改成它的路径</li>
      </ol>
      <label class="line"><span>实景照片</span><input type="file" accept="image/*" data-ed="photo"></label>
      <label class="line"><span>框选的是</span>
        <select data-ed="target"><option value="">＋ 新区域</option>${v.hotspots.map((h) => `<option value="${esc(h.id)}">${esc(h.id)}${h.en ? ` · ${esc(h.en)}` : ''}</option>`).join('')}</select>
      </label>
      <textarea class="input editor-json" rows="12" spellcheck="false" readonly></textarea>
      <button class="btn btn-ghost btn-block" type="button" data-ed="copy">复制 JSON</button>`;
    panel.querySelector('.editor-json').value = JSON.stringify(exportView(v), null, 2);
  };

  // 输出时去掉服务端补出来的空字段，保持文件干净
  function exportView(v) {
    return Object.assign({}, v, {
      image: v.image.startsWith('blob:') ? `/explore/${place.id}/${v.id}.jpg` : v.image,
      hotspots: v.hotspots.map((h) => Object.fromEntries(Object.entries(h).filter(([, val]) => val !== '' && val !== null)))
    });
  }

  panel.addEventListener('change', (e) => {
    if (e.target.dataset.ed !== 'photo' || !e.target.files[0]) return;
    const url = URL.createObjectURL(e.target.files[0]);
    const img = new Image();
    img.onload = () => {
      const v = getView();
      const sx = img.naturalWidth / v.width;
      const sy = img.naturalHeight / v.height;
      // 按比例换算已有的框，方便在新照片上微调
      v.hotspots.forEach((h) => { h.rect = [h.rect[0] * sx, h.rect[1] * sy, h.rect[2] * sx, h.rect[3] * sy].map(Math.round); });
      Object.assign(v, { image: url, width: img.naturalWidth, height: img.naturalHeight });
      rerender();
      draw();
      toast(`照片 ${img.naturalWidth}×${img.naturalHeight}，原来的框已按比例换算，重新框一下位置`);
    };
    img.src = url;
  });

  panel.addEventListener('click', async (e) => {
    if (e.target.dataset.ed !== 'copy') return;
    const ta = panel.querySelector('.editor-json');
    try { await navigator.clipboard.writeText(ta.value); toast('已复制'); } catch (err) { ta.select(); toast('请手动复制'); }
  });

  // 在图上拖动画框。移动不到 8 像素当作普通点击，照常打开单词卡
  let start = null;
  let box = null;
  const toImage = (clientX, clientY) => {
    const r = stage.getBoundingClientRect();
    const v = getView();
    return [
      Math.max(0, Math.min(v.width, ((clientX - r.left) / r.width) * v.width)),
      Math.max(0, Math.min(v.height, ((clientY - r.top) / r.height) * v.height))
    ];
  };
  stage.addEventListener('pointerdown', (e) => {
    start = { x: e.clientX, y: e.clientY, img: toImage(e.clientX, e.clientY) };
  }, true);
  window.addEventListener('pointermove', (e) => {
    if (!start || (Math.abs(e.clientX - start.x) < 8 && Math.abs(e.clientY - start.y) < 8)) return;
    const r = stage.getBoundingClientRect();
    if (!box) { box = document.createElement('div'); box.className = 'editor-box'; stage.appendChild(box); }
    Object.assign(box.style, {
      left: `${Math.min(start.x, e.clientX) - r.left}px`, top: `${Math.min(start.y, e.clientY) - r.top}px`,
      width: `${Math.abs(e.clientX - start.x)}px`, height: `${Math.abs(e.clientY - start.y)}px`
    });
  });
  window.addEventListener('pointerup', (e) => {
    if (!start) return;
    const s = start;
    start = null;
    if (!box) return;
    box.remove();
    box = null;
    const end = toImage(e.clientX, e.clientY);
    const rect = [Math.min(s.img[0], end[0]), Math.min(s.img[1], end[1]), Math.abs(end[0] - s.img[0]), Math.abs(end[1] - s.img[1])].map(Math.round);
    if (rect[2] < 10 || rect[3] < 10) return;
    const v = getView();
    const target = panel.querySelector('[data-ed="target"]').value;
    const h = target && v.hotspots.find((x) => x.id === target);
    if (h) h.rect = rect;
    else v.hotspots.push({ id: `new-${counter++}`, rect, en: 'TODO', zh: 'TODO' });
    // 拖完之后吞掉紧跟着的 click，免得打开单词卡
    const swallow = (ev) => { ev.stopPropagation(); ev.preventDefault(); };
    window.addEventListener('click', swallow, { capture: true, once: true });
    setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 0);
    rerender();
    draw();
  });

  root.addEventListener('click', (e) => { if (e.target.closest('[data-view]')) setTimeout(draw, 0); });
  root.classList.add('editing');
  draw();
}
