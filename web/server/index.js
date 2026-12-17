// 启动入口。配置都走环境变量，见 web/README.md
const path = require('path');
const fs = require('fs');
const { openDb } = require('./db');
const { createApi } = require('./api');
const { createApp } = require('./app');
const { createPhotoStore } = require('./photos');
const { createRealAi, hasApiKey } = require('./ai');
const { createMockAi } = require('./mock-ai');
const { loadScenes } = require('./scenes');
const { loadPlaces } = require('./explore');

const env = process.env;
const dataDir = path.resolve(env.DATA_DIR || path.join(__dirname, '..', 'data'));
fs.mkdirSync(dataDir, { recursive: true });

const mock = env.AI_MOCK === 'true';
if (!mock && !hasApiKey()) {
  console.error('缺少 AI_API_KEY。本地体验可以先用 AI_MOCK=true npm start');
  process.exit(1);
}

const int = (v, d) => (Number.isFinite(Number(v)) && v !== '' && v != null ? Number(v) : d);
const db = openDb(path.join(dataDir, 'app.db'));
const photos = createPhotoStore(path.join(dataDir, 'photos'));
const scenes = loadScenes(path.join(__dirname, '..', 'content', 'scenes'));
const places = loadPlaces(path.join(__dirname, '..', 'content', 'explore'), {
  publicDir: path.join(__dirname, '..', 'public'),
  lessonExists: (id) => !!scenes.get(id)
});
const api = createApi({
  db,
  photos,
  scenes,
  places,
  ai: mock ? createMockAi() : createRealAi(),
  limits: {
    newUsersPerIpDaily: int(env.LIMIT_NEW_USERS_PER_IP, 20),
    detectPerIpDaily: int(env.LIMIT_DETECT_PER_IP, 60),
    detectGlobalDaily: int(env.LIMIT_DETECT_GLOBAL, 3000)
  }
});
const server = createApp({
  api,
  photos,
  scenes,
  places,
  options: { trustProxy: env.TRUST_PROXY === 'true', publicUrl: env.PUBLIC_URL || '', secureCookie: env.COOKIE_SECURE === 'true' }
});

const port = int(env.PORT, 3000);
server.listen(port, env.HOST || '0.0.0.0', () => {
  console.log(`随手拍英语 网页版已启动：http://localhost:${port}${mock ? '（AI_MOCK 假模型）' : ''}`);
  console.log(`数据目录：${dataDir}`);
});

const shutdown = () => server.close(() => { db.close(); process.exit(0); });
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
