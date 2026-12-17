// 随手拍英语 网页版前端：hash 路由的单页应用，不需要构建
import { api, get, post, esc, qs, toast, speak, compressImage, fmtDate, lightbox, ApiError } from './js/util.js';
import { drawPoster } from './js/poster.js';

// 与 cloudfunctions/api/lib/constants.js 保持一致
const CATEGORIES = ['厨具', '餐具', '食材调料', '家电', '清洁用品', '洗护用品', '家具', '家居用品', '文具', '衣物配饰', '数码产品', '其他'];
const PLACES = ['厨房', '餐厅', '客厅', '卧室', '浴室', '超市', '办公室', '户外', '其他'];
const LOW_CONFIDENCE = 0.6;
const ICONS = {
  厨具: '🍳', 餐具: '🥢', 食材调料: '🧂', 家电: '🔌', 清洁用品: '🧽', 洗护用品: '🧴',
  家具: '🛋️', 家居用品: '🏠', 文具: '✏️', 衣物配饰: '👕', 数码产品: '📱',
  厨房: '🍳', 餐厅: '🍽️', 客厅: '🛋️', 卧室: '🛏️', 浴室: '🛁', 超市: '🛒', 办公室: '💼', 户外: '🌳', 其他: '📦'
};

const view = document.getElementById('view');
// 每次切换页面都中止上一页还没返回的请求，避免慢请求把新页面覆盖掉
let pageCtl = new AbortController();
const pget = (url) => api('GET', url, undefined, { signal: pageCtl.signal });
const ppost = (url, body) => api('POST', url, body === undefined ? {} : body, { signal: pageCtl.signal });
const state = { voice: localStorage.getItem('voice') || 'us' };
let renderSeq = 0;

function setTitle(t, tab) {
  document.getElementById('top-title').textContent = t || '';
  document.title = t ? `${t} · 随手拍英语` : '随手拍英语 · 拍一下就知道英文怎么说';
  document.querySelectorAll('.tabbar a').forEach((a) => a.classList.toggle('on', a.dataset.tab === tab));
}

function render(html) {
  view.innerHTML = html;
  window.scrollTo(0, 0);
}

// 事件委托：data-act="名字" 的元素被点击时调用 handlers[名字]
let handlers = {};
view.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (!el || !view.contains(el)) return;
  const fn = handlers[el.dataset.act];
  if (fn) { e.preventDefault(); fn(el, e); }
});
view.addEventListener('change', (e) => {
  const el = e.target.closest('[data-change]');
  const fn = el && handlers[el.dataset.change];
  if (fn) fn(el, e);
});

function showError(e, retry = true) {
  if (e instanceof ApiError && e.code === 'NO_ACCOUNT') {
    render(`<div class="empty"><div class="big">📷</div><p>还没有学习记录</p><p class="muted">先拍一个身边的东西试试吧</p>
      <a class="btn btn-primary btn-block" href="#/">去拍一个</a>
      <a class="btn btn-plain btn-block" href="#/me">换设备了？用登录码找回</a></div>`);
    return;
  }
  render(`<div class="empty"><p>${esc(e.message || '出错了')}</p>${retry ? '<button class="btn btn-ghost btn-block" data-act="reload">重试</button>' : ''}<a class="btn btn-plain btn-block" href="#/">回首页</a></div>`);
  handlers = { reload: () => route() };
}

// ---------- 拍照 / 选图 ----------

const camInput = document.getElementById('file-camera');
const albumInput = document.getElementById('file-album');
[camInput, albumInput].forEach((input) => input.addEventListener('change', () => {
  const file = input.files && input.files[0];
  input.value = '';
  if (file) recognizeFile(file);
}));

async function recognizeFile(file) {
  const seq = ++renderSeq;
  setTitle('识别中', 'home');
  const preview = URL.createObjectURL(file);
  render(`<div class="busy"><img src="${esc(preview)}" alt=""><div class="spinner"></div><p>正在看你拍的是什么…</p><p class="muted">一般几秒钟</p></div>`);
  try {
    const { blob, width, height } = await compressImage(file);
    const r = await api('POST', `/api/recognize${qs({ w: width, h: height })}`, blob);
    if (seq !== renderSeq) return;
    location.hash = `#/result/${r.recognitionId}`;
  } catch (e) {
    if (seq !== renderSeq) return;
    toast(e.message || '识别失败，请稍后再试');
    route();
  } finally {
    URL.revokeObjectURL(preview);
  }
}

// ---------- 首页 ----------

async function home() {
  setTitle('', 'home');
  const [p, sc, ex] = await Promise.all([pget('/api/profile'), pget('/api/scenes').catch(() => ({ list: [] })), pget('/api/explore').catch(() => ({ list: [] }))]);
  state.voice = p.voice || state.voice;
  const s = p.stats;
  const sceneStrip = sc.list.length ? `
    <div class="row between"><h2 class="section-title">生活场景，开口就会说</h2><a class="link" href="/scenes" style="font-size:14px">全部 ${sc.list.length} 个 ›</a></div>
    <div class="scene-strip">${ex.list.map((x) => `
      <a class="card explore-card" href="/explore/${esc(x.id)}"><div class="scene-icon">${esc(x.icon)}</div><div class="scene-title">${esc(x.title)} <span class="tag">可探索</span></div><div class="muted">点图学 ${x.wordCount} 个词</div></a>`).join('')}${sc.list.slice(0, 8).map((x) => `
      <a class="card" href="/scenes/${esc(x.id)}"><div class="scene-icon">${esc(x.icon)}</div><div class="scene-title">${esc(x.title)}</div><div class="muted">${x.phraseCount} 个必会句</div></a>`).join('')}
    </div>` : '';
  const hasStudy = p.loggedIn && (s.cardCount || s.phraseCount);
  const quota = p.quota;
  const recent = p.recent.map((c) => `
    <a class="recent-item" href="#/word/${esc(c.cardId)}">
      <img src="${esc(c.photoUrl)}" alt="" loading="lazy">
      <div class="recent-en">${esc(c.en)}</div>
      <div class="muted">${esc(c.zh)}</div>
    </a>`).join('');
  render(`
    <section class="hero">
      <h1>看到不会说的东西？</h1>
      <p>拍一下，马上知道英文怎么说、怎么用</p>
      <button class="snap" data-act="camera" ${quota.canRecognize ? '' : 'disabled'}>
        <span class="snap-icon" aria-hidden="true">📷</span><span>拍一拍</span>
      </button>
      <button class="album" data-act="album" ${quota.canRecognize ? '' : 'disabled'}>或者从相册选一张</button>
      <div class="quota">${quota.canRecognize
        ? `今日剩余 <span class="num">${quota.freeLeft}</span> 次${quota.points > 0 ? ` · 点数 <span class="num">${quota.points}</span>` : ''}`
        : '今日免费次数已用完，明天再来吧'}</div>
    </section>
    ${hasStudy ? `
    <section class="card">
      <a class="stats" href="#/decks">
        <div><div class="stat-num">${s.cardCount}</div><div class="muted">单词</div></div>
        <div><div class="stat-num">${s.phraseCount}</div><div class="muted">句子</div></div>
        <div><div class="stat-num">${s.masteredCount}</div><div class="muted">已掌握</div></div>
        <div><div class="stat-num">${s.streak}</div><div class="muted">连续天数</div></div>
      </a>
      ${s.dueCount ? `<a class="btn btn-primary btn-block" href="#/review">复习今天的 ${s.dueCount} 项</a>` : '<p class="muted center" style="margin-top:10px">今天的复习都完成啦</p>'}
    </section>
    ${sceneStrip}
    ${recent ? `<h2 class="section-title">最近拍过</h2><div class="recent">${recent}</div>` : ''}` : `
    ${sceneStrip}
    <section class="card how">
      <div class="how-item"><span class="how-icon">📷</span><div><b>拍一下</b><span class="muted">锅碗瓢盆、米面粮油，看到不会说的就拍</span></div></div>
      <div class="how-item"><span class="how-icon">🗣️</span><div><b>马上会说</b><span class="muted">发音、生活例句、常用搭配、易混词、英美差异</span></div></div>
      <div class="how-item"><span class="how-icon">🗂️</span><div><b>自动归类</b><span class="muted">按物品类别或拍摄地点收进卡包</span></div></div>
      <div class="how-item"><span class="how-icon">🔁</span><div><b>按时复习</b><span class="muted">按记忆曲线安排复习，真的记住</span></div></div>
    </section>
    <p class="center muted">不用注册，拍第一张就开始。<a class="link" href="#/me">已有登录码？</a></p>`}
    <footer class="site">照片只用来识别物品，不会公开，除非你主动分享 · <a href="/privacy.html">隐私说明</a></footer>`);
  handlers = {
    camera: () => camInput.click(),
    album: () => albumInput.click()
  };
}

// ---------- 识别结果 ----------

async function result(recognitionId) {
  setTitle('选要学的', 'home');
  const rec = await pget(`/api/recognitions/${encodeURIComponent(recognitionId)}`);
  const objs = rec.objects.map((o, i) => ({
    ...o,
    chosenEn: o.en,
    selected: rec.objects.length === 1 || i === 0,
    lowConfidence: o.confidence < LOW_CONFIDENCE,
    options: [{ en: o.en, zh: o.zh }].concat(o.alternatives || [])
  }));
  let saving = false;

  const draw = () => {
    const count = objs.filter((o) => o.selected).length;
    const boxes = objs.map((o, i) => (o.bbox ? `
      <button class="box ${o.selected ? 'on' : ''}" data-act="toggle" data-i="${i}" aria-label="${esc(o.chosenEn)}"
        style="left:${o.bbox[0] * 100}%;top:${o.bbox[1] * 100}%;width:${o.bbox[2] * 100}%;height:${o.bbox[3] * 100}%">
        <span class="box-label${o.bbox[1] < 0.07 ? ' inside' : ''}">${esc(o.chosenEn)}</span></button>` : '')).join('');
    const list = objs.map((o, i) => `
      <div class="card obj ${o.selected ? 'on' : ''}" data-act="toggle" data-i="${i}" role="button" tabindex="0">
        <div class="row between">
          <div><span class="obj-en">${esc(o.chosenEn)}</span> <span class="muted">${esc(o.options.find((x) => x.en === o.chosenEn).zh)}</span></div>
          <div class="row">${o.learnedCardId ? '<span class="tag">学过啦</span>' : ''}<span class="check ${o.selected ? 'on' : ''}">${o.selected ? '✓' : ''}</span></div>
        </div>
        ${o.lowConfidence && o.options.length > 1 ? `
        <div class="options">
          <div class="muted">不太确定，你拍的可能是：</div>
          <div class="row wrap">${o.options.map((op) => `<button class="option ${o.chosenEn === op.en ? 'on' : ''}" data-act="choose" data-i="${i}" data-en="${esc(op.en)}">${esc(op.en)} ${esc(op.zh)}</button>`).join('')}</div>
        </div>` : ''}
      </div>`).join('');
    render(`
      <div class="photo-wrap"><img src="${esc(rec.photoUrl)}" alt="">${boxes}</div>
      <p class="muted center" style="margin-bottom:10px">${objs.length > 1 ? `找到 ${objs.length} 个物品，点选你想学的` : '确认一下是不是这个'} · 拍摄地点：${esc(rec.place)}</p>
      ${list}
      <button class="btn btn-primary btn-block" data-act="save" ${saving || !count ? 'disabled' : ''}>${saving ? '正在生成单词卡…' : `学这 ${count} 个`}</button>
      <p class="muted center" style="margin-top:8px">一张照片只算 1 次识别，学过的词不扣次数</p>`);
  };

  handlers = {
    toggle: (el, e) => {
      if (saving || e.target.closest('[data-act="choose"]')) return;
      const o = objs[Number(el.dataset.i)];
      o.selected = !o.selected;
      draw();
    },
    choose: (el) => {
      if (saving) return;
      const o = objs[Number(el.dataset.i)];
      o.chosenEn = el.dataset.en;
      o.selected = true;
      draw();
    },
    save: async () => {
      const picked = objs.map((o, i) => ({ o, i })).filter((x) => x.o.selected);
      if (!picked.length || saving) return;
      // 只选了一个已经学过的词：直接打开原卡片
      if (picked.length === 1 && picked[0].o.learnedCardId && picked[0].o.chosenEn === picked[0].o.en) {
        location.hash = `#/word/${picked[0].o.learnedCardId}`;
        return;
      }
      saving = true;
      draw();
      try {
        const r = await post(`/api/recognitions/${encodeURIComponent(recognitionId)}/save`, {
          selections: picked.map(({ o, i }) => ({ index: i, en: o.chosenEn }))
        });
        if (r.cards.length === 1) {
          if (r.cards[0].isNew) toast(`已存入卡包`);
          location.hash = `#/word/${r.cards[0].cardId}`;
          return;
        }
        render(`<h2 class="section-title">已存入卡包</h2>
          ${r.cards.map((c) => `<a class="card row between" href="#/word/${esc(c.cardId)}"><span><span class="obj-en">${esc(c.en)}</span> ${c.isNew ? '' : '<span class="tag">学过啦</span>'}</span><span class="muted">查看 ›</span></a>`).join('')}
          <a class="btn btn-ghost btn-block" href="#/">再拍一个</a>`);
      } catch (e) {
        saving = false;
        draw();
        toast(e.message);
      }
    }
  };
  draw();
}

// ---------- 单词卡 ----------

async function word(cardId) {
  setTitle('单词卡', 'decks');
  const [{ card, voice }, deckRes] = await Promise.all([
    pget(`/api/cards/${encodeURIComponent(cardId)}`),
    pget('/api/decks?mode=category')
  ]);
  state.voice = voice || state.voice;
  const custom = deckRes.custom;
  const d = card.detail;
  setTitle(card.en, 'decks');

  const draw = () => {
    const ph = d.phonetic || {};
    render(`
      <section class="card word-head">
        <img class="thumb" src="${esc(card.photoUrl)}" alt="" data-act="photo">
        <div class="head-main">
          <button class="en" data-act="say" data-text="${esc(card.en)}">${esc(card.en)} <span class="speaker" aria-hidden="true">🔊</span></button>
          <div class="phonetic">${esc(state.voice === 'uk' ? ph.uk : ph.us)}</div>
          <div class="zh">${esc(card.zh)}</div>
          <div class="voice" role="group" aria-label="发音">
            <button class="${state.voice === 'us' ? 'on' : ''}" data-act="voice" data-v="us">美音</button>
            <button class="${state.voice === 'uk' ? 'on' : ''}" data-act="voice" data-v="uk">英音</button>
          </div>
        </div>
      </section>
      <section class="card">
        <h2 class="section-title">生活里这么说</h2>
        ${d.examples.map((ex) => `<button class="example" data-act="say" data-text="${esc(ex.en)}"><span class="ex-en">${esc(ex.en)} <span class="speaker-sm" aria-hidden="true">🔊</span></span><span class="muted">${esc(ex.zh)}</span></button>`).join('')}
      </section>
      ${d.collocations && d.collocations.length ? `<section class="card"><h2 class="section-title">常用搭配</h2>
        ${d.collocations.map((c) => `<button class="colloc" data-act="say" data-text="${esc(c.en)}"><span class="colloc-en">${esc(c.en)}</span><span class="muted">${esc(c.zh)}</span></button>`).join('')}</section>` : ''}
      ${d.confusables ? `<section class="card"><h2 class="section-title">别搞混</h2>
        <div>${d.confusables.words.map((w) => `<button class="tag" data-act="say" data-text="${esc(w)}">${esc(w)}</button>`).join('')}</div>
        <p class="explain">${esc(d.confusables.explanation)}</p></section>` : ''}
      ${d.usUk ? `<section class="card"><h2 class="section-title">美式 vs 英式</h2>
        <div class="usuk"><button data-act="say" data-text="${esc(d.usUk.us)}" data-v="us"><div class="muted">美式</div><div class="usuk-word">${esc(d.usUk.us)}</div></button>
        <button data-act="say" data-text="${esc(d.usUk.uk)}" data-v="uk"><div class="muted">英式</div><div class="usuk-word">${esc(d.usUk.uk)}</div></button></div>
        ${d.usUk.note ? `<p class="explain">${esc(d.usUk.note)}</p>` : ''}</section>` : ''}
      <section class="card">
        <h2 class="section-title">所在卡包</h2>
        <label class="line"><span>物品类别</span><select data-change="category">${CATEGORIES.map((c) => `<option ${c === card.category ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label>
        <label class="line"><span>拍摄地点</span><select data-change="place">${PLACES.map((c) => `<option ${c === card.place ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label>
        <div class="line" style="display:block">
          <div class="row between"><span>我的卡包</span><button class="link" data-act="newDeck">＋ 新建</button></div>
          ${custom.length ? `<div class="row wrap" style="margin-top:6px">${custom.map((dk) => `<button class="option ${card.deckIds.includes(dk.deckId) ? 'on' : ''}" data-act="deck" data-id="${esc(dk.deckId)}">${esc(dk.name)}</button>`).join('')}</div>`
            : '<p class="muted">可以建个自己的卡包，比如"出国前要会的"</p>'}
        </div>
        <p class="muted" style="margin-top:8px">${fmtDate(card.createdAt)} 加入${card.encounterCount > 1 ? ` · 拍到过 ${card.encounterCount} 次` : ''}${card.review.mastered ? ' · <span class="mastered">已掌握</span>' : ''}</p>
      </section>
      <div class="actions">
        <button class="btn btn-ghost" data-act="share">分享链接</button>
        <a class="btn btn-ghost" href="#/poster/${esc(card.cardId)}">分享图</a>
        <button class="btn btn-danger" data-act="del">删除</button>
      </div>
      ${card.shared ? '<p class="muted center" style="margin-top:10px">这张卡片已公开分享 · <button class="link" data-act="unshare">取消分享</button></p>' : ''}`);
  };

  const patch = async (body, okMsg) => {
    try {
      await api('PATCH', `/api/cards/${encodeURIComponent(card.cardId)}`, body);
      if (okMsg) toast(okMsg);
    } catch (e) { toast(e.message); }
  };

  handlers = {
    say: (el) => speak(el.dataset.text, el.dataset.v || state.voice),
    photo: () => lightbox(card.photoUrl),
    voice: async (el) => {
      state.voice = el.dataset.v;
      localStorage.setItem('voice', state.voice);
      draw();
      speak(card.en, state.voice);
      api('PUT', '/api/settings/voice', { voice: state.voice }).catch(() => {});
    },
    category: (el) => { card.category = el.value; patch({ category: el.value }, `已移到【${el.value}】`); },
    place: (el) => { card.place = el.value; patch({ place: el.value }, `地点改为【${el.value}】`); },
    deck: async (el) => {
      const id = el.dataset.id;
      card.deckIds = card.deckIds.includes(id) ? card.deckIds.filter((x) => x !== id) : card.deckIds.concat(id);
      draw();
      await patch({ deckIds: card.deckIds });
    },
    newDeck: async () => {
      const name = prompt('新卡包的名字（1～20 个字）');
      if (!name) return;
      try {
        const dk = await post('/api/decks', { name });
        custom.push({ deckId: dk.deckId, name: dk.name, count: 0 });
        card.deckIds = card.deckIds.concat(dk.deckId);
        draw();
        await patch({ deckIds: card.deckIds }, `已放进【${dk.name}】`);
      } catch (e) { toast(e.message); }
    },
    share: async () => {
      try {
        const r = await post(`/api/cards/${encodeURIComponent(card.cardId)}/share`);
        card.shared = true;
        draw();
        await shareLink(r.url, `${card.en}（${card.zh}）用英语怎么说`);
      } catch (e) { toast(e.message); }
    },
    unshare: async () => {
      try {
        await api('DELETE', `/api/cards/${encodeURIComponent(card.cardId)}/share`);
        card.shared = false;
        draw();
        toast('已取消分享，链接打不开了');
      } catch (e) { toast(e.message); }
    },
    del: async () => {
      if (!confirm(`删除「${card.en}」这张卡片？删除后不能恢复`)) return;
      try {
        await api('DELETE', `/api/cards/${encodeURIComponent(card.cardId)}`);
        toast('已删除');
        history.length > 1 ? history.back() : (location.hash = '#/decks');
      } catch (e) { toast(e.message); }
    }
  };
  draw();
}

async function shareLink(url, title) {
  if (navigator.share) {
    try { await navigator.share({ title, url }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  try {
    await navigator.clipboard.writeText(url);
    toast('链接已复制，发给朋友吧');
  } catch (e) {
    prompt('复制这个链接发给朋友', url);
  }
}

// ---------- 分享图 ----------

async function poster(cardId) {
  setTitle('分享图', 'decks');
  const r = await ppost(`/api/cards/${encodeURIComponent(cardId)}/share`);
  const canvas = document.createElement('canvas');
  await drawPoster(canvas, { card: r.card, siteUrl: r.url });
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  const url = URL.createObjectURL(blob);
  const file = new File([blob], `${r.card.en.replace(/\s+/g, '-')}.png`, { type: 'image/png' });
  const canShareFile = !!(navigator.canShare && navigator.canShare({ files: [file] }));
  render(`
    <img class="poster-preview" src="${url}" alt="分享图">
    <p class="muted center" style="margin-top:8px">手机上也可以长按图片保存</p>
    ${canShareFile ? '<button class="btn btn-primary btn-block" data-act="shareFile">分享图片</button>' : ''}
    <a class="btn ${canShareFile ? 'btn-ghost' : 'btn-primary'} btn-block" href="${url}" download="${esc(file.name)}">保存图片</a>
    <button class="btn btn-plain btn-block" data-act="copy">复制卡片链接</button>
    <p class="muted center share-url" style="margin-top:8px">${esc(r.url)}</p>`);
  handlers = {
    shareFile: async () => {
      try { await navigator.share({ files: [file], title: r.card.en }); } catch (e) { /* 用户取消 */ }
    },
    copy: () => shareLink(r.url, r.card.en)
  };
}

// ---------- 卡包 ----------

async function decks() {
  setTitle('卡包', 'decks');
  const mode = localStorage.getItem('deckMode') || 'category';
  const r = await pget(`/api/decks${qs({ mode })}`);
  render(`
    <div class="seg" role="tablist">
      <button class="${mode === 'category' ? 'on' : ''}" data-act="mode" data-mode="category">按物品类别</button>
      <button class="${mode === 'place' ? 'on' : ''}" data-act="mode" data-mode="place">按拍摄地点</button>
    </div>
    ${r.system.length ? `<div class="grid">${r.system.map((dk) => `
      <a class="deck" href="#/deck${qs({ mode, name: dk.name })}">
        <div class="deck-icon">${ICONS[dk.name] || '📦'}</div>
        <div class="deck-name">${esc(dk.name)}</div>
        <div class="muted">${dk.count} 个词${dk.due ? `<span class="due"> · ${dk.due} 待复习</span>` : ''}</div>
      </a>`).join('')}</div>` : `<div class="empty"><p>还没有拍过单词</p><a class="btn btn-ghost" href="#/">去拍第一个</a></div>`}
    <a class="card row between" href="#/phrases"><span>💬 收藏的句子</span><span class="muted">场景课里收藏的 ›</span></a>
    <div class="row between"><h2 class="section-title">我的卡包</h2><button class="link" data-act="newDeck">＋ 新建</button></div>
    ${r.custom.map((dk) => `<a class="card row between" href="#/deck${qs({ deckId: dk.deckId, name: dk.name })}"><span>${esc(dk.name)}</span><span class="muted">${dk.count} 个词 ›</span></a>`).join('')
      || '<p class="muted">可以把卡片放进自己建的卡包，比如"出国前要会的"</p>'}
    ${r.system.length ? `<a class="btn btn-plain btn-block" href="#/deck">看全部单词</a>` : ''}`);
  handlers = {
    mode: (el) => { localStorage.setItem('deckMode', el.dataset.mode); decks().catch(showError); },
    newDeck: async () => {
      const name = prompt('新卡包的名字（1～20 个字）');
      if (!name) return;
      try { await post('/api/decks', { name }); decks().catch(showError); } catch (e) { toast(e.message); }
    }
  };
}

async function deck(query) {
  const filter = { mode: query.get('mode') || '', name: query.get('name') || '', deckId: query.get('deckId') || '' };
  const title = filter.name || '全部单词';
  setTitle(title, 'decks');
  let sort = 'new';
  let list = [];
  let hasMore = false;

  const load = async (reset) => {
    const r = await pget(`/api/cards${qs(Object.assign({}, filter, { sort, skip: reset ? 0 : list.length }))}`);
    list = reset ? r.list : list.concat(r.list);
    hasMore = r.hasMore;
    draw();
  };
  const draw = () => {
    const due = list.filter((c) => c.review.nextReviewAt <= Date.now()).length;
    render(`
      <div class="row between" style="margin-bottom:10px">
        <h1 style="font-size:20px">${ICONS[filter.name] && !filter.deckId ? ICONS[filter.name] + ' ' : ''}${esc(title)}</h1>
        ${filter.deckId ? '<button class="link" data-act="delDeck">删除卡包</button>' : ''}
      </div>
      <div class="sorts">
        ${[['new', '最新加入'], ['old', '最早加入'], ['weak', '最不熟']].map(([k, t]) => `<button class="${sort === k ? 'on' : ''}" data-act="sort" data-k="${k}">${t}</button>`).join('')}
      </div>
      ${list.length ? list.map((c) => `
        <a class="card card-row" href="#/word/${esc(c.cardId)}">
          <img src="${esc(c.photoUrl)}" alt="" loading="lazy">
          <div class="grow"><div class="obj-en">${esc(c.en)}</div><div class="muted">${esc(c.phonetic.us || '')} ${esc(c.zh)}</div></div>
          ${c.review.mastered ? '<span class="mastered">已掌握</span>' : c.review.nextReviewAt <= Date.now() ? '<span class="tag">待复习</span>' : ''}
        </a>`).join('') : '<div class="empty">这个卡包里还没有单词</div>'}
      ${hasMore ? '<button class="btn btn-plain btn-block" data-act="more">加载更多</button>' : ''}
      ${due ? `<a class="btn btn-primary btn-block" href="#/review${qs(filter)}">复习这个卡包</a>` : ''}`);
  };
  handlers = {
    sort: (el) => { sort = el.dataset.k; load(true).catch((e) => toast(e.message)); },
    more: () => load(false).catch((e) => toast(e.message)),
    delDeck: async () => {
      if (!confirm(`删除卡包「${filter.name}」？卡片本身不会被删除`)) return;
      try { await api('DELETE', `/api/decks/${encodeURIComponent(filter.deckId)}`); location.hash = '#/decks'; } catch (e) { toast(e.message); }
    }
  };
  await load(true);
}

// ---------- 收藏的句子 ----------

async function phrases() {
  setTitle('收藏的句子', 'decks');
  const r = await pget('/api/phrases');
  const draw = () => {
    const due = r.list.filter((x) => x.review.due).length;
    render(`
      <h1 style="font-size:20px;margin-bottom:10px">💬 收藏的句子</h1>
      ${r.list.length ? r.list.map((x) => `
        <div class="card phrase" style="padding:12px 16px">
          <div class="phrase-main">
            <button class="ex-en" data-act="say" data-text="${esc(x.en)}" style="text-align:left">${esc(x.en)} <span class="speaker-sm" aria-hidden="true">🔊</span></button>
            <span class="muted" style="display:block">${esc(x.zh)}</span>
            <a class="muted" style="font-size:12px" href="${esc(x.sceneUrl)}">${esc(x.sceneIcon)} ${esc(x.sceneTitle)}</a>
            ${x.review.mastered ? ' <span class="mastered">已掌握</span>' : x.review.due ? ' <span class="tag">待复习</span>' : ''}
          </div>
          <button class="star on" data-act="del" data-id="${esc(x.phraseId)}" aria-label="取消收藏">★</button>
        </div>`).join('')
        : '<div class="empty"><p>还没有收藏句子</p><p class="muted">在场景课里点 ☆ 就能收藏</p></div>'}
      ${due ? `<a class="btn btn-primary btn-block" href="#/review?kind=phrases">复习 ${due} 句</a>` : ''}
      <a class="btn btn-ghost btn-block" href="/scenes">去场景课</a>`);
  };
  handlers = {
    say: (el) => speak(el.dataset.text, state.voice),
    del: async (el) => {
      try {
        await api('DELETE', `/api/phrases/${encodeURIComponent(el.dataset.id)}`);
        r.list = r.list.filter((x) => x.phraseId !== el.dataset.id);
        draw();
        toast('已取消收藏');
      } catch (e) { toast(e.message); }
    }
  };
  draw();
}

// ---------- 复习 ----------

async function review(query) {
  const filter = { mode: query.get('mode') || '', name: query.get('name') || '', deckId: query.get('deckId') || '', kind: query.get('kind') || '' };
  setTitle(filter.name ? `复习 · ${filter.name}` : filter.kind === 'phrases' ? '复习 · 句子' : '复习', 'review');
  const r = await pget(`/api/review${qs(filter)}`);
  state.voice = r.voice || state.voice;
  const queue = r.questions.slice();
  const total = queue.length;
  const stats = { reviewed: 0, remembered: 0 };
  let pos = 0;
  let finished = 0;
  let revealed = false;
  let picked = -1;

  if (!total) {
    render(`<div class="empty"><div class="big">🎉</div><p>现在没有要复习的内容</p><p class="muted">新拍的词、新收藏的句子第二天开始复习</p>
      <a class="btn btn-ghost btn-block" href="#/">再去拍几个</a><a class="btn btn-plain btn-block" href="/scenes">去学场景课</a></div>`);
    handlers = {};
    return;
  }

  const q = () => queue[pos];
  const say = () => speak(q().en, state.voice);
  const phon = (x) => esc(state.voice === 'uk' ? x.phonetic.uk : x.phonetic.us);

  const draw = () => {
    const x = q();
    let body = '';
    if (x.type === 'phrase') {
      body = `<section class="card center">
          <p class="muted">${x.retry ? '再看一遍' : `${esc(x.sceneTitle)} · 这句英文怎么说？`}</p>
          <div class="phrase-q">${esc(x.zh)}</div>
          ${revealed ? `<button class="answer" data-act="say"><div class="ex-en" style="font-size:20px;font-weight:600;margin-top:10px">${esc(x.en)} <span class="speaker">🔊</span></div>${x.note ? `<div class="note">${esc(x.note)}</div>` : ''}</button>` : '<p class="muted" style="margin-top:8px">先自己说出来，再看答案</p>'}
        </section>
        ${!revealed ? '<button class="btn btn-primary btn-block" data-act="reveal">看答案</button>'
          : x.retry ? '<button class="btn btn-primary btn-block" data-act="rate" data-g="again">下一个</button>'
            : `<div class="rates"><button class="rate rate-again" data-act="rate" data-g="again">忘了</button><button class="rate rate-hard" data-act="rate" data-g="hard">模糊</button><button class="rate rate-good" data-act="rate" data-g="good">记得</button></div>`}`;
    } else if (x.type === 'recall') {
      body = `<section class="card center">
          <p class="muted">${x.retry ? '再看一遍' : '看图，这个英文怎么说？'}</p>
          <img class="q-photo" src="${esc(x.photoUrl)}" alt="">
          ${revealed ? `<button class="answer" data-act="say"><div class="en">${esc(x.en)} <span class="speaker">🔊</span></div><div class="muted">${phon(x)}</div><div>${esc(x.zh)}</div></button>` : ''}
        </section>
        ${!revealed ? '<button class="btn btn-primary btn-block" data-act="reveal">看答案</button>'
          : x.retry ? '<button class="btn btn-primary btn-block" data-act="rate" data-g="again">下一个</button>'
            : `<div class="rates"><button class="rate rate-again" data-act="rate" data-g="again">忘了</button><button class="rate rate-hard" data-act="rate" data-g="hard">模糊</button><button class="rate rate-good" data-act="rate" data-g="good">记得</button></div>`}`;
    } else if (x.type === 'listen') {
      body = `<section class="card center">
          <p class="muted">听发音，选出对应的图</p>
          <button class="listen" data-act="say">🔊 再听一遍</button>
          ${revealed ? `<div class="answer"><div class="en">${esc(x.en)}</div><div>${esc(x.zh)}</div></div>` : ''}
        </section>
        <div class="opt-imgs">${x.options.map((o, i) => `<button class="opt-img ${revealed && i === x.answer ? 'right' : ''} ${revealed && i === picked && picked !== x.answer ? 'wrong' : ''}" data-act="pick" data-i="${i}"><img src="${esc(o.photoUrl)}" alt="选项 ${i + 1}"></button>`).join('')}</div>
        ${revealed ? '<button class="btn btn-primary btn-block" data-act="next">下一个</button>' : ''}`;
    } else {
      body = `<section class="card center">
          <p class="muted">这个用英文怎么说？</p>
          <div class="zh-big">${esc(x.zh)}</div>
          ${revealed ? `<div class="muted">${phon(x)}</div>` : ''}
        </section>
        ${x.options.map((o, i) => `<button class="opt-text ${revealed && i === x.answer ? 'right' : ''} ${revealed && i === picked && picked !== x.answer ? 'wrong' : ''}" data-act="pick" data-i="${i}">${esc(o.en)}</button>`).join('')}
        ${revealed ? '<button class="btn btn-primary btn-block" data-act="next">下一个</button>' : ''}`;
    }
    render(`<div class="progress"><div class="bar"><div class="bar-in" style="width:${(finished * 100) / total}%"></div></div><span class="muted">${finished}/${total}</span></div>${body}`);
  };

  const show = (p) => {
    pos = p;
    revealed = false;
    picked = -1;
    draw();
    if (q().type === 'listen') setTimeout(say, 300);
  };

  const finish = (grade) => {
    const x = q();
    if (!x.retry) {
      // 每个词只按第一次的结果排期；答错的词本轮末尾再看一遍，不重复计分
      post('/api/review', x.type === 'phrase' ? { phraseId: x.phraseId, grade } : { cardId: x.cardId, grade }).catch((e) => toast(e.message));
      stats.reviewed++;
      if (grade !== 'again') stats.remembered++;
      finished++;
      if (grade === 'again') queue.push(Object.assign({}, x, { type: x.type === 'phrase' ? 'phrase' : 'recall', retry: true }));
    }
    if (pos + 1 < queue.length) return show(pos + 1);
    render(`<div class="empty"><div class="big">👏</div><h2>复习完成</h2>
      <p class="muted">复习了 ${stats.reviewed} 项，记得 ${stats.remembered} 项</p>
      <p class="muted">忘了的明天会再出现</p>
      <a class="btn btn-ghost btn-block" href="#/">回首页</a></div>`);
    handlers = {};
  };

  handlers = {
    say,
    reveal: () => { revealed = true; draw(); say(); },
    rate: (el) => finish(el.dataset.g),
    pick: (el) => {
      if (revealed) return;
      picked = Number(el.dataset.i);
      revealed = true;
      draw();
      if (q().type === 'zh2en' || picked !== q().answer) say();
    },
    next: () => finish(picked === q().answer ? 'good' : 'again')
  };
  show(0);
}

// ---------- 我的 ----------

async function me() {
  setTitle('我的', 'me');
  const p = await pget('/api/profile');
  state.voice = p.voice || state.voice;
  let code = '';
  const draw = () => {
    render(`
      ${p.loggedIn ? `
      <section class="card">
        <div class="stats">
          <div><div class="stat-num">${p.stats.cardCount}</div><div class="muted">单词</div></div>
          <div><div class="stat-num">${p.stats.phraseCount}</div><div class="muted">句子</div></div>
          <div><div class="stat-num">${p.stats.masteredCount}</div><div class="muted">已掌握</div></div>
          <div><div class="stat-num">${p.stats.streak}</div><div class="muted">连续天数</div></div>
        </div>
        <p class="muted center" style="margin-top:10px">今日剩余识别 ${p.quota.freeLeft}/${p.quota.freeDaily} 次，每天 0 点（北京时间）重置</p>
      </section>
      <section class="card">
        <div class="line"><span>发音偏好</span>
          <div class="voice"><button class="${state.voice === 'us' ? 'on' : ''}" data-act="voice" data-v="us">美音</button><button class="${state.voice === 'uk' ? 'on' : ''}" data-act="voice" data-v="uk">英音</button></div>
        </div>
      </section>
      <section class="card">
        <h2 class="section-title">换设备 / 防丢失</h2>
        <p class="muted">不用注册，学习记录跟着这个浏览器走。清了浏览器数据或者换手机前，先生成登录码记下来，在新设备上输入就能找回。</p>
        ${code ? `<div class="code" style="margin-top:10px">${esc(code)}</div><p class="muted" style="margin-top:6px">只显示这一次，请截图或抄下来。不要发给别人，拿到它就能登录你的账号。</p>` : ''}
        <button class="btn btn-ghost btn-block" data-act="code">${code ? '重新生成（旧的作废）' : '生成登录码'}</button>
      </section>` : ''}
      <section class="card">
        <h2 class="section-title">${p.loggedIn ? '登录另一个账号' : '用登录码找回学习记录'}</h2>
        <input class="input" id="login-code" placeholder="XXXX-XXXX-XXXX-XXXX" autocomplete="off" autocapitalize="characters" spellcheck="false">
        <button class="btn btn-primary btn-block" data-act="login">登录</button>
        ${p.loggedIn ? '<p class="muted" style="margin-top:6px">切换前请先给当前账号生成登录码，不然就找不回来了</p>' : ''}
      </section>
      ${p.loggedIn ? `
      <section class="card">
        <button class="btn btn-plain btn-block" data-act="logout" style="margin-top:0">退出登录</button>
        <button class="btn btn-danger btn-block" data-act="delete">注销账号并删除所有数据</button>
      </section>` : ''}
      <footer class="site"><a href="/privacy.html">隐私说明</a> · 发音来自有道词典 · 内容由 AI 生成，仅供学习参考</footer>`);
  };
  handlers = {
    voice: (el) => {
      state.voice = el.dataset.v;
      localStorage.setItem('voice', state.voice);
      draw();
      speak('hello', state.voice);
      api('PUT', '/api/settings/voice', { voice: state.voice }).catch((e) => toast(e.message));
    },
    code: async () => {
      if (code && !confirm('重新生成后，旧的登录码就不能用了，继续？')) return;
      try { code = (await post('/api/account/login-code')).code; draw(); } catch (e) { toast(e.message); }
    },
    login: async () => {
      const v = document.getElementById('login-code').value.trim();
      if (!v) return toast('请输入登录码');
      try {
        await post('/api/account/login', { code: v });
        toast('登录成功');
        location.hash = '#/';
      } catch (e) { toast(e.message); }
    },
    logout: async () => {
      if (!confirm('退出后，没有登录码就找不回这个账号的学习记录了。确定退出？')) return;
      try { await post('/api/account/logout'); toast('已退出'); me().catch(showError); } catch (e) { toast(e.message); }
    },
    delete: async () => {
      if (!confirm('注销会永久删除你的所有单词卡、照片和复习记录，不能恢复。确定注销？')) return;
      if (prompt('请输入「注销」两个字确认') !== '注销') return toast('已取消');
      try { await api('DELETE', '/api/account'); toast('账号已注销'); location.hash = '#/'; } catch (e) { toast(e.message); }
    }
  };
  draw();
}

// ---------- 路由 ----------

const routes = [
  [/^\/$/, () => home()],
  [/^\/result\/([\w-]+)$/, (m) => result(m[1])],
  [/^\/word\/([\w-]+)$/, (m) => word(m[1])],
  [/^\/poster\/([\w-]+)$/, (m) => poster(m[1])],
  [/^\/decks$/, () => decks()],
  [/^\/deck$/, (m, query) => deck(query)],
  [/^\/review$/, (m, query) => review(query)],
  [/^\/phrases$/, () => phrases()],
  [/^\/me$/, () => me()]
];

async function route() {
  const seq = ++renderSeq;
  pageCtl.abort();
  pageCtl = new AbortController();
  const hash = location.hash.replace(/^#/, '') || '/';
  const [path, search] = hash.split('?');
  const query = new URLSearchParams(search || '');
  handlers = {};
  for (const [re, fn] of routes) {
    const m = path.match(re);
    if (!m) continue;
    view.innerHTML = '<div class="busy"><div class="spinner"></div></div>';
    try {
      await fn(m, query);
    } catch (e) {
      if (seq === renderSeq && e.code !== 'ABORTED') showError(e);
    }
    return;
  }
  location.hash = '#/';
}

window.addEventListener('hashchange', route);
route();
