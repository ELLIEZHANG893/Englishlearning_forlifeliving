# 随手拍英语 · 网页版

小程序功能的网页版，任何人用浏览器打开就能用：拍照 / 选图识别 → 单词卡（发音、生活例句、搭配、易混词、英美差异）→ 自动归类进卡包 → 间隔复习 → 分享链接和分享图。

- 不依赖微信，**不用注册**：第一次识别时自动建匿名账号（浏览器 Cookie）。换设备用「我的 → 生成登录码」。
- 识别提示词、模型输出清洗、额度和复习排期**直接复用** `cloudfunctions/api/lib/`，两端规则一致。
- 零依赖：Node.js ≥ 22.13 内置的 `node:sqlite` 做数据库，前端是不用构建的原生 JS。

## 本地运行

```bash
cd web
npm run dev          # AI_MOCK=true，用假模型，不需要 API Key，打开 http://localhost:3000
```

用真模型：

```bash
cd web
AI_API_KEY=你的百炼Key npm start
```

测试：`cd web && npm test`

## 环境变量

| 变量 | 说明 |
|---|---|
| `AI_API_KEY` | 必填（除非 `AI_MOCK=true`）。阿里云百炼 API Key |
| `AI_BASE_URL` / `AI_VISION_MODEL` / `AI_TEXT_MODEL` | 同小程序云函数，默认通义千问 `qwen-vl-max` / `qwen-plus` |
| `AI_MOCK` | `true` 时用假模型，本地体验用，**线上不要开** |
| `PORT` | 默认 3000 |
| `DATA_DIR` | 数据库和照片的目录，默认 `web/data`。线上要挂到持久化磁盘 |
| `PUBLIC_URL` | 网站正式地址，如 `https://example.com`。用于分享链接和分享页预览图 |
| `TRUST_PROXY` | 放在 Nginx / 负载均衡后面时设为 `true`，才能拿到用户真实 IP 和 https |
| `COOKIE_SECURE` | `true` 时 Cookie 只走 https |
| `LIMIT_NEW_USERS_PER_IP` | 同一 IP 每天最多新建账号数，默认 20 |
| `LIMIT_DETECT_PER_IP` | 同一 IP 每天最多调用识别模型次数，默认 60 |
| `LIMIT_DETECT_GLOBAL` | 全站每天最多调用识别模型次数，默认 3000，用来封顶模型费用 |

每人每天 10 次免费识别、每人每天最多 40 次模型调用，和小程序一样（`cloudfunctions/api/lib/constants.js`）。
匿名账号可以随便新建，所以网页版额外加了按 IP 和全站的上限。

## 部署

### Docker（推荐）

在**仓库根目录**：

```bash
docker build -f web/Dockerfile -t suishoupai-web .
docker run -d --name suishoupai -p 3000:3000 -v suishoupai-data:/data \
  -e AI_API_KEY=xxx -e PUBLIC_URL=https://你的域名 -e TRUST_PROXY=true -e COOKIE_SECURE=true \
  suishoupai-web
```

前面用 Nginx / Caddy 做 https 反向代理到 3000 端口，`client_max_body_size` 至少 5m。

### 面向国内用户上线前要做的

1. **服务器放国内**（阿里云 / 腾讯云轻量服务器即可），访问快、调用百炼也快。
2. **ICP 备案**：国内服务器绑定域名必须先备案，个人主体可以备案，一般 1～3 周。
3. **隐私说明**：`public/privacy.html` 是草稿，补上运营者名称和联系方式。
4. **AI 生成内容**：面向公众提供生成式 AI 服务有备案 / 登记要求，用已备案的大模型（如通义千问）接口时，按当地要求在页面上标注“内容由 AI 生成”（「我的」页底部已有）。上线前建议咨询一下当地网信部门的最新要求。
5. **备份**：`DATA_DIR` 里的 `app.db` 和 `photos/` 定期备份（SQLite 可以直接 `sqlite3 app.db ".backup backup.db"`）。

### 发音

和小程序一样用有道词典公开发音地址，加载失败时自动改用浏览器自带的语音合成。正式运营建议换成自有 TTS 服务。

## 和小程序的区别

| | 小程序 | 网页版 |
|---|---|---|
| 登录 | 微信一键登录 | 匿名账号 + 登录码换设备 |
| 数据 | 微信云数据库 / 云存储 | SQLite + 本地磁盘 |
| 分享 | 小程序转发 + 带小程序码的海报 | 公开链接 `/s/卡片ID`（可取消）+ 带网址的海报 |
| 复习提醒 | 订阅消息 | 暂无（首页显示待复习数） |
| 点数购买 | 有，默认关闭 | 暂无 |

## 目录

```
web/
  server/
    index.js       启动入口，读环境变量
    app.js         HTTP 路由、Cookie、静态文件、照片访问控制
    api.js         业务逻辑（对应云函数 index.js）
    db.js          SQLite 表结构
    photos.js      照片存储
    ai.js          真实模型（复用云函数 lib/ai.js 和 prompts.js）
    mock-ai.js     假模型
    share-page.js  公开分享页（服务端渲染，带 og 标签）
  public/          前端：index.html、app.js、js/、styles.css、privacy.html
  test/            接口级测试（内存数据库 + 假模型）
```
