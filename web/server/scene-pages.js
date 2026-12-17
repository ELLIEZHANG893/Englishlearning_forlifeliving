// 场景课页面：服务端渲染，公开可访问，方便搜索引擎收录；交互（发音、角色扮演、收藏）由 /scenes.mjs 负责
const { esc, layout } = require('./share-page');

function sceneCard(s) {
  return `<a class="card scene-card" href="/scenes/${esc(s.id)}">
    <span class="scene-icon" aria-hidden="true">${esc(s.icon)}</span>
    <span class="grow"><span class="scene-title">${esc(s.title)}</span><span class="muted scene-en">${esc(s.titleEn)}</span>
    <span class="muted scene-sum">${esc(s.summary)}</span></span>
  </a>`;
}

function renderSceneList(scenes, origin, places) {
  const groups = scenes.categories
    .map((c) => ({ c, items: scenes.list.filter((s) => s.category === c) }))
    .filter((g) => g.items.length);
  const body = `
    <section class="scenes-hero">
      <h1>生活场景英语</h1>
      <p class="muted">超市结账、餐厅点餐、看医生……每个场景一段真实对话，挑出最常用的句子，点一下就能听。收藏的句子会按记忆曲线安排复习。</p>
    </section>
    ${places && places.list.length ? `<h2 class="section-title">走进场景，点一点</h2>${places.list.map((p) => `
      <a class="card scene-card explore-card" href="/explore/${esc(p.id)}">
        <span class="scene-icon" aria-hidden="true">${esc(p.icon)}</span>
        <span class="grow"><span class="scene-title">${esc(p.title)} <span class="tag">可探索</span></span><span class="muted scene-en">${esc(p.titleEn)}</span>
        <span class="muted scene-sum">${esc(p.summary)}</span></span>
      </a>`).join('')}` : ''}
    ${groups.map((g) => `<h2 class="section-title">${esc(g.c)}</h2>${g.items.map(sceneCard).join('')}`).join('')}
    <p class="muted center" style="margin:16px 0">生活里看到不会说的东西？<a class="link" href="/">拍一下就知道英文怎么说</a></p>`;
  return layout({
    title: '生活场景英语：超市、餐厅、看病、出行常用口语 · 随手拍英语',
    description: '按真实生活场景学英语口语：超市结账、餐厅点餐、问路、打车、看医生、找房东报修……每个场景一段地道对话和必会句子，可点读、可角色扮演练习。',
    url: `${origin}/scenes`,
    type: 'website',
    nav: 'scenes',
    scripts: [],
    body
  });
}

function renderScene(scene, scenes, origin, places) {
  const explore = places ? places.list.find((p) => p.lesson === scene.id) : null;
  const i = scenes.list.indexOf(scene);
  const prev = scenes.list[i - 1];
  const next = scenes.list[i + 1];
  const roleName = (r) => `${esc(scene.roles[r].zh)}`;

  const dialogue = scene.dialogue.map((d, n) => `
    <div class="bubble-row role-${d.role}">
      <span class="who">${roleName(d.role)}</span>
      <button class="bubble" type="button" data-line="${n}" data-role="${d.role}" data-text="${esc(d.en)}">
        <span class="b-en">${esc(d.en)}</span>
        <span class="b-zh">${esc(d.zh)}</span>
      </button>
    </div>`).join('');

  const phrases = scene.phrases.map((p, n) => `
    <div class="phrase" data-index="${n}">
      <button class="phrase-main speak" type="button" data-text="${esc(p.en)}">
        <span class="ex-en">${esc(p.en)} <span class="speaker-sm" aria-hidden="true">🔊</span></span>
        <span class="muted">${esc(p.zh)}</span>
        ${p.note ? `<span class="note">${esc(p.note)}</span>` : ''}
      </button>
      <button class="star" type="button" data-save="${n}" aria-label="收藏这句" aria-pressed="false">☆</button>
    </div>`).join('');

  const body = `
    <a class="muted back" href="/scenes">‹ 全部场景</a>
    <section class="scene-head">
      <div class="scene-big-icon" aria-hidden="true">${esc(scene.icon)}</div>
      <div>
        <span class="tag">${esc(scene.category)}</span>
        <h1>${esc(scene.title)}</h1>
        <p class="muted">${esc(scene.titleEn)}</p>
      </div>
    </section>
    <p class="scene-summary">${esc(scene.summary)}</p>
    ${explore ? `<a class="card explore-link" href="/explore/${esc(explore.id)}"><span class="scene-icon" aria-hidden="true">${esc(explore.icon)}</span><span class="grow"><b>先走进场景看看</b><span class="muted">${esc(explore.title)}：点图上的东西学单词</span></span><span class="muted" aria-hidden="true">›</span></a>` : ''}

    <section class="card" id="dialogue">
      <div class="row between"><h2 class="section-title">情景对话</h2><span class="muted">${roleName('A')} ↔ ${roleName('B')}</span></div>
      <div class="dialog-tools">
        <button class="btn btn-ghost btn-sm" type="button" data-act="play">▶ 播放对话</button>
        <button class="btn btn-plain btn-sm" type="button" data-act="roleplay" aria-pressed="false">🎭 我来演${roleName('B')}</button>
        <button class="btn btn-plain btn-sm" type="button" data-act="zh" aria-pressed="true">中文</button>
      </div>
      <p class="muted roleplay-hint" hidden>角色扮演：轮到你的时候先看中文自己说一遍，再点气泡听标准说法。播放时会给你留出开口的时间。</p>
      <div class="dialogue">${dialogue}</div>
    </section>

    <section class="card">
      <div class="row between"><h2 class="section-title">必会句子</h2><button class="link" type="button" data-act="saveAll">全部收藏</button></div>
      <p class="muted" style="margin-bottom:6px">点 ☆ 收藏，明天开始按记忆曲线复习</p>
      ${phrases}
      <a class="btn btn-primary btn-block review-link" href="/#/review?kind=phrases" hidden>复习收藏的句子</a>
    </section>

    ${scene.words.length ? `<section class="card">
      <h2 class="section-title">关键词</h2>
      <div class="word-chips">${scene.words.map((w) => `<button class="chip speak" type="button" data-text="${esc(w.en)}"><b>${esc(w.en)}</b><span class="muted">${esc(w.zh)}</span></button>`).join('')}</div>
    </section>` : ''}

    ${scene.tips.length ? `<section class="card tips">
      <h2 class="section-title">小贴士</h2>
      ${scene.tips.map((t) => `<p>💡 ${esc(t)}</p>`).join('')}
    </section>` : ''}

    <nav class="scene-nav">
      ${prev ? `<a class="card" href="/scenes/${esc(prev.id)}"><span class="muted">上一课</span><br>${esc(prev.icon)} ${esc(prev.title)}</a>` : '<span></span>'}
      ${next ? `<a class="card right-align" href="/scenes/${esc(next.id)}"><span class="muted">下一课</span><br>${esc(next.icon)} ${esc(next.title)}</a>` : '<span></span>'}
    </nav>
    <footer class="site">发音来自有道词典，加载失败时使用浏览器自带语音</footer>`;

  return layout({
    title: `${scene.title}英语怎么说：${scene.titleEn} 情景对话和常用句 · 随手拍英语`,
    description: `${scene.summary} 常用句：${scene.phrases.slice(0, 3).map((p) => p.en).join(' / ')}`,
    url: `${origin}/scenes/${scene.id}`,
    nav: 'scenes',
    scripts: ['/scenes.mjs'],
    body: `<div id="scene" data-id="${esc(scene.id)}">${body}</div>`
  });
}

function renderSitemap(scenes, origin, places) {
  const urls = ['/', '/scenes'].concat(scenes.list.map((s) => `/scenes/${s.id}`), places ? places.list.map((p) => `/explore/${p.id}`) : []);
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${esc(origin + u)}</loc></url>`).join('\n')}
</urlset>
`;
}

module.exports = { renderSceneList, renderScene, renderSitemap };
