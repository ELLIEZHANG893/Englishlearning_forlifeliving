// 场景课页面交互：点读、整段播放、角色扮演、收藏句子
import { api, speak, speakAsync, stopSpeaking, sleep, toast } from './js/util.js';

const root = document.getElementById('scene');
const sceneId = root.dataset.id;
const voice = () => localStorage.getItem('voice') || 'us';
const $ = (sel) => root.querySelector(sel);
const $$ = (sel) => [...root.querySelectorAll(sel)];

let roleplay = false;
let playing = false;

// ---------- 点读 ----------
root.addEventListener('click', (e) => {
  const bubble = e.target.closest('.bubble');
  if (bubble) {
    bubble.classList.add('revealed');
    if (!playing) speak(bubble.dataset.text, voice());
    return;
  }
  const sp = e.target.closest('.speak');
  if (sp) speak(sp.dataset.text, voice());
});

// ---------- 工具栏 ----------
const actions = {
  play: async (btn) => {
    if (playing) return stop(btn);
    playing = true;
    btn.textContent = '■ 停止';
    for (const b of $$('.bubble')) {
      if (!playing) break;
      $$('.bubble.playing').forEach((x) => x.classList.remove('playing'));
      b.classList.add('playing');
      b.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      if (roleplay && b.dataset.role === 'B' && !b.classList.contains('revealed')) {
        // 给学习者留出开口的时间，按句子长短估算
        const words = b.dataset.text.split(/\s+/).length;
        await sleep(1500 + words * 450);
        if (!playing) break;
        b.classList.add('revealed');
      }
      const ok = await speakAsync(b.dataset.text, voice());
      if (!ok || !playing) break;
      await sleep(350);
    }
    stop(btn);
  },
  roleplay: (btn) => {
    roleplay = !roleplay;
    btn.setAttribute('aria-pressed', String(roleplay));
    btn.classList.toggle('on', roleplay);
    root.classList.toggle('roleplay', roleplay);
    $('.roleplay-hint').hidden = !roleplay;
    $$('.bubble').forEach((b) => b.classList.remove('revealed'));
  },
  zh: (btn) => {
    const on = btn.getAttribute('aria-pressed') !== 'true';
    btn.setAttribute('aria-pressed', String(on));
    btn.classList.toggle('on', on);
    root.classList.toggle('hide-zh', !on);
  },
  saveAll: async () => {
    try {
      const r = await api('POST', `/api/scenes/${sceneId}/phrases`, { index: 'all' });
      markSaved(r.saved);
      toast(r.added ? `收藏了 ${r.added} 句，明天开始复习` : '都已经收藏过啦');
    } catch (e) { toast(e.message); }
  }
};

function stop(btn) {
  playing = false;
  stopSpeaking();
  btn.textContent = '▶ 播放对话';
  $$('.bubble.playing').forEach((x) => x.classList.remove('playing'));
}

root.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-act]');
  if (btn && actions[btn.dataset.act]) actions[btn.dataset.act](btn);
});
$('[data-act="zh"]').classList.add('on');

// ---------- 收藏 ----------
function markSaved(saved) {
  const set = new Set(saved);
  $$('.phrase').forEach((el) => {
    const on = set.has(Number(el.dataset.index));
    const star = el.querySelector('.star');
    star.textContent = on ? '★' : '☆';
    star.classList.toggle('on', on);
    star.setAttribute('aria-pressed', String(on));
    star.setAttribute('aria-label', on ? '取消收藏' : '收藏这句');
  });
  $('.review-link').hidden = !saved.length;
}

root.addEventListener('click', async (e) => {
  const star = e.target.closest('.star');
  if (!star) return;
  const index = Number(star.dataset.save);
  const on = star.classList.contains('on');
  try {
    const r = on
      ? await api('DELETE', `/api/scenes/${sceneId}/phrases/${index}`)
      : await api('POST', `/api/scenes/${sceneId}/phrases`, { index });
    markSaved(r.saved);
    if (!on) toast('已收藏，明天开始复习');
  } catch (err) { toast(err.message); }
});

api('GET', `/api/scenes/${sceneId}/saved`).then((r) => markSaved(r.saved)).catch(() => {});
