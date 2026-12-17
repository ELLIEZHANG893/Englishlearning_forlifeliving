// HTTP 层：路由、Cookie 登录、静态文件、分享页。只用 Node 内置模块
const http = require('http');
const fs = require('fs');
const path = require('path');
const { AppError } = require('./api');
const { MAX_IMAGE_BYTES, MIME } = require('./photos');
const { renderSharePage, renderNotFound } = require('./share-page');
const { renderSceneList, renderScene, renderSitemap } = require('./scene-pages');
const { renderExplore } = require('./explore-page');

const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const COOKIE = 'sid';
const COOKIE_MAX_AGE = 2 * 365 * 24 * 3600;

const STATIC_TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json', '.webmanifest': 'application/manifest+json',
  '.txt': 'text/plain; charset=utf-8'
};

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'DENY',
  'Content-Security-Policy': [
    "default-src 'self'",
    "img-src 'self' data: blob:",
    "media-src 'self' https://dict.youdao.com",
    "style-src 'self' 'unsafe-inline'",
    "script-src 'self'",
    "connect-src 'self'",
    "frame-ancestors 'none'",
    "base-uri 'none'",
    "form-action 'self'"
  ].join('; ')
};

function parseCookies(header) {
  const out = {};
  String(header || '').split(';').forEach((p) => {
    const i = p.indexOf('=');
    if (i > 0) out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim());
  });
  return out;
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) {
        reject(new AppError('TOO_LARGE', '内容太大了', null, 413));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function readJson(req) {
  const buf = await readBody(req, 64 * 1024);
  if (!buf.length) return {};
  try {
    const v = JSON.parse(buf.toString('utf8'));
    return v && typeof v === 'object' ? v : {};
  } catch (e) {
    throw new AppError('BAD_REQUEST', '请求格式不对');
  }
}

function send(res, status, body, headers = {}) {
  const isBuf = Buffer.isBuffer(body);
  const data = isBuf || typeof body === 'string' ? body : JSON.stringify(body);
  res.writeHead(status, Object.assign({}, SECURITY_HEADERS, {
    'Content-Type': isBuf || typeof body === 'string' ? 'text/plain; charset=utf-8' : 'application/json; charset=utf-8'
  }, headers));
  res.end(data);
}

function createApp({ api, photos, scenes, places, options = {} }) {
  const trustProxy = !!options.trustProxy;
  const publicUrl = (options.publicUrl || '').replace(/\/+$/, '');

  const clientIp = (req) => {
    if (trustProxy) {
      const xff = String(req.headers['x-forwarded-for'] || '').split(',').map((s) => s.trim()).filter(Boolean);
      // 取最后一个：由我们自己的反向代理追加，客户端伪造不了
      if (xff.length) return xff[xff.length - 1];
    }
    return req.socket.remoteAddress || 'unknown';
  };
  const isHttps = (req) => !!req.socket.encrypted || (trustProxy && req.headers['x-forwarded-proto'] === 'https');
  const origin = (req) => publicUrl || `${isHttps(req) ? 'https' : 'http'}://${req.headers.host}`;

  function setSession(req, res, token) {
    const parts = [`${COOKIE}=${token}`, 'Path=/', 'HttpOnly', 'SameSite=Lax', `Max-Age=${COOKIE_MAX_AGE}`];
    if (isHttps(req) || options.secureCookie) parts.push('Secure');
    res.setHeader('Set-Cookie', parts.join('; '));
  }
  function clearSession(res) {
    res.setHeader('Set-Cookie', `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
  }

  // 路由表：[方法, 路径正则, 处理函数, 是否需要登录（'create' 表示没有账号就新建）]
  const routes = [
    ['GET', /^\/api\/profile$/, (c) => api.getProfile(c.userId)],
    ['POST', /^\/api\/recognize$/, async (c) => {
      const image = await readBody(c.req, MAX_IMAGE_BYTES + 1);
      return api.recognize(c.userId, { image, imageWidth: c.query.get('w'), imageHeight: c.query.get('h'), ip: c.ip });
    }, 'create'],
    ['GET', /^\/api\/recognitions\/([\w-]+)$/, (c) => api.getRecognition(c.userId, { recognitionId: c.params[0] }), true],
    ['POST', /^\/api\/recognitions\/([\w-]+)\/save$/, async (c) => api.saveSelections(c.userId, Object.assign(await readJson(c.req), { recognitionId: c.params[0] })), true],
    ['GET', /^\/api\/cards$/, (c) => api.listCards(c.userId, Object.fromEntries(c.query)), true],
    ['GET', /^\/api\/cards\/([\w-]+)$/, (c) => api.getCard(c.userId, { cardId: c.params[0] }), true],
    ['PATCH', /^\/api\/cards\/([\w-]+)$/, async (c) => api.updateCard(c.userId, Object.assign(await readJson(c.req), { cardId: c.params[0] })), true],
    ['DELETE', /^\/api\/cards\/([\w-]+)$/, (c) => api.deleteCard(c.userId, { cardId: c.params[0] }), true],
    ['POST', /^\/api\/cards\/([\w-]+)\/share$/, (c) => Object.assign(api.shareCard(c.userId, { cardId: c.params[0] }), { url: `${origin(c.req)}/s/${c.params[0]}` }), true],
    ['DELETE', /^\/api\/cards\/([\w-]+)\/share$/, (c) => api.unshareCard(c.userId, { cardId: c.params[0] }), true],
    ['GET', /^\/api\/shared\/([\w-]+)$/, (c) => api.getSharedCard(c.userId, { cardId: c.params[0] })],
    ['GET', /^\/api\/decks$/, (c) => api.listDecks(c.userId, { mode: c.query.get('mode') }), true],
    ['POST', /^\/api\/decks$/, async (c) => api.createDeck(c.userId, await readJson(c.req)), true],
    ['DELETE', /^\/api\/decks\/([\w-]+)$/, (c) => api.deleteDeck(c.userId, { deckId: c.params[0] }), true],
    ['GET', /^\/api\/scenes$/, () => ({ categories: scenes.categories, list: scenes.summaries() })],
    ['GET', /^\/api\/scenes\/([\w-]+)\/saved$/, (c) => api.getSavedInScene(c.userId, { sceneId: c.params[0] })],
    ['POST', /^\/api\/scenes\/([\w-]+)\/phrases$/, async (c) => api.savePhrases(c.userId, Object.assign(await readJson(c.req), { sceneId: c.params[0] })), 'create'],
    ['DELETE', /^\/api\/scenes\/([\w-]+)\/phrases\/(\d+)$/, (c) => api.unsavePhrase(c.userId, { sceneId: c.params[0], index: c.params[1] }), true],
    ['GET', /^\/api\/explore$/, () => ({ list: places.summaries() })],
    ['GET', /^\/api\/explore\/([\w-]+)\/saved$/, (c) => api.getSavedInPlace(c.userId, { placeId: c.params[0] })],
    ['POST', /^\/api\/explore\/([\w-]+)\/words$/, async (c) => api.saveWord(c.userId, Object.assign(await readJson(c.req), { placeId: c.params[0] })), 'create'],
    ['DELETE', /^\/api\/explore\/([\w-]+)\/words\/([\w-]+)\/([\w-]+)$/, (c) => api.unsaveWord(c.userId, { placeId: c.params[0], view: c.params[1], hotspot: c.params[2] }), true],
    ['GET', /^\/api\/phrases$/, (c) => api.listPhrases(c.userId), true],
    ['DELETE', /^\/api\/phrases\/([\w-]+)$/, (c) => api.deletePhrase(c.userId, { phraseId: c.params[0] }), true],
    ['GET', /^\/api\/review$/, (c) => api.getReviewSession(c.userId, Object.fromEntries(c.query)), true],
    ['POST', /^\/api\/review$/, async (c) => api.submitReview(c.userId, await readJson(c.req)), true],
    ['PUT', /^\/api\/settings\/voice$/, async (c) => api.setVoice(c.userId, await readJson(c.req)), true],
    ['POST', /^\/api\/account\/login-code$/, (c) => api.createLoginCode(c.userId), true],
    ['POST', /^\/api\/account\/login$/, async (c) => {
      const r = api.loginWithCode(c.ip, await readJson(c.req));
      setSession(c.req, c.res, r.token);
      return { loggedIn: true };
    }],
    ['POST', /^\/api\/account\/logout$/, (c) => { api.logout(c.token); clearSession(c.res); return { loggedIn: false }; }],
    ['DELETE', /^\/api\/account$/, (c) => { const r = api.deleteAccount(c.userId); clearSession(c.res); return r; }, true]
  ];

  async function handleApi(req, res, url) {
    const ip = clientIp(req);
    // 改数据的请求必须带自定义头：跨站表单和简单请求带不了，用来防 CSRF
    if (req.method !== 'GET' && req.headers['x-app'] !== '1') return send(res, 403, { ok: false, code: 'FORBIDDEN', message: '请求来源无效' });
    const route = routes.find(([m, re]) => m === req.method && re.test(url.pathname));
    if (!route) return send(res, 404, { ok: false, code: 'NOT_FOUND', message: '接口不存在' });
    const [, re, handler, auth] = route;
    const token = parseCookies(req.headers.cookie)[COOKIE];
    let userId = api.userFromToken(token);
    try {
      if (auth && !userId) {
        if (auth !== 'create') throw new AppError('NO_ACCOUNT', '还没有学习记录', null, 401);
        const created = api.createUser(ip);
        userId = created.userId;
        setSession(req, res, created.token);
      }
      const data = await handler({ req, res, url, query: url.searchParams, params: url.pathname.match(re).slice(1), userId, token, ip });
      send(res, 200, { ok: true, data }, { 'Cache-Control': 'no-store' });
    } catch (e) {
      if (e instanceof AppError) return send(res, e.status, Object.assign({ ok: false, code: e.code, message: e.message }, e.extra || {}));
      console.error(req.method, url.pathname, e);
      send(res, 500, { ok: false, code: 'SERVER_ERROR', message: '服务器开小差了，请稍后再试' });
    }
  }

  function servePhoto(req, res, name) {
    if (!photos.isValidName(name)) return send(res, 404, 'not found');
    const userId = api.userFromToken(parseCookies(req.headers.cookie)[COOKIE]);
    if (!api.canViewPhoto(userId, name)) return send(res, 404, 'not found');
    fs.readFile(photos.path(name), (err, buf) => {
      if (err) return send(res, 404, 'not found');
      send(res, 200, buf, { 'Content-Type': MIME[name.split('.').pop()], 'Cache-Control': 'private, max-age=86400' });
    });
  }

  function serveStatic(req, res, pathname) {
    const rel = pathname === '/' ? '/index.html' : pathname;
    const file = path.normalize(path.join(PUBLIC_DIR, rel));
    if (!file.startsWith(PUBLIC_DIR + path.sep)) return send(res, 404, 'not found');
    fs.readFile(file, (err, buf) => {
      if (err) return send(res, 404, 'not found');
      const ext = path.extname(file);
      send(res, 200, buf, {
        'Content-Type': STATIC_TYPES[ext] || 'application/octet-stream',
        'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=300'
      });
    });
  }

  function sendHtml(res, status, html) {
    send(res, status, html, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
  }

  function serveShare(req, res, cardId) {
    let card;
    try { card = api.getSharedCard(null, { cardId }); } catch (e) { card = null; }
    if (!card) return send(res, 404, renderNotFound(), { 'Content-Type': 'text/html; charset=utf-8' });
    send(res, 200, renderSharePage(card, origin(req)), { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
  }

  return http.createServer((req, res) => {
    let url;
    try { url = new URL(req.url, 'http://localhost'); } catch (e) { return send(res, 400, 'bad request'); }
    const p = url.pathname;
    if (p.startsWith('/api/')) return handleApi(req, res, url);
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'method not allowed');
    if (p === '/healthz') return send(res, 200, 'ok');
    let m = p.match(/^\/photos\/([^/]+)$/);
    if (m) return servePhoto(req, res, m[1]);
    m = p.match(/^\/s\/([\w-]+)$/);
    if (m) return serveShare(req, res, m[1]);
    if (p === '/scenes' || p === '/scenes/') return sendHtml(res, 200, renderSceneList(scenes, origin(req), places));
    m = p.match(/^\/explore\/([\w-]+)$/);
    if (m) {
      const place = places.get(m[1]);
      return place ? sendHtml(res, 200, renderExplore(place, scenes, origin(req))) : sendHtml(res, 404, renderNotFound('这个场景不存在'));
    }
    m = p.match(/^\/scenes\/([\w-]+)$/);
    if (m) {
      const scene = scenes.get(m[1]);
      return scene ? sendHtml(res, 200, renderScene(scene, scenes, origin(req), places)) : sendHtml(res, 404, renderNotFound('这节场景课不存在'));
    }
    if (p === '/sitemap.xml') return send(res, 200, renderSitemap(scenes, origin(req), places), { 'Content-Type': 'application/xml; charset=utf-8' });
    return serveStatic(req, res, p);
  });
}

module.exports = { createApp };
