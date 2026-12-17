// 通用小工具：接口调用、转义、提示、发音、图片压缩

export class ApiError extends Error {
  constructor(code, message, body) { super(message); this.code = code; this.body = body; }
}

export async function api(method, url, body, opts = {}) {
  const headers = { 'X-App': '1' };
  let payload = body;
  if (body !== undefined && !(body instanceof Blob)) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  } else if (body instanceof Blob) {
    headers['Content-Type'] = body.type || 'application/octet-stream';
  }
  let res;
  try {
    res = await fetch(url, { method, headers, body: payload, credentials: 'same-origin', signal: opts.signal });
  } catch (e) {
    if (e.name === 'AbortError') throw new ApiError('ABORTED', '已取消');
    throw new ApiError('NETWORK', '网络不太好，请稍后再试');
  }
  let json = null;
  try { json = await res.json(); } catch (e) { /* 非 JSON */ }
  if (!json || !json.ok) throw new ApiError((json && json.code) || 'SERVER_ERROR', (json && json.message) || '服务器开小差了，请稍后再试', json);
  return json.data;
}

export const get = (url) => api('GET', url);
export const post = (url, body) => api('POST', url, body === undefined ? {} : body);

export function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function qs(obj) {
  const p = new URLSearchParams();
  Object.entries(obj).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== '') p.set(k, v); });
  const s = p.toString();
  return s ? `?${s}` : '';
}

let toastTimer = null;
export function toast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 2200);
}

// 发音：先用有道词典公开发音（type=1 英音，type=2 美音），加载失败时用浏览器自带的语音合成
let audioEl = null;
export function speak(text, voice = 'us') {
  if (!text) return;
  const fallback = () => {
    if (!('speechSynthesis' in window)) return toast('发音加载失败');
    const u = new SpeechSynthesisUtterance(text);
    u.lang = voice === 'uk' ? 'en-GB' : 'en-US';
    u.rate = 0.9;
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
  };
  try {
    if (audioEl) audioEl.pause();
    audioEl = new Audio(`https://dict.youdao.com/dictvoice?audio=${encodeURIComponent(text)}&type=${voice === 'uk' ? 1 : 2}`);
    audioEl.onerror = fallback;
    const p = audioEl.play();
    if (p && p.catch) p.catch(fallback);
  } catch (e) {
    fallback();
  }
}

// 播完再返回，用于连续播放整段对话。stop() 可以打断
let playToken = 0;
export function stopSpeaking() {
  playToken++;
  if (audioEl) audioEl.pause();
  if ('speechSynthesis' in window) speechSynthesis.cancel();
}
export function speakAsync(text, voice = 'us') {
  const token = ++playToken;
  return new Promise((resolve) => {
    let done = false;
    const finish = () => { if (!done) { done = true; resolve(token === playToken); } };
    const fallback = () => {
      if (token !== playToken || !('speechSynthesis' in window)) return finish();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = voice === 'uk' ? 'en-GB' : 'en-US';
      u.rate = 0.9;
      u.onend = finish;
      u.onerror = finish;
      speechSynthesis.cancel();
      speechSynthesis.speak(u);
    };
    if (audioEl) audioEl.pause();
    audioEl = new Audio(`https://dict.youdao.com/dictvoice?audio=${encodeURIComponent(text)}&type=${voice === 'uk' ? 1 : 2}`);
    audioEl.onended = finish;
    audioEl.onpause = () => { if (token !== playToken) finish(); };
    audioEl.onerror = fallback;
    const p = audioEl.play();
    if (p && p.catch) p.catch(fallback);
    // 保险：发音服务没反应时最多等 12 秒
    setTimeout(finish, 12000);
  });
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 压缩到长边不超过 1280 的 JPEG，减少上传时间和模型费用；同时拿到宽高
export async function compressImage(file, maxSide = 1280, quality = 0.8) {
  let bitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch (e) {
    bitmap = await new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('这张图片打不开，换一张试试'));
      img.src = URL.createObjectURL(file);
    });
  }
  const w0 = bitmap.width;
  const h0 = bitmap.height;
  const scale = Math.min(1, maxSide / Math.max(w0, h0));
  const w = Math.round(w0 * scale);
  const h = Math.round(h0 * scale);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(bitmap, 0, 0, w, h);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
  if (!blob) throw new Error('图片处理失败，换一张试试');
  return { blob, width: w, height: h };
}

export function fmtDate(ms) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function lightbox(src) {
  const el = document.createElement('div');
  el.className = 'lightbox';
  el.innerHTML = `<img src="${esc(src)}" alt="">`;
  el.addEventListener('click', () => el.remove());
  document.body.appendChild(el);
}
