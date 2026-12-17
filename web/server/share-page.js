// 公开分享页：服务端直接渲染 HTML，方便微信、搜索引擎抓取标题和预览图
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// 和单页应用一样的底部导航（服务端渲染的页面用）
function tabbar(active) {
  const tabs = [['/#/', 'home', '🏠', '首页'], ['/scenes', 'scenes', '💬', '场景'], ['/#/decks', 'decks', '🗂️', '卡包'], ['/#/review', 'review', '🔁', '复习'], ['/#/me', 'me', '👤', '我的']];
  return `<nav class="tabbar" aria-label="主导航">${tabs.map(([href, key, icon, text]) => `<a href="${href}"${key === active ? ' class="on"' : ''}><span aria-hidden="true">${icon}</span>${text}</a>`).join('')}</nav>`;
}

function layout({ title, description, image, url, body, nav, scripts = ['/share.js'], type = 'article' }) {
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<meta property="og:type" content="${type}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
${image ? `<meta property="og:image" content="${esc(image)}">` : ''}
${url ? `<meta property="og:url" content="${esc(url)}">` : ''}
<link rel="icon" href="/icon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/styles.css">
</head>
<body>
<main class="container${nav ? '' : ' share-page'}">${body}</main>
${nav ? tabbar(nav) : ''}
<div id="toast" class="toast" role="status" hidden></div>
${scripts.map((src) => `<script src="${src}" ${src.endsWith('.mjs') ? 'type="module"' : 'defer'}></script>`).join('\n')}
</body>
</html>`;
}

function renderSharePage(card, origin) {
  const ph = card.phonetic || {};
  const examples = card.examples.map((e) => `
    <button class="example speak" data-text="${esc(e.en)}" type="button">
      <span class="ex-en">${esc(e.en)} <span class="speaker-sm" aria-hidden="true">🔊</span></span>
      <span class="muted">${esc(e.zh)}</span>
    </button>`).join('');
  const collocations = card.collocations.length ? `
    <section class="card">
      <h2 class="section-title">常用搭配</h2>
      ${card.collocations.map((c) => `<div class="colloc"><span class="colloc-en">${esc(c.en)}</span><span class="muted">${esc(c.zh)}</span></div>`).join('')}
    </section>` : '';
  const confusables = card.confusables ? `
    <section class="card">
      <h2 class="section-title">别搞混</h2>
      <div>${card.confusables.words.map((w) => `<span class="tag">${esc(w)}</span>`).join('')}</div>
      <p class="explain">${esc(card.confusables.explanation)}</p>
    </section>` : '';
  const usUk = card.usUk ? `
    <section class="card">
      <h2 class="section-title">美式 vs 英式</h2>
      <div class="usuk"><div><div class="muted">美式</div><div class="usuk-word">${esc(card.usUk.us)}</div></div>
      <div><div class="muted">英式</div><div class="usuk-word">${esc(card.usUk.uk)}</div></div></div>
      ${card.usUk.note ? `<p class="explain">${esc(card.usUk.note)}</p>` : ''}
    </section>` : '';

  const body = `
    <header class="share-brand"><a href="/">📷 随手拍英语</a></header>
    <section class="card word-head">
      <img class="thumb" src="${esc(card.photoUrl)}" alt="${esc(card.zh)}">
      <div class="head-main">
        <button class="en speak" data-text="${esc(card.en)}" type="button">${esc(card.en)} <span class="speaker" aria-hidden="true">🔊</span></button>
        <div class="phonetic">${esc(ph.us || ph.uk || '')}</div>
        <div class="zh">${esc(card.zh)}</div>
      </div>
    </section>
    <section class="card">
      <h2 class="section-title">生活里这么说</h2>
      ${examples}
    </section>
    ${collocations}${confusables}${usUk}
    <section class="card cta">
      <div class="cta-title">看到不会说的东西？</div>
      <div class="muted">拍一下，马上知道英文怎么说、怎么用</div>
      <a class="btn btn-primary" href="/">我也来拍一个</a>
    </section>`;

  return layout({
    title: `${card.en}（${card.zh}）用英语怎么说 · 随手拍英语`,
    description: card.examples[0] ? `${card.examples[0].en} ${card.examples[0].zh}` : `${card.zh} 的英文是 ${card.en}`,
    image: card.photoUrl ? origin + card.photoUrl : '',
    url: `${origin}/s/${card.cardId}`,
    body
  });
}

function renderNotFound(message = '这张卡片不存在，或者主人已经取消了分享') {
  return layout({
    title: '页面不存在 · 随手拍英语',
    description: message,
    body: `<section class="card empty"><p>${esc(message)}</p><a class="btn btn-primary" href="/">去首页看看</a></section>`
  });
}

module.exports = { renderSharePage, renderNotFound, esc, layout };
