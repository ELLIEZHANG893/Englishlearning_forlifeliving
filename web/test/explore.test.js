// 可探索场景：内容校验、插画和可点区域对得上、页面、收藏图上的词、进入复习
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
const { loadScenes } = require('../server/scenes');
const { loadPlaces, normalizePlace } = require('../server/explore');

const ROOT = path.join(__dirname, '..');
const CONTENT = path.join(ROOT, 'content', 'explore');
const PUBLIC = path.join(ROOT, 'public');
const scenes = loadScenes(path.join(ROOT, 'content', 'scenes'));
const places = loadPlaces(CONTENT, { publicDir: PUBLIC, lessonExists: (id) => !!scenes.get(id) });

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ssp-explore-'));
const db = openDb(':memory:');
const photos = createPhotoStore(path.join(tmp, 'photos'));
const api = createApi({ db, ai: createMockAi(), photos, scenes, places });
const server = createApp({ api, photos, scenes, places });
let base;

test.before(() => new Promise((resolve) => server.listen(0, '127.0.0.1', () => { base = `http://127.0.0.1:${server.address().port}`; resolve(); })));
test.after(() => { server.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

function client() {
  let cookie = '';
  return async (method, url, body) => {
    const headers = { 'X-App': '1' };
    if (cookie) headers.Cookie = cookie;
    let payload;
    if (body !== undefined) { payload = JSON.stringify(body); headers['Content-Type'] = 'application/json'; }
    const res = await fetch(base + url, { method, headers, body: payload });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    const type = res.headers.get('content-type') || '';
    return { status: res.status, body: type.includes('json') ? await res.json() : await res.text(), type };
  };
}

const raw = () => JSON.parse(fs.readFileSync(path.join(CONTENT, 'supermarket.json'), 'utf8'));

test('超市场景能加载：3 个视角，肉柜至少 10 种肉，每种都有价格', () => {
  const p = places.get('supermarket');
  assert.equal(p.views.length, 3);
  const meat = p.views.find((v) => v.id === 'meat');
  const cuts = meat.hotspots.filter((h) => h.price);
  assert.ok(cuts.length >= 10);
  assert.ok(cuts.some((h) => h.en === 'brisket'));
  // index.json 和目录里的文件一一对应
  const index = JSON.parse(fs.readFileSync(path.join(CONTENT, 'index.json'), 'utf8'));
  const files = fs.readdirSync(CONTENT).filter((f) => f.endsWith('.json') && f !== 'index.json').map((f) => f.replace(/\.json$/, ''));
  assert.deepEqual(files.sort(), [...index.places].sort());
});

test('生成的插画和当前内容一致（改了区域位置要重新跑 scripts/draw-<场景>.js）', () => {
  // 每个肉的价格签都画进了图里，说明 SVG 是按当前 JSON 生成的
  for (const v of places.list.flatMap((p) => p.views)) {
    const svg = fs.readFileSync(path.join(PUBLIC, v.image), 'utf8');
    assert.match(svg, new RegExp(`viewBox="0 0 ${v.width} ${v.height}"`));
    for (const h of v.hotspots) if (h.price) assert.ok(svg.includes(`>${h.price}<`), `${v.id}/${h.id} 的价格没画进图里`);
  }
});

test('餐厅场景：牛排五种熟度、五种鸡蛋做法都能点，对话课双向链接', async () => {
  const p = places.get('restaurant');
  assert.equal(p.lesson, 'ordering-at-a-restaurant');
  const en = (viewId) => p.views.find((v) => v.id === viewId).hotspots.filter((h) => h.en).map((h) => h.en);
  for (const w of ['rare', 'medium rare', 'medium', 'medium well', 'well done', 'sunny-side up', 'over easy', 'scrambled', 'poached', 'hard-boiled']) {
    assert.ok(en('menu').includes(w), w);
  }
  assert.ok(en('table').includes('the check'));
  // 每节对话课最多对应一个探索场景，对话课页面能链到它
  const lessons = places.list.map((x) => x.lesson);
  assert.equal(new Set(lessons).size, lessons.length);
  const c = client();
  assert.match((await c('GET', '/scenes/ordering-at-a-restaurant')).body, /href="\/explore\/restaurant"/);
  assert.doesNotMatch((await c('GET', '/scenes/coffee-shop')).body, /explore-link/);
});

test('内容校验会拦下不合格的场景', () => {
  const opts = { id: 'supermarket', publicDir: PUBLIC, lessonExists: (id) => !!scenes.get(id) };
  assert.doesNotThrow(() => normalizePlace(raw(), opts));
  const bad = (mutate, re) => { const r = raw(); mutate(r); assert.throws(() => normalizePlace(r, opts), re); };
  bad((r) => { r.views[1].hotspots[0].rect = [1500, 900, 200, 200]; }, /超出了图片范围/);
  bad((r) => { r.views[0].hotspots[0].go = 'nowhere'; }, /go 指向的视角不存在/);
  bad((r) => { r.views[1].hotspots[1].id = r.views[1].hotspots[0].id; }, /id 重复/);
  bad((r) => { r.views[1].hotspots[1].en = r.views[1].hotspots[0].en; }, /重复/);
  bad((r) => { r.start = 'roof'; }, /start/);
  bad((r) => { r.views[0].image = '/explore/../../server/app.js'; }, /image/);
  bad((r) => { r.views[0].image = '/explore/supermarket/missing.svg'; }, /文件不存在/);
  bad((r) => { r.lesson = 'no-such-lesson'; }, /lesson/);
  bad((r) => { delete r.views[1].hotspots[0].zh; }, /zh/);
});

test('公开页面：/explore/supermarket 有词表、有内嵌数据；场景列表和 sitemap 能找到它', async () => {
  const c = client();
  const page = await c('GET', '/explore/supermarket');
  assert.equal(page.status, 200);
  assert.match(page.body, /brisket/);
  assert.match(page.body, /id="explore-data"/);
  assert.match(page.body, /src="\/explore.mjs"/);
  // 内嵌 JSON 不会提前闭合 script
  const json = page.body.split('id="explore-data">')[1].split('</script>')[0];
  assert.equal(JSON.parse(json).id, 'supermarket');

  assert.equal((await c('GET', '/explore/nope')).status, 404);
  assert.match((await c('GET', '/scenes')).body, /href="\/explore\/supermarket"/);
  assert.match((await c('GET', '/sitemap.xml')).body, /\/explore\/supermarket/);
  const svg = await c('GET', '/explore/supermarket/meat.svg');
  assert.equal(svg.status, 200);
  assert.match(svg.type, /svg/);
  const list = await c('GET', '/api/explore');
  assert.equal(list.body.data.list[0].wordCount, places.words(places.get('supermarket')).length);
});

test('收藏图上的词：只认内容里有的词，能取消，进复习后显示来源', async () => {
  const c = client();
  await c('GET', '/api/profile');
  assert.deepEqual((await c('GET', '/api/explore/supermarket/saved')).body.data.saved, []);

  const r = await c('POST', '/api/explore/supermarket/words', { view: 'meat', hotspot: 'brisket' });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.data.saved, ['meat/brisket']);
  // 重复收藏不会多出一条
  await c('POST', '/api/explore/supermarket/words', { view: 'meat', hotspot: 'brisket' });
  await c('POST', '/api/explore/supermarket/words', { view: 'checkout', hotspot: 'receipt' });
  // 跳转区域、不存在的区域、不存在的场景都不能收藏
  assert.equal((await c('POST', '/api/explore/supermarket/words', { view: 'entrance', hotspot: 'to-meat' })).status, 400);
  assert.equal((await c('POST', '/api/explore/supermarket/words', { view: 'meat', hotspot: 'lobster' })).status, 400);
  assert.equal((await c('POST', '/api/explore/mall/words', { view: 'meat', hotspot: 'brisket' })).status, 404);

  const phrases = (await c('GET', '/api/phrases')).body.data.list;
  assert.equal(phrases.length, 2);
  const brisket = phrases.find((p) => p.en === 'brisket');
  assert.equal(brisket.sceneTitle, '逛超市');
  assert.equal(brisket.sceneUrl, '/explore/supermarket');
  assert.match(brisket.note, /stew/);

  // 到期后出现在复习里
  db.prepare('UPDATE saved_phrases SET next_review_at = 0').run();
  const qs = (await c('GET', '/api/review?kind=phrases')).body.data.questions;
  assert.ok(qs.some((q) => q.en === 'brisket' && q.sceneTitle === '逛超市'));

  const un = await c('DELETE', '/api/explore/supermarket/words/meat/brisket');
  assert.deepEqual(un.body.data.saved, ['checkout/receipt']);
  assert.equal((await c('GET', '/api/phrases')).body.data.list.length, 1);

  // 别人看不到我的收藏
  const other = client();
  assert.deepEqual((await other('GET', '/api/explore/supermarket/saved')).body.data.saved, []);
});

test('没带 X-App 头的写请求会被拒绝', async () => {
  const res = await fetch(`${base}/api/explore/supermarket/words`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"view":"meat","hotspot":"brisket"}' });
  assert.equal(res.status, 403);
});
