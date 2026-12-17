// 可探索场景：在场景图里点东西学单词、在几个视角之间走动、"找一找"小游戏
// 加 ?edit=1 进入标注模式（换成实景照片时用来框可点区域），见 explore-editor.mjs
import { api, esc, speak, toast } from './js/util.js';

const root = document.getElementById('explore');
const place = JSON.parse(document.getElementById('explore-data').textContent);
const voice = () => localStorage.getItem('voice') || 'us';
const $ = (sel) => root.querySelector(sel);
const stage = $('.stage');
const card = $('.word-card');
const quizBar = $('.quiz-bar');

const state = {
  view: null,
  hints: false,
  selected: null,
  saved: new Set(),
  quiz: null
};

const viewById = (id) => place.views.find((v) => v.id === id);
const pct = (n, total) => `${(n / total) * 100}%`;

// ---------- 视角切换 ----------

function renderTabs() {
  $('.view-tabs').innerHTML = place.views.map((v) =>
    `<button type="button" class="${v.id === state.view.id ? 'on' : ''}" data-view="${esc(v.id)}">${esc(v.title)}</button>`).join('<span class="muted" aria-hidden="true">›</span>');
}

function renderStage() {
  const v = state.view;
  stage.style.aspectRatio = `${v.width} / ${v.height}`;
  stage.innerHTML = `<img src="${esc(v.image)}" alt="${esc(v.title)}" draggable="false">` + v.hotspots.map((h) => {
    const [x, y, w, hh] = h.rect;
    const pos = `left:${pct(x, v.width)};top:${pct(y, v.height)};width:${pct(w, v.width)};height:${pct(hh, v.height)}`;
    if (h.go) {
      return `<button type="button" class="hs hs-go" style="${pos}" data-go="${esc(h.go)}" aria-label="${esc(h.label)}"><span class="go-chip">➜ ${esc(h.label)}</span></button>`;
    }
    const cls = ['hs', state.selected === h.id ? 'sel' : '', state.saved.has(`${v.id}/${h.id}`) ? 'saved' : ''].join(' ');
    return `<button type="button" class="${cls}" style="${pos}" data-hs="${esc(h.id)}" aria-label="${state.quiz ? '选这个' : esc(`${h.zh}，点一下看英文`)}">
      ${state.selected === h.id && !state.quiz ? `<span class="hs-label">${esc(h.en)}</span>` : ''}<span class="hs-dot" aria-hidden="true"></span></button>`;
  }).join('');
  stage.classList.toggle('hints', state.hints);
  $('.stage-hint').textContent = v.intro || '';
}

function goView(id, { push = true } = {}) {
  const v = viewById(id) || viewById(place.start);
  if (state.quiz) endQuiz(false);
  state.view = v;
  state.selected = null;
  closeCard();
  renderTabs();
  stage.classList.remove('fade');
  void stage.offsetWidth;
  stage.classList.add('fade');
  renderStage();
  if (push) history.replaceState(null, '', `${location.pathname}${location.search}#${v.id}`);
}

// ---------- 单词卡 ----------

function openCard(h) {
  state.selected = h.id;
  renderStage();
  const key = `${state.view.id}/${h.id}`;
  const saved = state.saved.has(key);
  card.hidden = false;
  card.innerHTML = `
    <button class="wc-close" type="button" data-act="close" aria-label="关闭">×</button>
    <div class="row" style="align-items:baseline;gap:10px;flex-wrap:wrap">
      <button class="en" type="button" data-say="${esc(h.en)}">${esc(h.en)} <span class="speaker" aria-hidden="true">🔊</span></button>
      <span class="zh">${esc(h.zh)}</span>
      ${h.price ? `<span class="tag">${esc(h.price)}</span>` : ''}
    </div>
    ${h.note ? `<p class="note" style="font-size:14px;margin-top:6px">${esc(h.note)}</p>` : ''}
    ${h.example ? `<button class="example" type="button" data-say="${esc(h.example.en)}"><span class="ex-en">${esc(h.example.en)} <span class="speaker-sm" aria-hidden="true">🔊</span></span><span class="muted">${esc(h.example.zh)}</span></button>` : ''}
    <div class="row" style="margin-top:10px;gap:8px">
      <button class="btn ${saved ? 'btn-plain' : 'btn-primary'} btn-sm" type="button" data-act="save" data-key="${esc(key)}">${saved ? '★ 已收藏' : '☆ 收藏，明天复习'}</button>
    </div>`;
  speak(h.en, voice());
  if (window.innerWidth < 720) card.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

function closeCard() {
  card.hidden = true;
  card.innerHTML = '';
}

async function toggleSave(key) {
  const [view, hotspot] = key.split('/');
  const on = state.saved.has(key);
  try {
    const r = on
      ? await api('DELETE', `/api/explore/${place.id}/words/${view}/${hotspot}`)
      : await api('POST', `/api/explore/${place.id}/words`, { view, hotspot });
    state.saved = new Set(r.saved);
    if (!on) toast('已收藏，明天开始复习');
    const h = state.view.hotspots.find((x) => x.id === hotspot);
    if (h) openCard(h);
  } catch (e) { toast(e.message); }
}

// ---------- 找一找 ----------

function shuffle(a) {
  const b = a.slice();
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b;
}

function startQuiz() {
  const words = state.view.hotspots.filter((h) => h.en);
  if (words.length < 2) return toast('这里可找的东西太少了，换个地方试试');
  closeCard();
  state.selected = null;
  state.quiz = { list: shuffle(words).slice(0, 8), i: 0, firstTry: 0, misses: 0 };
  root.classList.add('quizzing');
  renderStage();
  showQuestion();
}

function showQuestion() {
  const qz = state.quiz;
  const h = qz.list[qz.i];
  quizBar.hidden = false;
  quizBar.innerHTML = `
    <div class="row between"><span class="muted">找一找 ${qz.i + 1}/${qz.list.length}</span><button class="link" type="button" data-act="endQuiz">结束</button></div>
    <div class="quiz-q">在图里找到：<button class="en" type="button" data-say="${esc(h.en)}">${esc(h.en)} <span class="speaker" aria-hidden="true">🔊</span></button></div>
    <div class="muted quiz-msg">听发音，点图上对应的东西</div>`;
  qz.misses = 0;
  speak(h.en, voice());
}

function flash(id, cls) {
  const el = stage.querySelector(`[data-hs="${CSS.escape(id)}"]`);
  if (!el) return;
  el.classList.remove('ok', 'bad', 'reveal');
  void el.offsetWidth;
  el.classList.add(cls);
}

function answer(h) {
  const qz = state.quiz;
  const target = qz.list[qz.i];
  if (h.id === target.id) {
    if (!qz.misses) qz.firstTry++;
    flash(h.id, 'ok');
    quizBar.querySelector('.quiz-msg').innerHTML = `✅ 对了！<b>${esc(target.en)}</b> ${esc(target.zh)}`;
    setTimeout(() => {
      if (state.quiz !== qz) return;
      qz.i++;
      if (qz.i < qz.list.length) showQuestion();
      else endQuiz(true);
    }, 900);
    return;
  }
  qz.misses++;
  flash(h.id, 'bad');
  quizBar.querySelector('.quiz-msg').innerHTML = `这是 <b>${esc(h.en)}</b>（${esc(h.zh)}），再找找`;
  speak(h.en, voice());
  if (qz.misses >= 2) setTimeout(() => flash(target.id, 'reveal'), 600);
}

function endQuiz(finished) {
  const qz = state.quiz;
  state.quiz = null;
  root.classList.remove('quizzing');
  if (finished && qz) {
    quizBar.innerHTML = `<div class="quiz-q">🎉 找完了！第一次就点对 ${qz.firstTry}/${qz.list.length}</div>
      <div class="row" style="gap:8px;margin-top:8px"><button class="btn btn-primary btn-sm" type="button" data-act="quiz">再来一次</button><button class="btn btn-plain btn-sm" type="button" data-act="closeQuiz">关闭</button></div>`;
  } else {
    quizBar.hidden = true;
  }
  renderStage();
}

// ---------- 事件 ----------

root.addEventListener('click', (e) => {
  const say = e.target.closest('[data-say], .speak');
  if (say) { speak(say.dataset.say || say.dataset.text, voice()); return; }

  const tab = e.target.closest('[data-view]');
  if (tab) return goView(tab.dataset.view);

  const go = e.target.closest('[data-go]');
  if (go) {
    if (state.quiz) return;
    return goView(go.dataset.go);
  }

  const hs = e.target.closest('[data-hs]');
  if (hs) {
    const h = state.view.hotspots.find((x) => x.id === hs.dataset.hs);
    if (!h) return;
    return state.quiz ? answer(h) : openCard(h);
  }

  const act = e.target.closest('[data-act]');
  if (!act) return;
  const a = act.dataset.act;
  if (a === 'close') { closeCard(); state.selected = null; renderStage(); }
  else if (a === 'save') toggleSave(act.dataset.key);
  else if (a === 'hints') {
    state.hints = !state.hints;
    act.setAttribute('aria-pressed', String(state.hints));
    act.classList.toggle('on', state.hints);
    stage.classList.toggle('hints', state.hints);
  } else if (a === 'quiz') startQuiz();
  else if (a === 'endQuiz') endQuiz(false);
  else if (a === 'closeQuiz') quizBar.hidden = true;
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !card.hidden) { closeCard(); state.selected = null; renderStage(); }
});

// ---------- 启动 ----------

goView(location.hash.slice(1) || place.start, { push: false });
api('GET', `/api/explore/${place.id}/saved`).then((r) => { state.saved = new Set(r.saved); renderStage(); }).catch(() => {});
if (new URLSearchParams(location.search).get('edit') === '1') {
  import('./explore-editor.mjs').then((m) => m.startEditor({ root, place, getView: () => state.view, rerender: renderStage }));
}
