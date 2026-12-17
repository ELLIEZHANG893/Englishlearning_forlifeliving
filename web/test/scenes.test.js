// 场景课：内容校验、公开页面、收藏句子、句子复习
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { openDb } = require('../server/db');
const { createApi } = require('../server/api');
const { createApp } = require('../server/app');
const { createPhotoStore } = require('../server/photos');
const { createMockAi } = require('../server/mock-ai');
const { loadScenes, normalizeScene } = require('../server/scenes');

const CONTENT = path.join(__dirname, '..', 'content', 'scenes');
const scenes = loadScenes(CONTENT);
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 1)]);

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ssp-scenes-'));
const db = openDb(':memory:');
const photos = createPhotoStore(path.join(tmp, 'photos'));
const api = createApi({ db, ai: createMockAi(), photos, scenes });
const server = createApp({ api, photos, scenes });
let base;

test.before(() => new Promise((resolve) => server.listen(0, '127.0.0.1', () => { base = `http://127.0.0.1:${server.address().port}`; resolve(); })));
test.after(() => { server.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

function client() {
  let cookie = '';
  return async (method, url, body) => {
    const headers = { 'X-App': '1' };
    if (cookie) headers.Cookie = cookie;
    let payload;
    if (Buffer.isBuffer(body)) { payload = body; headers['Content-Type'] = 'image/jpeg'; } else if (body !== undefined) { payload = JSON.stringify(body); headers['Content-Type'] = 'application/json'; }
    const res = await fetch(base + url, { method, headers, body: payload });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    const type = res.headers.get('content-type') || '';
    return { status: res.status, body: type.includes('json') ? await res.json() : await res.text(), type };
  };
}

const ID = 'supermarket-checkout';
const scene = scenes.get(ID);

test('所有场景内容格式正确，index.json 里的每个场景都能加载', () => {
  const index = JSON.parse(fs.readFileSync(path.join(CONTENT, 'index.json'), 'utf8'));
  assert.equal(scenes.list.length, index.scenes.length);
  assert.ok(scenes.list.length >= 12);
  for (const s of scenes.list) {
    assert.ok(s.dialogue.some((d) => d.role === 'B'), `${s.id} 学习者要有台词`);
    assert.ok(s.phrases.length >= 5, `${s.id} 必会句至少 5 句`);
  }
  // content 目录里没有被遗漏、没登记到 index.json 的场景
  const files = fs.readdirSync(CONTENT).filter((f) => f.endsWith('.json') && f !== 'index.json').map((f) => f.replace(/\.json$/, ''));
  assert.deepEqual(files.sort(), [...index.scenes].sort());
});

test('内容校验会拦下不合格的场景', () => {
  const good = JSON.parse(fs.readFileSync(path.join(CONTENT, `${ID}.json`), 'utf8'));
  const bad = (patch) => assert.throws(() => normalizeScene(Object.assign({}, good, patch), { id: ID, categories: scenes.categories }));
  bad({ id: 'Bad ID' });
  bad({ id: 'other-id' });
  bad({ category: '不存在的分类' });
  bad({ phrases: [] });
  bad({ dialogue: [{ role: 'C', en: 'hi', zh: '嗨' }, ...good.dialogue] });
  bad({ phrases: [good.phrases[0], good.phrases[0], good.phrases[1]] });
  assert.equal(normalizeScene(good, { id: ID, categories: scenes.categories }).id, ID);
});

test('场景列表页和详情页公开可访问，带搜索引擎需要的信息', async () => {
  const c = client();
  const list = await c('GET', '/scenes');
  assert.equal(list.status, 200);
  for (const s of scenes.list) assert.ok(list.body.includes(`/scenes/${s.id}`));
  const page = await c('GET', `/scenes/${ID}`);
  assert.equal(page.status, 200);
  assert.match(page.body, /<title>超市结账/);
  assert.match(page.body, /og:title/);
  assert.ok(page.body.includes('Paper or plastic?'));
  assert.ok(page.body.includes("I&#39;m good"), '内容要转义');
  assert.equal((await c('GET', '/scenes/no-such-scene')).status, 404);
  const sm = await c('GET', '/sitemap.xml');
  assert.match(sm.type, /xml/);
  assert.ok(sm.body.includes(`/scenes/${ID}</loc>`));
  const js = await c('GET', '/scenes.mjs');
  assert.match(js.type, /javascript/);
});

test('场景接口：访客能看列表，没收藏过', async () => {
  const c = client();
  const r = (await c('GET', '/api/scenes')).body.data;
  assert.equal(r.list.length, scenes.list.length);
  assert.equal(r.list[0].phraseCount, scenes.list[0].phrases.length);
  assert.deepEqual((await c('GET', `/api/scenes/${ID}/saved`)).body.data.saved, []);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM users').get().n, 0, '看看不建账号');
});

test('收藏句子：第一次收藏时建账号；按序号收藏，不接受客户端传来的文字', async () => {
  const c = client();
  const r = await c('POST', `/api/scenes/${ID}/phrases`, { index: 1, en: 'hacked text' });
  assert.equal(r.body.ok, true, JSON.stringify(r.body));
  assert.deepEqual(r.body.data.saved, [1]);
  const row = db.prepare('SELECT * FROM saved_phrases').get();
  assert.equal(row.en, scene.phrases[1].en);
  assert.equal((await c('POST', `/api/scenes/${ID}/phrases`, { index: 99 })).body.code, 'BAD_REQUEST');
  assert.equal((await c('POST', `/api/scenes/${ID}/phrases`, { index: 'x' })).body.code, 'BAD_REQUEST');
  assert.equal((await c('POST', '/api/scenes/nope/phrases', { index: 0 })).status, 404);

  // 全部收藏：已收藏的不重复
  const all = (await c('POST', `/api/scenes/${ID}/phrases`, { index: 'all' })).body.data;
  assert.equal(all.added, scene.phrases.length - 1);
  assert.equal(all.saved.length, scene.phrases.length);

  const un = (await c('DELETE', `/api/scenes/${ID}/phrases/0`)).body.data;
  assert.ok(!un.saved.includes(0));

  const p = (await c('GET', '/api/profile')).body.data;
  assert.equal(p.stats.phraseCount, scene.phrases.length - 1);
  assert.equal(p.stats.streak, 1, '收藏句子也算当天学习过');

  const list = (await c('GET', '/api/phrases')).body.data.list;
  assert.equal(list.length, scene.phrases.length - 1);
  assert.equal(list[0].sceneTitle, '超市结账');

  // 别人删不了我的句子
  const other = client();
  await other('POST', `/api/scenes/${ID}/phrases`, { index: 0 });
  assert.equal((await other('DELETE', `/api/phrases/${list[0].phraseId}`)).status, 404);
  assert.equal((await c('DELETE', `/api/phrases/${list[0].phraseId}`)).body.ok, true);
});

test('复习：到期的句子和单词一起出题；限定卡包时只出单词；kind=phrases 只出句子', async () => {
  const c = client();
  // 拍一个词，收藏两句
  const rec = (await c('POST', '/api/recognize?w=800&h=600', JPEG)).body.data;
  await c('POST', `/api/recognitions/${rec.recognitionId}/save`, { selections: [{ index: 0 }] });
  await c('POST', `/api/scenes/${ID}/phrases`, { index: 2 });
  await c('POST', `/api/scenes/coffee-shop/phrases`, { index: 0 });
  const userId = db.prepare('SELECT user_id FROM saved_phrases WHERE scene_id = ?').get('coffee-shop').user_id;

  assert.equal((await c('GET', '/api/review')).body.data.questions.length, 0, '收藏后第二天才复习');
  db.prepare('UPDATE saved_phrases SET next_review_at = 0 WHERE user_id = ?').run(userId);
  db.prepare('UPDATE cards SET next_review_at = 0 WHERE user_id = ?').run(userId);
  assert.equal((await c('GET', '/api/profile')).body.data.stats.dueCount, 3);

  const all = (await c('GET', '/api/review')).body.data.questions;
  assert.equal(all.length, 3);
  const pq = all.filter((q) => q.type === 'phrase');
  assert.equal(pq.length, 2);
  assert.ok(pq.every((q) => q.phraseId && q.zh && q.en && q.sceneTitle));

  const only = (await c('GET', '/api/review?kind=phrases')).body.data.questions;
  assert.deepEqual(only.map((q) => q.type), ['phrase', 'phrase']);
  const deck = (await c('GET', `/api/review?mode=category&name=${encodeURIComponent('厨具')}`)).body.data.questions;
  assert.ok(deck.every((q) => q.type !== 'phrase'));

  const r = (await c('POST', '/api/review', { phraseId: pq[0].phraseId, grade: 'good' })).body.data;
  assert.equal(r.stage, 1);
  assert.equal((await c('GET', '/api/review?kind=phrases')).body.data.questions.length, 1);
  assert.equal((await c('POST', '/api/review', { phraseId: pq[1].phraseId, grade: 'bad' })).body.code, 'BAD_REQUEST');
  assert.equal((await client()('POST', '/api/review', { phraseId: pq[1].phraseId, grade: 'good' })).status, 401);

  // 注销连句子一起删
  await c('DELETE', '/api/account');
  assert.equal(db.prepare('SELECT COUNT(*) n FROM saved_phrases WHERE user_id = ?').get(userId).n, 0);
});
