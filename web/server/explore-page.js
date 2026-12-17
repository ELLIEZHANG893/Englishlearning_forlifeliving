// 可探索场景页：服务端输出页面骨架、场景数据和词表（给搜索引擎和读屏），交互由 /explore.mjs 负责
const { esc, layout } = require('./share-page');

// 内嵌到 <script type="application/json"> 里，防止内容里的 </script> 提前结束标签
const safeJson = (v) => JSON.stringify(v).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');

function renderExplore(place, scenes, origin) {
  const lesson = place.lesson && scenes.get(place.lesson);
  const wordList = place.views.map((v) => {
    const words = v.hotspots.filter((h) => h.en);
    return `<h3 class="wl-title">${esc(v.title)} <span class="muted">${esc(v.titleEn)}</span></h3>
      <ul class="wl">${words.map((w) => `<li><button class="speak" type="button" data-text="${esc(w.en)}"><b>${esc(w.en)}</b> <span class="muted">${esc(w.zh)}</span></button></li>`).join('')}</ul>`;
  }).join('');

  const body = `
    <div id="explore" data-id="${esc(place.id)}">
      <a class="muted back" href="/scenes">‹ 全部场景</a>
      <section class="scene-head">
        <div class="scene-big-icon" aria-hidden="true">${esc(place.icon)}</div>
        <div><span class="tag">可探索</span><h1>${esc(place.title)}</h1><p class="muted">${esc(place.titleEn)}</p></div>
      </section>
      <p class="scene-summary">${esc(place.summary)}</p>

      <nav class="view-tabs" aria-label="场景里的位置"></nav>
      <div class="stage-wrap">
        <div class="stage" role="group" aria-label="场景图，点图上的东西学单词"></div>
        <div class="stage-hint muted"></div>
      </div>
      <div class="explore-tools">
        <button class="btn btn-plain btn-sm" type="button" data-act="hints" aria-pressed="false">👀 显示可点的地方</button>
        <button class="btn btn-ghost btn-sm" type="button" data-act="quiz">🎯 找一找</button>
        ${lesson ? `<a class="btn btn-plain btn-sm" href="/scenes/${esc(lesson.id)}">💬 学这个场景的对话</a>` : ''}
      </div>
      <div class="quiz-bar card" hidden></div>
      <div class="word-card card" hidden></div>

      <section class="card">
        <h2 class="section-title">这个场景里的词</h2>
        ${wordList}
      </section>
      <footer class="site">插画为示意，可点区域可以换成实景照片 · 发音来自有道词典</footer>
    </div>
    <script type="application/json" id="explore-data">${safeJson(place)}</script>`;

  return layout({
    title: `${place.title}：${place.titleEn} 英语单词，点图学 · 随手拍英语`,
    description: `${place.summary} 包括 ${place.views.flatMap((v) => v.hotspots.filter((h) => h.en).map((h) => h.en)).slice(0, 8).join('、')} 等。`,
    url: `${origin}/explore/${place.id}`,
    nav: 'scenes',
    scripts: ['/explore.mjs'],
    body
  });
}

module.exports = { renderExplore };
