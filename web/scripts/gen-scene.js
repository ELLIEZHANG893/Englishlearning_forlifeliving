// 用大模型生成一节场景课的草稿，写到 content/scenes/drafts/，人工审改后再上线
//
//   AI_API_KEY=xxx node scripts/gen-scene.js <id> <中文标题> <分类> [场景说明]
//   例：AI_API_KEY=xxx node scripts/gen-scene.js opening-a-bank-account 银行开户 办事 "第一次去银行开储蓄账户"
//
// 上线步骤：检查 drafts/<id>.json 的内容 → 移到 content/scenes/ → 把 id 加进 index.json 的 scenes
// （分类是新的就同时加进 categories）→ npm test 会校验格式
const fs = require('fs');
const path = require('path');
const aiLib = require('../../cloudfunctions/api/lib/ai');
const { normalizeScene, scenePrompt, ID_RE } = require('../server/scenes');

async function main() {
  const [id, title, category, description] = process.argv.slice(2);
  if (!id || !title || !category || !ID_RE.test(id)) {
    console.error('用法：node scripts/gen-scene.js <id（小写字母和连字符）> <中文标题> <分类> [场景说明]');
    process.exit(1);
  }
  const dir = path.join(__dirname, '..', 'content', 'scenes');
  if (fs.existsSync(path.join(dir, `${id}.json`))) {
    console.error(`场景 ${id} 已经存在`);
    process.exit(1);
  }
  console.log(`正在生成「${title}」…`);
  const raw = await aiLib.chatJson({
    model: process.env.AI_SCENE_MODEL || aiLib.config().textModel,
    timeoutMs: 60000,
    messages: [{ role: 'user', content: scenePrompt({ id, title, description, category }) }]
  });
  raw.id = id;
  raw.title = title;
  raw.category = category;
  const scene = normalizeScene(raw);
  const out = path.join(dir, 'drafts', `${id}.json`);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify(scene, null, 2) + '\n');
  console.log(`草稿已写到 ${path.relative(process.cwd(), out)}，请人工检查后再上线`);
}

main().catch((e) => {
  console.error('生成失败：', e.message);
  process.exit(1);
});
