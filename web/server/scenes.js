// 场景课内容：web/content/scenes/*.json，启动时读入并校验，之后只读
// 内容是预先写好 / 预先生成并人工审过的，用户访问时不调用模型
const fs = require('fs');
const path = require('path');

const ID_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const ROLES = ['A', 'B'];

const str = (v, field, max = 300) => {
  if (typeof v !== 'string' || !v.trim()) throw new Error(`${field} 不能为空`);
  if (v.length > max) throw new Error(`${field} 太长（最多 ${max} 字）`);
  return v.trim();
};
const optStr = (v, field, max) => (v == null || v === '' ? '' : str(v, field, max));

function list(v, field, min, max, fn) {
  if (!Array.isArray(v)) throw new Error(`${field} 必须是数组`);
  if (v.length < min || v.length > max) throw new Error(`${field} 应有 ${min}～${max} 项，现在是 ${v.length}`);
  return v.map((x, i) => fn(x || {}, `${field}[${i}]`));
}

// 校验并清洗一个场景；不合格直接抛错（内容问题要在启动 / 测试时就发现）
function normalizeScene(raw, { id, categories } = {}) {
  if (!raw || typeof raw !== 'object') throw new Error('场景内容不是对象');
  const sid = str(raw.id, 'id', 60);
  if (!ID_RE.test(sid)) throw new Error(`id 只能用小写字母、数字和连字符：${sid}`);
  if (id && sid !== id) throw new Error(`id（${sid}）和文件名（${id}）不一致`);
  const category = str(raw.category, 'category', 10);
  if (categories && !categories.includes(category)) throw new Error(`category 不在 index.json 的 categories 里：${category}`);
  const roles = {};
  for (const r of ROLES) {
    const role = (raw.roles || {})[r] || {};
    roles[r] = { en: str(role.en, `roles.${r}.en`, 30), zh: str(role.zh, `roles.${r}.zh`, 10) };
  }
  const pair = (x, f) => ({ en: str(x.en, `${f}.en`), zh: str(x.zh, `${f}.zh`) });
  const phrases = list(raw.phrases, 'phrases', 3, 10, (x, f) => Object.assign(pair(x, f), { note: optStr(x.note, `${f}.note`, 120) }));
  const seen = new Set();
  phrases.forEach((p) => {
    const k = p.en.toLowerCase();
    if (seen.has(k)) throw new Error(`phrases 重复：${p.en}`);
    seen.add(k);
  });
  return {
    id: sid,
    title: str(raw.title, 'title', 20),
    titleEn: str(raw.titleEn, 'titleEn', 60),
    category,
    icon: str(raw.icon, 'icon', 8),
    summary: str(raw.summary, 'summary', 80),
    roles,
    dialogue: list(raw.dialogue, 'dialogue', 4, 30, (x, f) => {
      if (!ROLES.includes(x.role)) throw new Error(`${f}.role 只能是 A 或 B`);
      return Object.assign({ role: x.role }, pair(x, f));
    }),
    phrases,
    words: list(raw.words, 'words', 0, 12, pair),
    tips: list(raw.tips || [], 'tips', 0, 5, (x, f) => str(x, f, 200))
  };
}

function loadScenes(dir) {
  const index = JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8'));
  const categories = index.categories;
  const byId = new Map();
  for (const id of index.scenes) {
    if (byId.has(id)) throw new Error(`index.json 里重复的场景：${id}`);
    const file = path.join(dir, `${id}.json`);
    let raw;
    try { raw = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { throw new Error(`读取场景 ${id} 失败：${e.message}`); }
    try { byId.set(id, normalizeScene(raw, { id, categories })); } catch (e) { throw new Error(`场景 ${id} 内容有问题：${e.message}`); }
  }
  const scenes = [...byId.values()];
  return {
    categories,
    list: scenes,
    get: (id) => byId.get(id) || null,
    // 列表页用的精简信息
    summaries: () => scenes.map((s) => ({ id: s.id, title: s.title, titleEn: s.titleEn, category: s.category, icon: s.icon, summary: s.summary, phraseCount: s.phrases.length }))
  };
}

// 生成新场景用的提示词（scripts/gen-scene.js）
function scenePrompt({ id, title, description, category }) {
  return `你是给中国成年人教美式生活英语的老师。请为生活场景「${title}」写一节场景课。${description ? `场景说明：${description}` : ''}

要求：
- dialogue：8～12 句真实自然的对话，A 是对方（店员、医生等），B 是学习者自己。用美国人日常真的会说的话，简短口语，不要课本腔。每句附自然的中文翻译。
- phrases：从对话和这个场景里挑 6～7 句学习者最需要会说的句子（以 B 会用到的为主），note 用中文一句话说明用法要点，没有就留空字符串。
- words：5～6 个这个场景的关键词或短语，附中文。
- tips：1～2 条中文小贴士，讲文化习惯、发音坑或英美差异。
- summary：中文一句话，30 字以内，说这节课能学会什么。

只输出 JSON，不要其他文字，格式：
{"id":"${id}","title":"${title}","titleEn":"英文标题","category":"${category}","icon":"一个 emoji","summary":"",
"roles":{"A":{"en":"Cashier","zh":"收银员"},"B":{"en":"You","zh":"你"}},
"dialogue":[{"role":"A","en":"","zh":""}],
"phrases":[{"en":"","zh":"","note":""}],
"words":[{"en":"","zh":""}],
"tips":[""]}`;
}

module.exports = { normalizeScene, loadScenes, scenePrompt, ID_RE };
