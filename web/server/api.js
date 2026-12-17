// 网页版业务逻辑。与小程序云函数 cloudfunctions/api/index.js 一一对应，
// 额度、复习排期、模型输出清洗等规则直接复用云函数的 lib/，保证两端一致
const crypto = require('crypto');
const LIB = '../../cloudfunctions/api/lib/';
const { CATEGORIES, PLACES, FREE_DAILY } = require(LIB + 'constants');
const { beijingDate, addDays } = require(LIB + 'time');
const { summarize, chargeSource } = require(LIB + 'quota');
const { wordKey } = require(LIB + 'words');
const { normalizeDetection, normalizeDetail } = require(LIB + 'normalize');
const { MASTERED_STAGE, schedule, nextStreak, currentStreak, buildQuestion } = require(LIB + 'review');
const { tx } = require('./db');
const { sniff, MAX_IMAGE_BYTES } = require('./photos');

class AppError extends Error {
  constructor(code, message, extra, status) { super(message); this.code = code; this.extra = extra; this.status = status || 400; }
}

const PAGE_SIZE = 20;
const REVIEW_LIMIT = 20;
const POOL_SIZE = 100;
const PHRASE_REVIEW_LIMIT = 10;

const newId = () => crypto.randomBytes(9).toString('base64url');
const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');
const photoUrl = (name) => (name ? `/photos/${name}` : '');
const parse = (s, fallback) => { try { return s ? JSON.parse(s) : fallback; } catch (e) { return fallback; } };

// 登录码：16 位，去掉易混字符，按 4 位一组显示
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function newLoginCode() {
  const bytes = crypto.randomBytes(16);
  let s = '';
  for (const b of bytes) s += CODE_CHARS[b % CODE_CHARS.length];
  return s.match(/.{4}/g).join('-');
}
const normalizeCode = (code) => String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

function createApi({ db, ai, photos, scenes, places, limits = {} }) {
  const L = Object.assign({
    newUsersPerIpDaily: 20, // 同一 IP 每天最多新建的匿名账号
    detectPerIpDaily: 60, // 同一 IP 每天最多调用识别模型的次数
    detectGlobalDaily: 3000 // 全站每天最多调用识别模型的次数（成本上限）
  }, limits);

  const q = (sql) => db.prepare(sql);

  // ---------- 用户与登录 ----------

  function userView(row) {
    return row && { dailyDate: row.daily_date, dailyUsed: row.daily_used, detectCount: row.detect_count, points: row.points, streak: row.streak, lastStudyDate: row.last_study_date };
  }
  const quotaView = (row, today) => summarize(userView(row), today, false);

  // 取用户；跨天则重置当日计数
  function loadUser(userId, today = beijingDate()) {
    const row = q('SELECT * FROM users WHERE id = ?').get(userId);
    if (!row) return null;
    if (row.daily_date !== today) {
      q('UPDATE users SET daily_date = ?, daily_used = 0, detect_count = 0 WHERE id = ?').run(today, userId);
      Object.assign(row, { daily_date: today, daily_used: 0, detect_count: 0 });
    }
    return row;
  }

  function bumpIp(ip, kind, cap) {
    const day = beijingDate();
    const row = q('SELECT count FROM ip_usage WHERE ip = ? AND day = ? AND kind = ?').get(ip, day, kind);
    if (row && row.count >= cap) return false;
    q(`INSERT INTO ip_usage (ip, day, kind, count) VALUES (?, ?, ?, 1)
       ON CONFLICT (ip, day, kind) DO UPDATE SET count = count + 1`).run(ip, day, kind);
    return true;
  }

  function bumpGlobal(kind, cap) {
    const day = beijingDate();
    const row = q('SELECT count FROM daily_usage WHERE day = ? AND kind = ?').get(day, kind);
    if (row && row.count >= cap) return false;
    q(`INSERT INTO daily_usage (day, kind, count) VALUES (?, ?, 1)
       ON CONFLICT (day, kind) DO UPDATE SET count = count + 1`).run(day, kind);
    return true;
  }

  function newSession(userId) {
    const token = crypto.randomBytes(32).toString('base64url');
    const t = Date.now();
    q('INSERT INTO sessions (token_hash, user_id, created_at, last_seen_at) VALUES (?, ?, ?, ?)').run(sha256(token), userId, t, t);
    return token;
  }

  // 第一次需要保存数据时才建匿名账号，避免每个访客、爬虫都建一个
  function createUser(ip) {
    if (!bumpIp(ip, 'new_user', L.newUsersPerIpDaily)) throw new AppError('RATE_LIMITED', '这个网络今天新建的账号太多了，明天再试吧', null, 429);
    const id = newId();
    q('INSERT INTO users (id, daily_date, created_ip, created_at) VALUES (?, ?, ?, ?)').run(id, beijingDate(), ip, Date.now());
    return { userId: id, token: newSession(id) };
  }

  function userFromToken(token) {
    if (!token) return null;
    const h = sha256(token);
    const s = q('SELECT user_id, last_seen_at FROM sessions WHERE token_hash = ?').get(h);
    if (!s) return null;
    if (Date.now() - s.last_seen_at > 3600 * 1000) q('UPDATE sessions SET last_seen_at = ? WHERE token_hash = ?').run(Date.now(), h);
    return s.user_id;
  }

  // 生成新的登录码（旧的立即失效），在别的设备上输入就能登录同一个账号
  function createLoginCode(userId) {
    const code = newLoginCode();
    q('UPDATE users SET login_code_hash = ? WHERE id = ?').run(sha256(normalizeCode(code)), userId);
    return { code };
  }

  function loginWithCode(ip, { code }) {
    if (!bumpIp(ip, 'login_try', 30)) throw new AppError('RATE_LIMITED', '尝试次数太多了，明天再试吧', null, 429);
    const c = normalizeCode(code);
    const row = c.length === 16 && q('SELECT id FROM users WHERE login_code_hash = ?').get(sha256(c));
    if (!row) throw new AppError('BAD_CODE', '登录码不对，检查一下再试');
    return { userId: row.id, token: newSession(row.id) };
  }

  function logout(token) {
    if (token) q('DELETE FROM sessions WHERE token_hash = ?').run(sha256(token));
    return { ok: true };
  }

  // 注销：删除账号和所有卡片、照片
  function deleteAccount(userId) {
    const names = new Set([
      ...q('SELECT photo FROM cards WHERE user_id = ?').all(userId).map((r) => r.photo),
      ...q('SELECT photo FROM recognitions WHERE user_id = ?').all(userId).map((r) => r.photo)
    ]);
    tx(db, () => {
      q('DELETE FROM card_decks WHERE card_id IN (SELECT id FROM cards WHERE user_id = ?)').run(userId);
      q('DELETE FROM cards WHERE user_id = ?').run(userId);
      q('DELETE FROM decks WHERE user_id = ?').run(userId);
      q('DELETE FROM saved_phrases WHERE user_id = ?').run(userId);
      q('DELETE FROM recognitions WHERE user_id = ?').run(userId);
      q('DELETE FROM sessions WHERE user_id = ?').run(userId);
      q('DELETE FROM users WHERE id = ?').run(userId);
    });
    names.forEach((n) => photos.remove(n));
    return { deleted: true };
  }

  const yesterdayOf = () => beijingDate(addDays(new Date(), -1));

  // 学了新词或完成复习都算当天学习过
  function touchStreak(userId, today) {
    const row = q('SELECT * FROM users WHERE id = ?').get(userId);
    if (!row || row.last_study_date === today) return;
    const s = nextStreak(userView(row), today, yesterdayOf());
    q('UPDATE users SET streak = ?, last_study_date = ? WHERE id = ?').run(s.streak, s.lastStudyDate, userId);
  }

  // ---------- 卡片序列化 ----------

  function cardView(r, full) {
    const detail = parse(r.detail, {});
    const v = {
      cardId: r.id,
      en: r.en,
      zh: r.zh,
      photoUrl: photoUrl(r.photo),
      bbox: parse(r.bbox, null),
      phonetic: detail.phonetic || {},
      review: { stage: r.stage, nextReviewAt: r.next_review_at, mastered: r.stage >= MASTERED_STAGE }
    };
    if (full) {
      Object.assign(v, {
        detail, category: r.category, place: r.place, shared: !!r.shared,
        encounterCount: r.encounter_count, createdAt: r.created_at
      });
    }
    return v;
  }

  function ownedCard(userId, cardId) {
    const r = typeof cardId === 'string' && q('SELECT * FROM cards WHERE id = ?').get(cardId);
    if (!r || r.user_id !== userId) throw new AppError('NOT_FOUND', '卡片不存在', null, 404);
    return r;
  }

  // ---------- 首页 ----------

  function getProfile(userId) {
    const today = beijingDate();
    const user = userId && loadUser(userId, today);
    if (!user) {
      // 还没建账号的访客
      return {
        loggedIn: false,
        quota: summarize(null, today, false),
        voice: 'us',
        stats: { cardCount: 0, phraseCount: 0, dueCount: 0, masteredCount: 0, streak: 0 },
        recent: []
      };
    }
    const now = Date.now();
    const s = q(`SELECT COUNT(*) AS total,
                        COALESCE(SUM(next_review_at <= ?), 0) AS due,
                        COALESCE(SUM(stage >= ?), 0) AS mastered
                 FROM cards WHERE user_id = ?`).get(now, MASTERED_STAGE, userId);
    const ph = q(`SELECT COUNT(*) AS total, COALESCE(SUM(next_review_at <= ?), 0) AS due
                  FROM saved_phrases WHERE user_id = ?`).get(now, userId);
    const recent = q('SELECT * FROM cards WHERE user_id = ? ORDER BY created_at DESC LIMIT 6').all(userId).map((r) => cardView(r));
    return {
      loggedIn: true,
      quota: quotaView(user, today),
      voice: user.voice,
      stats: {
        cardCount: s.total,
        phraseCount: ph.total,
        dueCount: s.due + ph.due,
        masteredCount: s.mastered,
        streak: currentStreak(userView(user), today, yesterdayOf())
      },
      recent
    };
  }

  // ---------- 识别 ----------

  async function recognize(userId, { image, imageWidth, imageHeight, ip }) {
    if (!Buffer.isBuffer(image) || !image.length) throw new AppError('BAD_REQUEST', '图片无效');
    if (image.length > MAX_IMAGE_BYTES) throw new AppError('BAD_REQUEST', '图片太大了，换一张试试');
    const kind = sniff(image);
    if (!kind) throw new AppError('BAD_REQUEST', '只支持 JPG、PNG、WebP 图片');

    const today = beijingDate();
    const user = loadUser(userId, today);
    const quota = quotaView(user, today);
    if (!quota.canRecognize) throw new AppError('QUOTA_EXCEEDED', '今日免费次数已用完，明天再来吧', { quota });
    if (quota.detectLimitReached) throw new AppError('DETECT_LIMIT', '今天识别得太多啦，休息一下明天再来');
    if (!bumpIp(ip, 'detect', L.detectPerIpDaily)) throw new AppError('DETECT_LIMIT', '这个网络今天识别得太多啦，明天再来', null, 429);
    if (!bumpGlobal('detect', L.detectGlobalDaily)) throw new AppError('BUSY', '今天用的人太多了，明天再来吧', null, 503);

    // 先记一次调用（不论成功与否），用于防刷
    q('UPDATE users SET detect_count = detect_count + 1 WHERE id = ?').run(userId);

    const photo = photos.save(image, kind.ext);
    let raw;
    try {
      raw = await ai.detect({ base64: image.toString('base64'), mime: kind.mime });
    } catch (e) {
      console.error('detect failed', e.message);
      photos.remove(photo);
      throw new AppError('AI_ERROR', '识别服务开小差了，请稍后再试', null, 502);
    }

    const w = Number(imageWidth) || 0;
    const h = Number(imageHeight) || 0;
    const det = normalizeDetection(raw, { imageWidth: w, imageHeight: h });
    if (!det.objects.length) {
      photos.remove(photo);
      throw new AppError('NOT_RECOGNIZED', '没看清，换个角度再拍一次');
    }

    // 标出已经学过的词
    const learnedMap = {};
    for (const o of det.objects) {
      const c = q('SELECT id FROM cards WHERE user_id = ? AND word_key = ?').get(userId, o.en);
      if (c) learnedMap[o.en] = c.id;
    }
    const objects = det.objects.map((o) => Object.assign({}, o, { learnedCardId: learnedMap[o.en] || null }));
    const id = newId();
    q(`INSERT INTO recognitions (id, user_id, photo, place, objects, image_width, image_height, charged, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`).run(id, userId, photo, det.place, JSON.stringify(objects), w, h, Date.now());
    return { recognitionId: id, photoUrl: photoUrl(photo), place: det.place, objects };
  }

  function getRecognition(userId, { recognitionId }) {
    const rec = typeof recognitionId === 'string' && q('SELECT * FROM recognitions WHERE id = ?').get(recognitionId);
    if (!rec || rec.user_id !== userId) throw new AppError('NOT_FOUND', '识别记录不存在', null, 404);
    return { recognitionId: rec.id, photoUrl: photoUrl(rec.photo), place: rec.place, objects: parse(rec.objects, []), charged: !!rec.charged };
  }

  // 取单词详情：先查全局缓存，没有再让模型生成并写入缓存
  async function getWordDetail(en, zh) {
    const key = wordKey(en);
    const hit = q('SELECT detail FROM words WHERE word_key = ?').get(key);
    if (hit) return parse(hit.detail, null);
    let detail;
    try {
      detail = normalizeDetail(await ai.detail(key, zh), key, zh);
    } catch (e) {
      console.error('detail failed', key, e.message);
      throw new AppError('AI_ERROR', '生成单词详情失败，请稍后再试', null, 502);
    }
    q('INSERT OR IGNORE INTO words (word_key, detail, created_at) VALUES (?, ?, ?)').run(key, JSON.stringify(detail), Date.now());
    return detail;
  }

  // 扣一次：优先免费次数，其次点数。用条件更新防止并发超扣
  function chargeOnce(userId, today, user) {
    if (chargeSource(userView(user), today) === 'free') {
      const r = q('UPDATE users SET daily_used = daily_used + 1 WHERE id = ? AND daily_date = ? AND daily_used < ?').run(userId, today, FREE_DAILY);
      if (r.changes === 1) return 'free';
    }
    const r = q('UPDATE users SET points = points - 1 WHERE id = ? AND points > 0').run(userId);
    return r.changes === 1 ? 'points' : null;
  }

  // 用户确认要学的物品 → 生成详情 → 存入卡包。一次识别最多扣 1 次，已学过的词不扣
  async function saveSelections(userId, { recognitionId, selections }) {
    const rec = typeof recognitionId === 'string' && q('SELECT * FROM recognitions WHERE id = ?').get(recognitionId);
    if (!rec || rec.user_id !== userId) throw new AppError('NOT_FOUND', '识别记录不存在', null, 404);
    if (!Array.isArray(selections) || !selections.length) throw new AppError('BAD_REQUEST', '请至少选择一个物品');
    const objects = parse(rec.objects, []);

    // 解析选择：可以选识别结果本身，也可以选它的候选叫法
    const picks = [];
    const seen = new Set();
    for (const s of selections.slice(0, objects.length)) {
      const obj = objects[s && s.index];
      if (!obj) continue;
      const alt = s.en && s.en !== obj.en ? obj.alternatives.find((a) => a.en === s.en) : null;
      if (s.en && s.en !== obj.en && !alt) continue;
      const en = alt ? alt.en : obj.en;
      if (seen.has(en)) continue;
      seen.add(en);
      picks.push({ en, zh: alt ? alt.zh : obj.zh, obj });
    }
    if (!picks.length) throw new AppError('BAD_REQUEST', '请至少选择一个物品');

    const existingMap = {};
    for (const p of picks) {
      const c = q('SELECT id FROM cards WHERE user_id = ? AND word_key = ?').get(userId, p.en);
      if (c) existingMap[p.en] = c.id;
    }
    const toCreate = picks.filter((p) => !existingMap[p.en]);

    const today = beijingDate();
    let user = loadUser(userId, today);
    if (toCreate.length && !rec.charged && !chargeSource(userView(user), today)) {
      throw new AppError('QUOTA_EXCEEDED', '今日免费次数已用完，明天再来吧', { quota: quotaView(user, today) });
    }

    // 先生成详情（失败不扣次数）
    const details = await Promise.all(toCreate.map((p) => getWordDetail(p.en, p.zh)));

    if (toCreate.length) {
      const mark = q('UPDATE recognitions SET charged = 1 WHERE id = ? AND charged = 0').run(recognitionId);
      if (mark.changes === 1) {
        user = loadUser(userId, today);
        if (!chargeOnce(userId, today, user)) {
          q('UPDATE recognitions SET charged = 0 WHERE id = ?').run(recognitionId);
          user = loadUser(userId, today);
          throw new AppError('QUOTA_EXCEEDED', '今日免费次数已用完，明天再来吧', { quota: quotaView(user, today) });
        }
      }
    }

    const now = Date.now();
    const result = [];
    for (const p of picks) {
      if (existingMap[p.en]) {
        // 同一次识别重复保存只记一次"再次遇见"
        q(`UPDATE cards SET encounter_count = encounter_count + 1, last_recognition_id = ?
           WHERE id = ? AND COALESCE(last_recognition_id, '') != ?`).run(recognitionId, existingMap[p.en], recognitionId);
        result.push({ cardId: existingMap[p.en], en: p.en, isNew: false });
        continue;
      }
      const detail = details[toCreate.indexOf(p)];
      const id = newId();
      const r = q(`INSERT OR IGNORE INTO cards (id, user_id, word_key, en, zh, category, place, photo, bbox, recognition_id,
                     last_recognition_id, detail, encounter_count, stage, next_review_at, created_at)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 0, ?, ?)`)
        .run(id, userId, p.en, p.en, detail.zh || p.zh, p.obj.category, rec.place, rec.photo,
          JSON.stringify(p.obj.bbox), recognitionId, recognitionId, JSON.stringify(detail), addDays(new Date(now), 1).getTime(), now);
      if (r.changes === 1) result.push({ cardId: id, en: p.en, isNew: true });
      else result.push({ cardId: q('SELECT id FROM cards WHERE user_id = ? AND word_key = ?').get(userId, p.en).id, en: p.en, isNew: false });
    }

    if (result.some((c) => c.isNew)) touchStreak(userId, today);
    user = loadUser(userId, today);
    return { cards: result, place: rec.place, quota: quotaView(user, today) };
  }

  // ---------- 卡片与卡包 ----------

  function deckIdsOf(cardId) {
    return q('SELECT deck_id FROM card_decks WHERE card_id = ?').all(cardId).map((r) => r.deck_id);
  }

  function getCard(userId, { cardId }) {
    const r = ownedCard(userId, cardId);
    const ids = deckIdsOf(r.id);
    const decks = ids.length
      ? q(`SELECT id, name FROM decks WHERE user_id = ? AND id IN (${ids.map(() => '?').join(',')})`).all(userId, ...ids).map((d) => ({ deckId: d.id, name: d.name }))
      : [];
    const user = loadUser(userId);
    return { card: Object.assign(cardView(r, true), { deckIds: ids }), decks, voice: user.voice };
  }

  const modeField = (mode) => (mode === 'place' ? 'place' : 'category');

  function listDecks(userId, { mode }) {
    const field = modeField(mode);
    const order = field === 'place' ? PLACES : CATEGORIES;
    const system = q(`SELECT ${field} AS name, COUNT(*) AS count, COALESCE(SUM(next_review_at <= ?), 0) AS due
                      FROM cards WHERE user_id = ? GROUP BY ${field}`).all(Date.now(), userId)
      .map((g) => ({ name: g.name, count: g.count, due: g.due }))
      .sort((a, b) => order.indexOf(a.name) - order.indexOf(b.name));
    const custom = q(`SELECT d.id, d.name, COUNT(cd.card_id) AS count FROM decks d
                      LEFT JOIN card_decks cd ON cd.deck_id = d.id
                      WHERE d.user_id = ? GROUP BY d.id ORDER BY d.created_at ASC`).all(userId)
      .map((d) => ({ deckId: d.id, name: d.name, count: d.count }));
    return { mode: field, system, custom };
  }

  // 卡包筛选条件：自定义卡包 / 系统卡包（类别或地点）/ 全部
  function filterSql(userId, { mode, name, deckId }) {
    if (deckId) return { sql: 'user_id = ? AND id IN (SELECT card_id FROM card_decks WHERE deck_id = ?)', args: [userId, String(deckId)] };
    if (name) return { sql: `user_id = ? AND ${modeField(mode)} = ?`, args: [userId, String(name)] };
    return { sql: 'user_id = ?', args: [userId] };
  }

  function listCards(userId, input) {
    const { sql, args } = filterSql(userId, input);
    const order = input.sort === 'old' ? 'created_at ASC' : input.sort === 'weak' ? 'stage ASC, next_review_at ASC' : 'created_at DESC';
    const skip = Math.max(0, Number(input.skip) || 0);
    const rows = q(`SELECT * FROM cards WHERE ${sql} ORDER BY ${order} LIMIT ? OFFSET ?`).all(...args, PAGE_SIZE, skip);
    return { list: rows.map((r) => cardView(r)), hasMore: rows.length === PAGE_SIZE };
  }

  function updateCard(userId, { cardId, category, place, deckIds }) {
    ownedCard(userId, cardId);
    if (category !== undefined) {
      if (!CATEGORIES.includes(category)) throw new AppError('BAD_REQUEST', '类别无效');
      q('UPDATE cards SET category = ? WHERE id = ?').run(category, cardId);
    }
    if (place !== undefined) {
      if (!PLACES.includes(place)) throw new AppError('BAD_REQUEST', '地点无效');
      q('UPDATE cards SET place = ? WHERE id = ?').run(place, cardId);
    }
    if (deckIds !== undefined) {
      const ids = Array.isArray(deckIds) ? [...new Set(deckIds.filter((d) => typeof d === 'string'))] : [];
      for (const id of ids) {
        if (!q('SELECT 1 FROM decks WHERE id = ? AND user_id = ?').get(id, userId)) throw new AppError('BAD_REQUEST', '卡包无效');
      }
      tx(db, () => {
        q('DELETE FROM card_decks WHERE card_id = ?').run(cardId);
        ids.forEach((id) => q('INSERT INTO card_decks (card_id, deck_id) VALUES (?, ?)').run(cardId, id));
      });
    }
    return { updated: true };
  }

  function createDeck(userId, { name }) {
    const n = typeof name === 'string' ? name.trim() : '';
    if (!n || n.length > 20) throw new AppError('BAD_REQUEST', '卡包名 1～20 个字');
    if (q('SELECT 1 FROM decks WHERE user_id = ? AND name = ?').get(userId, n)) throw new AppError('BAD_REQUEST', '已经有同名卡包了');
    if (q('SELECT COUNT(*) AS n FROM decks WHERE user_id = ?').get(userId).n >= 50) throw new AppError('BAD_REQUEST', '卡包太多了，先删掉一些吧');
    const id = newId();
    q('INSERT INTO decks (id, user_id, name, created_at) VALUES (?, ?, ?, ?)').run(id, userId, n, Date.now());
    return { deckId: id, name: n };
  }

  function deleteDeck(userId, { deckId }) {
    const r = q('DELETE FROM decks WHERE id = ? AND user_id = ?').run(String(deckId || ''), userId);
    if (!r.changes) throw new AppError('NOT_FOUND', '卡包不存在', null, 404);
    return { deleted: true };
  }

  function deleteCard(userId, { cardId }) {
    const r = ownedCard(userId, cardId);
    q('DELETE FROM cards WHERE id = ?').run(r.id);
    // 照片没有别的卡片在用了就一起删掉
    if (!q('SELECT 1 FROM cards WHERE photo = ?').get(r.photo)) {
      q('DELETE FROM recognitions WHERE photo = ?').run(r.photo);
      photos.remove(r.photo);
    }
    return { deleted: true };
  }

  function setVoice(userId, { voice }) {
    if (voice !== 'us' && voice !== 'uk') throw new AppError('BAD_REQUEST', '发音偏好无效');
    q('UPDATE users SET voice = ? WHERE id = ?').run(voice, userId);
    return { voice };
  }

  // ---------- 复习 ----------

  function asPoolItem(r) {
    return { _id: r.id, wordKey: r.word_key, en: r.en, zh: r.zh, fileID: photoUrl(r.photo), detail: { phonetic: parse(r.detail, {}).phonetic || {} } };
  }

  // 复习：不限定卡包时单词和收藏的句子一起复习；kind=phrases 只复习句子；限定卡包时只复习单词
  function getReviewSession(userId, input) {
    const { sql, args } = filterSql(userId, input);
    const n = Math.min(REVIEW_LIMIT, Math.max(1, Number(input.limit) || REVIEW_LIMIT));
    const onlyPhrases = input.kind === 'phrases';
    const withPhrases = onlyPhrases || (!input.deckId && !input.name);
    const now = Date.now();
    const due = onlyPhrases ? [] : q(`SELECT * FROM cards WHERE ${sql} AND next_review_at <= ? ORDER BY next_review_at ASC LIMIT ?`).all(...args, now, n);
    const duePhrases = withPhrases
      ? q('SELECT * FROM saved_phrases WHERE user_id = ? AND next_review_at <= ? ORDER BY next_review_at ASC LIMIT ?')
        .all(userId, now, onlyPhrases ? n : PHRASE_REVIEW_LIMIT)
      : [];
    const pool = due.length ? q('SELECT * FROM cards WHERE user_id = ? ORDER BY created_at DESC LIMIT ?').all(userId, POOL_SIZE).map(asPoolItem) : [];
    const user = loadUser(userId);
    const phraseQs = duePhrases.map((r) => {
      const src = sourceInfo(r.scene_id);
      return { type: 'phrase', phraseId: r.id, en: r.en, zh: r.zh, note: r.note, sceneId: r.scene_id, sceneTitle: src.title };
    });
    return {
      voice: user.voice,
      questions: due.map((r) => {
        const qn = buildQuestion(asPoolItem(r), pool);
        qn.photoUrl = qn.fileID;
        delete qn.fileID;
        if (qn.options) qn.options = qn.options.map((o) => (o.fileID ? { cardId: o.cardId, en: o.en, photoUrl: o.fileID } : o));
        return qn;
      }).concat(phraseQs)
    };
  }

  function submitReview(userId, { cardId, phraseId, grade }) {
    if (phraseId !== undefined) return submitPhraseReview(userId, { phraseId, grade });
    const r = ownedCard(userId, cardId);
    let review;
    try {
      review = schedule({ stage: r.stage, correct: r.correct, wrong: r.wrong }, grade);
    } catch (e) {
      throw new AppError('BAD_REQUEST', '复习结果无效');
    }
    q('UPDATE cards SET stage = ?, next_review_at = ?, last_reviewed_at = ?, correct = ?, wrong = ? WHERE id = ?')
      .run(review.stage, review.nextReviewAt.getTime(), review.lastReviewedAt.getTime(), review.correct, review.wrong, r.id);
    touchStreak(userId, beijingDate());
    return { stage: review.stage, nextReviewAt: review.nextReviewAt.getTime(), mastered: review.stage >= MASTERED_STAGE };
  }

  // ---------- 场景课：收藏句子 ----------

  // 收藏的来源：场景课（scene_id 就是场景 id）或可探索场景（scene_id 为 explore:地点 id）
  const EXPLORE_PREFIX = 'explore:';
  function sourceInfo(sceneId) {
    if (sceneId.startsWith(EXPLORE_PREFIX)) {
      const p = places && places.get(sceneId.slice(EXPLORE_PREFIX.length));
      return p ? { title: p.title, icon: p.icon, url: `/explore/${p.id}` } : { title: '', icon: '🔎', url: '/scenes' };
    }
    const scene = scenes && scenes.get(sceneId);
    return scene ? { title: scene.title, icon: scene.icon, url: `/scenes/${scene.id}` } : { title: '', icon: '💬', url: '/scenes' };
  }

  function sceneOf(sceneId) {
    const scene = typeof sceneId === 'string' && scenes && scenes.get(sceneId);
    if (!scene) throw new AppError('NOT_FOUND', '场景不存在', null, 404);
    return scene;
  }

  // 这个场景里我收藏了哪几句（按句子内容对，内容改版后也不会错位）
  function getSavedInScene(userId, { sceneId }) {
    const scene = sceneOf(sceneId);
    if (!userId) return { saved: [] };
    const mine = new Set(q('SELECT en FROM saved_phrases WHERE user_id = ? AND scene_id = ?').all(userId, scene.id).map((r) => r.en));
    return { saved: scene.phrases.map((p, i) => (mine.has(p.en) ? i : -1)).filter((i) => i >= 0) };
  }

  // 收藏一句或全部；只收 index 指向的内容，不接受客户端传来的文字
  function savePhrases(userId, { sceneId, index }) {
    const scene = sceneOf(sceneId);
    const picks = index === 'all' ? scene.phrases : [scene.phrases[Number(index)]].filter(Boolean);
    if (!picks.length || (index !== 'all' && !Number.isInteger(Number(index)))) throw new AppError('BAD_REQUEST', '句子不存在');
    const now = Date.now();
    const next = addDays(new Date(now), 1).getTime();
    let added = 0;
    tx(db, () => {
      for (const p of picks) {
        added += q(`INSERT OR IGNORE INTO saved_phrases (id, user_id, scene_id, en, zh, note, stage, next_review_at, created_at)
                    VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)`).run(newId(), userId, scene.id, p.en, p.zh, p.note || '', next, now).changes;
      }
    });
    if (added) touchStreak(userId, beijingDate());
    return Object.assign({ added }, getSavedInScene(userId, { sceneId: scene.id }));
  }

  function unsavePhrase(userId, { sceneId, index }) {
    const scene = sceneOf(sceneId);
    const p = scene.phrases[Number(index)];
    if (!p) throw new AppError('BAD_REQUEST', '句子不存在');
    q('DELETE FROM saved_phrases WHERE user_id = ? AND scene_id = ? AND en = ?').run(userId, scene.id, p.en);
    return getSavedInScene(userId, { sceneId: scene.id });
  }

  function listPhrases(userId) {
    const now = Date.now();
    return {
      list: q('SELECT * FROM saved_phrases WHERE user_id = ? ORDER BY created_at DESC').all(userId).map((r) => {
        const src = sourceInfo(r.scene_id);
        return {
          phraseId: r.id, en: r.en, zh: r.zh, note: r.note, sceneId: r.scene_id,
          sceneTitle: src.title, sceneIcon: src.icon, sceneUrl: src.url,
          review: { stage: r.stage, due: r.next_review_at <= now, mastered: r.stage >= MASTERED_STAGE }
        };
      })
    };
  }

  // ---------- 可探索场景：收藏图上点到的词 ----------

  function placeOf(placeId) {
    const p = typeof placeId === 'string' && places && places.get(placeId);
    if (!p) throw new AppError('NOT_FOUND', '场景不存在', null, 404);
    return p;
  }

  // 返回已收藏的 "视角/区域" 列表
  function getSavedInPlace(userId, { placeId }) {
    const p = placeOf(placeId);
    if (!userId) return { saved: [] };
    const mine = new Set(q('SELECT en FROM saved_phrases WHERE user_id = ? AND scene_id = ?').all(userId, EXPLORE_PREFIX + p.id).map((r) => r.en));
    return { saved: places.words(p).filter((w) => mine.has(w.en)).map((w) => `${w.view}/${w.id}`) };
  }

  function saveWord(userId, { placeId, view, hotspot }) {
    const p = placeOf(placeId);
    const w = places.findWord(p, String(view || ''), String(hotspot || ''));
    if (!w) throw new AppError('BAD_REQUEST', '这里没有可以收藏的词');
    const now = Date.now();
    const note = [w.note, w.example ? `${w.example.en}（${w.example.zh}）` : ''].filter(Boolean).join(' · ').slice(0, 300);
    const r = q(`INSERT OR IGNORE INTO saved_phrases (id, user_id, scene_id, en, zh, note, stage, next_review_at, created_at)
                 VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)`).run(newId(), userId, EXPLORE_PREFIX + p.id, w.en, w.zh, note, addDays(new Date(now), 1).getTime(), now);
    if (r.changes) touchStreak(userId, beijingDate());
    return Object.assign({ added: r.changes }, getSavedInPlace(userId, { placeId: p.id }));
  }

  function unsaveWord(userId, { placeId, view, hotspot }) {
    const p = placeOf(placeId);
    const w = places.findWord(p, String(view || ''), String(hotspot || ''));
    if (!w) throw new AppError('BAD_REQUEST', '这里没有可以收藏的词');
    q('DELETE FROM saved_phrases WHERE user_id = ? AND scene_id = ? AND en = ?').run(userId, EXPLORE_PREFIX + p.id, w.en);
    return getSavedInPlace(userId, { placeId: p.id });
  }

  function deletePhrase(userId, { phraseId }) {
    const r = q('DELETE FROM saved_phrases WHERE id = ? AND user_id = ?').run(String(phraseId || ''), userId);
    if (!r.changes) throw new AppError('NOT_FOUND', '句子不存在', null, 404);
    return { deleted: true };
  }

  function submitPhraseReview(userId, { phraseId, grade }) {
    const r = typeof phraseId === 'string' && q('SELECT * FROM saved_phrases WHERE id = ?').get(phraseId);
    if (!r || r.user_id !== userId) throw new AppError('NOT_FOUND', '句子不存在', null, 404);
    let review;
    try {
      review = schedule({ stage: r.stage, correct: r.correct, wrong: r.wrong }, grade);
    } catch (e) {
      throw new AppError('BAD_REQUEST', '复习结果无效');
    }
    q('UPDATE saved_phrases SET stage = ?, next_review_at = ?, last_reviewed_at = ?, correct = ?, wrong = ? WHERE id = ?')
      .run(review.stage, review.nextReviewAt.getTime(), review.lastReviewedAt.getTime(), review.correct, review.wrong, r.id);
    touchStreak(userId, beijingDate());
    return { stage: review.stage, nextReviewAt: review.nextReviewAt.getTime(), mastered: review.stage >= MASTERED_STAGE };
  }

  // ---------- 分享 ----------

  // 公开给别人看的字段（不含复习记录、卡包等个人数据）
  function publicCard(r) {
    const d = parse(r.detail, {});
    return {
      cardId: r.id, en: r.en, zh: r.zh, photoUrl: photoUrl(r.photo),
      phonetic: d.phonetic || {}, examples: d.examples || [], collocations: d.collocations || [],
      confusables: d.confusables || null, usUk: d.usUk || null
    };
  }

  function shareCard(userId, { cardId }) {
    const r = ownedCard(userId, cardId);
    if (!r.shared) q('UPDATE cards SET shared = 1 WHERE id = ?').run(r.id);
    return { shared: true, card: publicCard(r) };
  }

  function unshareCard(userId, { cardId }) {
    const r = ownedCard(userId, cardId);
    q('UPDATE cards SET shared = 0 WHERE id = ?').run(r.id);
    return { shared: false };
  }

  // 只有主人分享过的卡片别人才能看
  function getSharedCard(userId, { cardId }) {
    const r = typeof cardId === 'string' && q('SELECT * FROM cards WHERE id = ?').get(cardId);
    const isOwner = !!r && !!userId && r.user_id === userId;
    if (!r || (!r.shared && !isOwner)) throw new AppError('NOT_FOUND', '这张卡片不存在或没有公开', null, 404);
    return Object.assign(publicCard(r), { isOwner });
  }

  // 照片能不能被当前访问者看到：自己的，或者属于公开分享的卡片
  function canViewPhoto(userId, name) {
    if (userId) {
      if (q('SELECT 1 FROM cards WHERE photo = ? AND user_id = ?').get(name, userId)) return true;
      if (q('SELECT 1 FROM recognitions WHERE photo = ? AND user_id = ?').get(name, userId)) return true;
    }
    return !!q('SELECT 1 FROM cards WHERE photo = ? AND shared = 1').get(name);
  }

  return {
    createUser, userFromToken, createLoginCode, loginWithCode, logout, deleteAccount,
    getProfile, recognize, getRecognition, saveSelections,
    getCard, listDecks, listCards, updateCard, createDeck, deleteDeck, deleteCard, setVoice,
    getReviewSession, submitReview,
    getSavedInScene, savePhrases, unsavePhrase, listPhrases, deletePhrase,
    getSavedInPlace, saveWord, unsaveWord,
    shareCard, unshareCard, getSharedCard, publicCard, canViewPhoto
  };
}

module.exports = { createApi, AppError, newLoginCode, normalizeCode };
