// 起一个真实 HTTP 服务（内存数据库 + 临时照片目录 + 假模型），从接口层把主要流程跑一遍
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { openDb } = require('../server/db');
const { createApi } = require('../server/api');
const { createApp } = require('../server/app');
const { createPhotoStore } = require('../server/photos');
const { FREE_DAILY } = require('../../cloudfunctions/api/lib/constants');

const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 1)]);

let detectReply;
let detectFails = false;
let detailCalls = 0;
const ai = {
  async detect() {
    if (detectFails) throw new Error('boom');
    return JSON.parse(JSON.stringify(detectReply));
  },
  async detail(en, zh) {
    detailCalls++;
    return { zh, phonetic: { us: '/us/', uk: '/uk/' }, examples: [{ en: `I need a ${en}.`, zh: '我需要一个。' }], collocations: [], confusables: null, usUk: null };
  }
};
const twoObjects = {
  place: '厨房',
  objects: [
    { en: 'wok', zh: '炒锅', category: '厨具', bbox: [0, 0, 500, 500], confidence: 0.9 },
    { en: 'spatula', zh: '锅铲', category: '厨具', bbox: [500, 500, 900, 900], confidence: 0.4, alternatives: [{ en: 'turner', zh: '翻铲' }] }
  ]
};

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ssp-web-'));
const db = openDb(':memory:');
const photos = createPhotoStore(path.join(tmp, 'photos'));
const api = createApi({ db, ai, photos, limits: { newUsersPerIpDaily: 5, detectPerIpDaily: 1000, detectGlobalDaily: 1000 } });
const server = createApp({ api, photos, scenes: require('../server/scenes').loadScenes(path.join(__dirname, '..', 'content', 'scenes')) });
let base;

test.before(() => new Promise((resolve) => server.listen(0, '127.0.0.1', () => { base = `http://127.0.0.1:${server.address().port}`; resolve(); })));
test.after(() => { server.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

// 一个"浏览器"：自己保存 Cookie
function client() {
  let cookie = '';
  const c = async (method, url, body, extraHeaders = {}) => {
    const headers = Object.assign({ 'X-App': '1' }, extraHeaders);
    if (cookie) headers.Cookie = cookie;
    let payload;
    if (Buffer.isBuffer(body)) { payload = body; headers['Content-Type'] = 'image/jpeg'; } else if (body !== undefined) { payload = JSON.stringify(body); headers['Content-Type'] = 'application/json'; }
    const res = await fetch(base + url, { method, headers, body: payload });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0].endsWith('=') ? '' : set.split(';')[0];
    const type = res.headers.get('content-type') || '';
    return { status: res.status, body: type.includes('json') ? await res.json() : await res.text(), headers: res.headers };
  };
  c.cookie = () => cookie;
  return c;
}

const a = client();
let cardIds;

test('访客看首页不会创建账号', async () => {
  const r = await a('GET', '/api/profile');
  assert.equal(r.body.ok, true);
  assert.equal(r.body.data.loggedIn, false);
  assert.equal(r.body.data.quota.freeLeft, FREE_DAILY);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM users').get().n, 0);
  assert.equal(a.cookie(), '');
});

test('改数据的请求没有 X-App 头会被拒绝（防 CSRF）', async () => {
  const r = await a('POST', '/api/recognize', JPEG, { 'X-App': '' });
  assert.equal(r.status, 403);
});

test('不是图片的内容会被拒绝', async () => {
  const r = await a('POST', '/api/recognize?w=10&h=10', Buffer.from('hello world'));
  assert.equal(r.status, 400);
});

test('识别：第一次识别时建匿名账号，识别本身不扣次数', async () => {
  detectReply = twoObjects;
  const r = await a('POST', '/api/recognize?w=800&h=600', JPEG);
  assert.equal(r.body.ok, true, JSON.stringify(r.body));
  assert.ok(a.cookie().startsWith('sid='));
  assert.equal(r.body.data.objects.length, 2);
  assert.deepEqual(r.body.data.objects[0].bbox, [0, 0, 0.5, 0.5]);
  const p = (await a('GET', '/api/profile')).body.data;
  assert.equal(p.loggedIn, true);
  assert.equal(p.quota.freeLeft, FREE_DAILY);

  // 存词：选第一个 + 第二个的候选叫法，只扣 1 次
  const s = await a('POST', `/api/recognitions/${r.body.data.recognitionId}/save`, { selections: [{ index: 0 }, { index: 1, en: 'turner' }] });
  assert.equal(s.body.ok, true, JSON.stringify(s.body));
  assert.deepEqual(s.body.data.cards.map((c) => [c.en, c.isNew]), [['wok', true], ['turner', true]]);
  assert.equal(s.body.data.quota.freeLeft, FREE_DAILY - 1);
  cardIds = s.body.data.cards.map((c) => c.cardId);

  // 同一次识别再存一次：不扣、不新建
  const again = await a('POST', `/api/recognitions/${r.body.data.recognitionId}/save`, { selections: [{ index: 0 }] });
  assert.equal(again.body.data.cards[0].isNew, false);
  assert.equal(again.body.data.quota.freeLeft, FREE_DAILY - 1);
});

test('再次拍到学过的词会标出来，并且不扣次数', async () => {
  const r = await a('POST', '/api/recognize?w=800&h=600', JPEG);
  assert.equal(r.body.data.objects[0].learnedCardId, cardIds[0]);
  const s = await a('POST', `/api/recognitions/${r.body.data.recognitionId}/save`, { selections: [{ index: 0 }] });
  assert.equal(s.body.data.cards[0].isNew, false);
  assert.equal(s.body.data.quota.freeLeft, FREE_DAILY - 1);
  const card = (await a('GET', `/api/cards/${cardIds[0]}`)).body.data.card;
  assert.equal(card.encounterCount, 2);
});

test('单词详情全局缓存：同一个词只生成一次', async () => {
  const before = detailCalls;
  const b = client();
  const r = await b('POST', '/api/recognize?w=800&h=600', JPEG);
  await b('POST', `/api/recognitions/${r.body.data.recognitionId}/save`, { selections: [{ index: 0 }] });
  assert.equal(detailCalls, before);
});

test('识别不出来：不扣次数，照片也删掉', async () => {
  detectReply = { place: '厨房', objects: [] };
  const files = fs.readdirSync(photos.dir).length;
  const r = await a('POST', '/api/recognize?w=800&h=600', JPEG);
  assert.equal(r.body.code, 'NOT_RECOGNIZED');
  assert.equal(fs.readdirSync(photos.dir).length, files);
  detectFails = true;
  const r2 = await a('POST', '/api/recognize?w=800&h=600', JPEG);
  assert.equal(r2.body.code, 'AI_ERROR');
  detectFails = false;
  detectReply = twoObjects;
});

test('别人看不到我的卡片和照片', async () => {
  const b = client();
  const card = await b('GET', `/api/cards/${cardIds[0]}`);
  assert.equal(card.status, 401);
  const mine = (await a('GET', `/api/cards/${cardIds[0]}`)).body.data.card;
  assert.equal((await a('GET', mine.photoUrl)).status, 200);
  assert.equal((await b('GET', mine.photoUrl)).status, 404);
  assert.equal((await b('GET', `/s/${cardIds[0]}`)).status, 404);
  // b 也建了账号，还是看不到
  const r = await b('POST', '/api/recognize?w=800&h=600', JPEG);
  assert.equal(r.body.ok, true);
  assert.equal((await b('GET', `/api/cards/${cardIds[0]}`)).status, 404);
  assert.equal((await b('PATCH', `/api/cards/${cardIds[0]}`, { category: '餐具' })).status, 404);
});

test('分享后任何人都能看卡片和照片，取消分享后又看不到', async () => {
  const s = await a('POST', `/api/cards/${cardIds[0]}/share`);
  assert.equal(s.body.ok, true);
  assert.match(s.body.data.url, /\/s\//);
  const b = client();
  const page = await b('GET', `/s/${cardIds[0]}`);
  assert.equal(page.status, 200);
  assert.match(page.body, /og:title/);
  assert.match(page.body, /wok/);
  const pub = (await b('GET', `/api/shared/${cardIds[0]}`)).body.data;
  assert.equal(pub.isOwner, false);
  assert.equal(pub.review, undefined, '不暴露复习记录');
  assert.equal((await b('GET', pub.photoUrl)).status, 200);

  await a('DELETE', `/api/cards/${cardIds[0]}/share`);
  assert.equal((await b('GET', `/s/${cardIds[0]}`)).status, 404);
  assert.equal((await b('GET', pub.photoUrl)).status, 404);
});

test('分享页会转义用户内容', async () => {
  db.prepare("UPDATE cards SET zh = '<script>x</script>' WHERE id = ?").run(cardIds[1]);
  await a('POST', `/api/cards/${cardIds[1]}/share`);
  const page = await client()('GET', `/s/${cardIds[1]}`);
  assert.ok(!page.body.includes('<script>x</script>'));
  assert.ok(page.body.includes('&lt;script&gt;'));
});

test('卡包：按类别 / 地点分组，自定义卡包', async () => {
  const cat = (await a('GET', '/api/decks?mode=category')).body.data;
  assert.deepEqual(cat.system.map((d) => [d.name, d.count]), [['厨具', 2]]);
  const place = (await a('GET', '/api/decks?mode=place')).body.data;
  assert.deepEqual(place.system.map((d) => d.name), ['厨房']);

  const dk = (await a('POST', '/api/decks', { name: '出国前要会的' })).body.data;
  assert.equal((await a('POST', '/api/decks', { name: '出国前要会的' })).body.code, 'BAD_REQUEST');
  await a('PATCH', `/api/cards/${cardIds[0]}`, { deckIds: [dk.deckId], category: '餐具' });
  const list = (await a('GET', `/api/cards?deckId=${dk.deckId}`)).body.data.list;
  assert.deepEqual(list.map((c) => c.en), ['wok']);
  const byCat = (await a('GET', `/api/cards?mode=category&name=${encodeURIComponent('餐具')}`)).body.data.list;
  assert.deepEqual(byCat.map((c) => c.en), ['wok']);
  const decks = (await a('GET', '/api/decks')).body.data;
  assert.equal(decks.custom[0].count, 1);
  assert.equal((await a('PATCH', `/api/cards/${cardIds[0]}`, { place: '月球' })).body.code, 'BAD_REQUEST');

  await a('DELETE', `/api/decks/${dk.deckId}`);
  assert.deepEqual((await a('GET', `/api/cards/${cardIds[0]}`)).body.data.card.deckIds, []);
});

test('复习：到期才出题，答对进入下一轮', async () => {
  assert.equal((await a('GET', '/api/review')).body.data.questions.length, 0, '新词第二天才复习');
  db.prepare('UPDATE cards SET next_review_at = 0 WHERE id = ?').run(cardIds[0]);
  const qs = (await a('GET', '/api/review')).body.data.questions;
  assert.equal(qs.length, 1);
  assert.equal(qs[0].cardId, cardIds[0]);
  assert.ok(qs[0].photoUrl.startsWith('/photos/'));
  const r = (await a('POST', '/api/review', { cardId: cardIds[0], grade: 'good' })).body.data;
  assert.equal(r.stage, 1);
  assert.ok(r.nextReviewAt > Date.now());
  assert.equal((await a('POST', '/api/review', { cardId: cardIds[0], grade: 'nope' })).body.code, 'BAD_REQUEST');
  const p = (await a('GET', '/api/profile')).body.data;
  assert.equal(p.stats.streak, 1);
});

test('登录码：在另一台设备上登录同一个账号，旧码重新生成后作废', async () => {
  const code1 = (await a('POST', '/api/account/login-code')).body.data.code;
  assert.match(code1, /^[A-Z0-9]{4}(-[A-Z0-9]{4}){3}$/);
  const code2 = (await a('POST', '/api/account/login-code')).body.data.code;
  const phone = client();
  assert.equal((await phone('POST', '/api/account/login', { code: code1 })).body.code, 'BAD_CODE');
  const ok = await phone('POST', '/api/account/login', { code: code2.toLowerCase().replace(/-/g, ' ') });
  assert.equal(ok.body.ok, true);
  const p = (await phone('GET', '/api/profile')).body.data;
  assert.equal(p.stats.cardCount, 2);

  await phone('POST', '/api/account/logout');
  assert.equal((await phone('GET', '/api/profile')).body.data.loggedIn, false);
});

test('免费次数用完后不能再存新词', async () => {
  const c = client();
  const userId = () => db.prepare('SELECT user_id FROM sessions ORDER BY created_at DESC LIMIT 1').get().user_id;
  const r = await c('POST', '/api/recognize?w=800&h=600', JPEG);
  db.prepare('UPDATE users SET daily_used = ? WHERE id = ?').run(FREE_DAILY, userId());
  const s = await c('POST', `/api/recognitions/${r.body.data.recognitionId}/save`, { selections: [{ index: 1 }] });
  assert.equal(s.body.code, 'QUOTA_EXCEEDED');
  assert.equal(s.body.quota.freeLeft, 0);
  const r2 = await c('POST', '/api/recognize?w=800&h=600', JPEG);
  assert.equal(r2.body.code, 'QUOTA_EXCEEDED');
});

test('同一个 IP 每天新建账号有上限', async () => {
  let last;
  for (let i = 0; i < 6; i++) last = await client()('POST', '/api/recognize?w=800&h=600', JPEG);
  assert.equal(last.status, 429);
  assert.equal(last.body.code, 'RATE_LIMITED');
});

test('注销账号：删除所有卡片和照片', async () => {
  const userId = db.prepare('SELECT user_id FROM cards WHERE id = ?').get(cardIds[0]).user_id;
  const myPhotos = db.prepare('SELECT DISTINCT photo FROM cards WHERE user_id = ?').all(userId).map((r) => r.photo);
  assert.ok(myPhotos.length);
  const r = await a('DELETE', '/api/account');
  assert.equal(r.body.ok, true);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM cards WHERE user_id = ?').get(userId).n, 0);
  myPhotos.forEach((p) => assert.ok(!fs.existsSync(path.join(photos.dir, p))));
  assert.equal((await a('GET', '/api/profile')).body.data.loggedIn, false);
});

test('静态文件不能越界读取', async () => {
  const r = await client()('GET', '/../server/api.js');
  assert.notEqual(r.status, 200);
  const r2 = await client()('GET', '/%2e%2e/server/api.js');
  assert.notEqual(r2.status, 200);
  assert.equal((await client()('GET', '/')).status, 200);
});
