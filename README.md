# CityMate · 城市同频（基于高德开放平台 × AI Agent 的城市探索与社交平台）

**CityMate（城市同频）** 是一个以高德地图开放平台为空间基础设施、以二次元 Avatar 为个性表达、以专用 AI 旅行 Agent 为智能决策引擎、以兴趣社交与线下活动为连接纽带的响应式 Web 平台。

> 让每一次出发，都能遇见有趣的人。

---

## 核心功能模块

1. **首页 Discover**
   - 品牌主视觉与自然语言 **AI 旅行规划入口**
   - 热门城市切换（杭州 / 上海 / 成都 / 北京）
   - 热门线下活动组局、推荐同频旅行搭子、城市动态与合作商家优惠（明确标注「商家合作」）
2. **地图探索 Explore（三模式）**
   - **探索模式 (POI)**：高德 POI 检索、8 大探索领域雷达、随机盲盒、步行/骑行/驾车路线规划、足迹与收藏
   - **社交模式 (活动/Avatar)**：地图上的实时活动标记、一键发起线下活动、公开模糊区域的用户二次元形象（默认不暴露精确实时定位）
   - **数据模式 (热度/商业)**：城市热点密度可视化、商圈饱和度与选址机会洞察报告
3. **专用 AI 旅行 Agent（`/api/v1/agent/chat`）**
   - 自动解析目的地、天数、预算、兴趣标签与交通偏好
   - 真实调用高德 POI 搜索、路线规划（含公交/步行/骑行/驾车）与实时天气
   - 关联 CityMate 平台招募中的活动与同频搭子推荐
   - 输出带明确预算依据的可编辑行程，支持一键保存至「我的旅行计划」
   - **防幻觉约束**：严禁虚构不存在的景点、商家与活动，支持配置 OpenAI 兼容大模型进一步润色
4. **二次元 Avatar 形象工作室**
   - 2D 分层日系二次元换装（脸型、五官、前后发、发色、服饰、外套、帽子、眼镜、随身装备）
   - 帽发兼容防穿模规则、随机形象、恢复默认、保存穿搭方案与 **导出 PNG 头像**
5. **找搭子 Partners & 城市动态 Moments**
   - 规则评分匹配：`Score = 0.35×兴趣 + 0.30×时间 + 0.20×目的地 + 0.15×预算`
   - 一键申请同行并自动开启 1 对 1 私信，支持活动群聊、通知中心、动态点赞/评论/收藏/举报
6. **个人中心、商家工作台与平台管理后台**
   - 个人中心：资料与兴趣标签编辑、隐私开关、我的活动与保存行程
   - 商家工作台：入驻申请、优惠券发放、活动转化数据看板
   - 管理后台：用户封禁/解封、商家审核、举报处理与全局统计

---

## 技术栈

- **前端**：React 19 + TypeScript + Vite + Vanilla CSS（响应式设计）
- **后端**：Node.js 22 + Express + TypeScript + `node:sqlite`（内置零依赖持久化数据库）
- **地图与空间能力**：高德开放平台 Web 服务 API（POI 搜索、周边搜索、地理编码/逆地理编码、天气、步行/骑行/驾车/公交路线规划）与 JS API 2.0 代理支持
- **AI Agent**：内置工具调用编排器（`backend/src/agent/`），无 LLM Key 时可离线/确定性运行，配置 `LLM_API_KEY` 后自动启用大模型润色

---

## 演示账号

| 角色 | 邮箱 | 密码 | 说明 |
| --- | --- | --- | --- |
| 城市探索家 | `explorer@qianyu.map` | `Explore2026!` | 杭州演示账号，含初始足迹与活动 |
| 商家/策略师 | `merchant@qianyu.map` | `BizMap2026!` | 可访问商家工作台与商业选址洞察 |
| 平台管理员 | `admin@citymate.app` | `Admin2026!` | 可访问管理后台审核与数据总览 |

登录页亦支持一键演示登录与访客浏览。

---

## 本地开发与运行

### 1. 环境准备
- Node.js >= 22.12（支持 `node:sqlite`）
- 复制环境变量模板并填入你的高德 Web 服务 Key：

```bash
cp .env.example .env
```

`.env` 示例：
```env
PORT=3001
AMAP_WEB_KEY=你的高德Web服务Key
# 可选：配置后为 AI Agent 开启大模型润色
# LLM_API_KEY=
# LLM_BASE_URL=https://api.openai.com/v1
# LLM_MODEL=gpt-4o-mini
```

### 2. 安装依赖与启动

```bash
npm install
npm --prefix backend install
npm --prefix frontend install

# 开发模式（同时启动前后端）
npm run dev

# 生产构建与启动
npm run build
npm run start
```

访问 `http://localhost:3001`。

### 3. 测试与检查

```bash
npm run typecheck
npm --prefix frontend run lint
npm test
```

---

## 公网部署指南

仓库已内置 [`Dockerfile`](./Dockerfile) 与 [`render.yaml`](./render.yaml)，可将前后端打包为单一容器部署至任意公网平台：

### 方式一：Render 一键部署（推荐，免费层可用）
1. 登录 [Render](https://render.com/)，选择 **New -> Blueprint** 或 **Web Service**，关联本 GitHub 仓库 `mw2wbyys6t-sudo/-explore-anything`。
2. Render 会自动识别 `render.yaml` 与 `Dockerfile`。
3. 在环境变量中添加 `AMAP_WEB_KEY`（你的高德 Web 服务 Key）。
4. 部署完成后即可获得 `https://xxx.onrender.com` 公网访问地址。

### 方式二：Docker / 云服务器（阿里云、腾讯云、Fly.io、Railway）
```bash
docker build -t citymate-app .
docker run -d -p 3001:3001 \
  -e AMAP_WEB_KEY="你的高德Web服务Key" \
  -v citymate_data:/app/backend/data \
  --name citymate citymate-app
```
配合 Nginx 反向代理并绑定域名与 HTTPS 证书即可对外提供服务。
