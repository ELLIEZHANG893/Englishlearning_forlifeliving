// 可探索场景：一张张场景图 + 图上的可点区域（content/explore/*.json）
// 启动时读入并校验：区域不能出界、跳转目标必须存在、图片文件必须存在
const fs = require('fs');
const path = require('path');
const { ID_RE } = require('./scenes');

const str = (v, field, max = 300) => {
  if (typeof v !== 'string' || !v.trim()) throw new Error(`${field} 不能为空`);
  if (v.length > max) throw new Error(`${field} 太长（最多 ${max} 字）`);
  return v.trim();
};
const optStr = (v, field, max) => (v == null || v === '' ? '' : str(v, field, max));

function normalizePlace(raw, { id, publicDir, lessonExists } = {}) {
  if (!raw || typeof raw !== 'object') throw new Error('内容不是对象');
  const pid = str(raw.id, 'id', 60);
  if (!ID_RE.test(pid)) throw new Error(`id 只能用小写字母、数字和连字符：${pid}`);
  if (id && pid !== id) throw new Error(`id（${pid}）和文件名（${id}）不一致`);
  const lesson = optStr(raw.lesson, 'lesson', 60);
  if (lesson && lessonExists && !lessonExists(lesson)) throw new Error(`lesson 指向的场景课不存在：${lesson}`);
  if (!Array.isArray(raw.views) || !raw.views.length) throw new Error('views 至少要有一个');

  const viewIds = new Set(raw.views.map((v) => v && v.id));
  const seenEn = new Map();
  const views = raw.views.map((v, vi) => {
    const f = `views[${vi}]`;
    const vid = str(v.id, `${f}.id`, 40);
    if (!ID_RE.test(vid)) throw new Error(`${f}.id 格式不对：${vid}`);
    const width = Number(v.width);
    const height = Number(v.height);
    if (!(width > 0 && height > 0)) throw new Error(`${f} 要写图片的 width 和 height`);
    const image = str(v.image, `${f}.image`, 200);
    if (!/^\/explore\/[\w/.-]+\.(svg|jpg|jpeg|png|webp)$/.test(image) || image.includes('..')) throw new Error(`${f}.image 路径不对：${image}`);
    if (publicDir && !fs.existsSync(path.join(publicDir, image))) throw new Error(`${f}.image 文件不存在：${image}`);
    if (!Array.isArray(v.hotspots) || !v.hotspots.length) throw new Error(`${f}.hotspots 至少要有一个`);
    const ids = new Set();
    const hotspots = v.hotspots.map((h, hi) => {
      const hf = `${f}.hotspots[${hi}]`;
      const hid = str(h.id, `${hf}.id`, 40);
      if (!ID_RE.test(hid)) throw new Error(`${hf}.id 格式不对：${hid}`);
      if (ids.has(hid)) throw new Error(`${hf}.id 重复：${hid}`);
      ids.add(hid);
      const r = h.rect;
      if (!Array.isArray(r) || r.length !== 4 || r.some((n) => typeof n !== 'number' || !Number.isFinite(n))) throw new Error(`${hf}.rect 要是 [x, y, 宽, 高]`);
      const [x, y, w, hh] = r;
      if (x < 0 || y < 0 || w < 10 || hh < 10 || x + w > width || y + hh > height) throw new Error(`${hf}.rect 超出了图片范围`);
      const out = { id: hid, rect: [x, y, w, hh] };
      if (h.go !== undefined) {
        if (!viewIds.has(h.go) || h.go === vid) throw new Error(`${hf}.go 指向的视角不存在：${h.go}`);
        return Object.assign(out, { go: h.go, label: str(h.label, `${hf}.label`, 20) });
      }
      const en = str(h.en, `${hf}.en`, 60);
      const key = en.toLowerCase();
      if (seenEn.has(key)) throw new Error(`${hf}.en 和 ${seenEn.get(key)} 重复：${en}`);
      seenEn.set(key, hf);
      let example = null;
      if (h.example) example = { en: str(h.example.en, `${hf}.example.en`), zh: str(h.example.zh, `${hf}.example.zh`) };
      return Object.assign(out, {
        en,
        zh: str(h.zh, `${hf}.zh`, 30),
        note: optStr(h.note, `${hf}.note`, 120),
        example,
        price: optStr(h.price, `${hf}.price`, 20)
      });
    });
    return { id: vid, title: str(v.title, `${f}.title`, 20), titleEn: optStr(v.titleEn, `${f}.titleEn`, 40), intro: optStr(v.intro, `${f}.intro`, 120), image, width, height, hotspots };
  });
  if (viewIds.size !== views.length) throw new Error('views 里有重复的 id');
  const start = str(raw.start, 'start', 40);
  if (!viewIds.has(start)) throw new Error(`start 指向的视角不存在：${start}`);
  return {
    id: pid,
    title: str(raw.title, 'title', 20),
    titleEn: str(raw.titleEn, 'titleEn', 60),
    icon: str(raw.icon, 'icon', 8),
    summary: str(raw.summary, 'summary', 100),
    lesson,
    start,
    views
  };
}

function loadPlaces(dir, { publicDir, lessonExists } = {}) {
  const index = JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8'));
  const byId = new Map();
  for (const id of index.places) {
    let raw;
    try { raw = JSON.parse(fs.readFileSync(path.join(dir, `${id}.json`), 'utf8')); } catch (e) { throw new Error(`读取探索场景 ${id} 失败：${e.message}`); }
    try { byId.set(id, normalizePlace(raw, { id, publicDir, lessonExists })); } catch (e) { throw new Error(`探索场景 ${id} 内容有问题：${e.message}`); }
  }
  const list = [...byId.values()];
  const words = (p) => p.views.flatMap((v) => v.hotspots.filter((h) => h.en).map((h) => Object.assign({ view: v.id }, h)));
  return {
    list,
    get: (id) => byId.get(id) || null,
    words,
    // 按 视角/区域 找可学的词
    findWord: (p, viewId, hotspotId) => {
      const v = p.views.find((x) => x.id === viewId);
      const h = v && v.hotspots.find((x) => x.id === hotspotId);
      return h && h.en ? h : null;
    },
    summaries: () => list.map((p) => ({ id: p.id, title: p.title, titleEn: p.titleEn, icon: p.icon, summary: p.summary, wordCount: words(p).length, viewCount: p.views.length }))
  };
}

module.exports = { normalizePlace, loadPlaces };
